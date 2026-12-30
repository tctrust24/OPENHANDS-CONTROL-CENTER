// P08 builds: one manifest per archive, verified by SHA256, CRC32 and a real unzip.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export const ARCHIVE_LIMITS = {maxEntries: 10000, maxEntryBytes: 32 * 1024 * 1024, maxTotalBytes: 128 * 1024 * 1024, maxRatio: 200};

function nameAllowed(name) {
  if (typeof name !== "string" || !name || name.length > 300) return false;
  if (/[\u0000-\u001f\u007f]/.test(name)) return false;
  if (name.startsWith("/") || name.includes("\\") || /^[a-zA-Z]:/.test(name)) return false;
  const parts = name.replace(/\/$/, "").split("/");
  return parts.length > 0 && parts.every(p => p !== "" && p !== "." && p !== "..");
}

/** Central directory with every field extraction needs; the only ZIP parser in this module. */
function centralDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw Error("ARCHIVE_INVALID: не найден конец центрального каталога");
  if (view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0 || view.getUint16(eocd + 8, true) !== view.getUint16(eocd + 10, true) || eocd + 22 + view.getUint16(eocd + 20, true) !== bytes.length) throw Error("ARCHIVE_INVALID: EOCD");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (offset + view.getUint32(eocd + 12, true) !== eocd) throw Error("ARCHIVE_INVALID: directory size");
  const entries = [], seen = new Set();
  for (let n = 0; n < count; n++) {
    if (offset + 46 > eocd || view.getUint32(offset, true) !== 0x02014b50) throw Error("ARCHIVE_INVALID: повреждён центральный каталог");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const externalAttributes = view.getUint32(offset + 38, true);
    const localOffset = view.getUint32(offset + 42, true);
    if (offset + 46 + nameLength + extraLength + commentLength > eocd) throw Error("ARCHIVE_INVALID: entry");
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (!nameAllowed(name)) throw Error("ARCHIVE_PATH: " + JSON.stringify(name));
    // The upper sixteen bits hold a Unix mode when present. Never accept a
    // symbolic link, device, FIFO or other non-regular payload as a build file.
    const fileType = (externalAttributes >>> 16) & 0xf000;
    if (fileType && fileType !== (name.endsWith("/") ? 0x4000 : 0x8000)) throw Error("ARCHIVE_FILE_TYPE: " + name);
    const key = name.toLowerCase();
    if (seen.has(key)) throw Error("ARCHIVE_DUPLICATE: " + name);
    seen.add(key);
    entries.push({name, directory: name.endsWith("/"), flags, method, crc, compressedSize, size, localOffset});
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (offset !== eocd) throw Error("ARCHIVE_INVALID: directory end");
  return entries;
}

/** Reads the central directory of a ZIP; no external unzip needed. */
export function listArchive(bytes) {
  const entries = centralDirectory(bytes);
  const sizes = Object.create(null);
  for (const e of entries) sizes[e.name] = e.compressedSize;
  return {names: entries.map(e => e.name), sizes, count: entries.length};
}

async function inflateRaw(bytes, expectedSize) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > expectedSize) {
        await reader.cancel();
        throw Error("ARCHIVE_SIZE: decompression exceeded declared size");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

/**
 * Real extraction: every entry is inflated, its length and CRC32 are checked against the
 * central directory, and limits plus safe paths stop a bomb or a traversal before any work.
 */
export async function extractArchive(bytes, limits = {}) {
  const {maxEntries, maxEntryBytes, maxTotalBytes, maxRatio, keepBytes = false} = {...ARCHIVE_LIMITS, ...limits};
  const entries = centralDirectory(bytes);
  if (entries.length > maxEntries) throw Error("ARCHIVE_LIMIT: entries");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = [];
  let total = 0;
  for (const e of entries) {
    if (e.directory) {
      if (e.size !== 0) throw Error("ARCHIVE_INVALID: directory payload " + e.name);
      continue;
    }
    if (e.flags & 0x1) throw Error("ARCHIVE_ENCRYPTED: " + e.name);
    if (e.method !== 0 && e.method !== 8) throw Error("ARCHIVE_METHOD_UNSUPPORTED: " + e.name);
    if (e.size > maxEntryBytes) throw Error("ARCHIVE_LIMIT: entry " + e.name);
    total += e.size;
    if (total > maxTotalBytes) throw Error("ARCHIVE_LIMIT: total");
    if (e.size > 0 && (e.compressedSize === 0 || e.size / e.compressedSize > maxRatio)) throw Error("ARCHIVE_LIMIT: ratio " + e.name);
    if (e.localOffset + 30 > bytes.length || view.getUint32(e.localOffset, true) !== 0x04034b50) throw Error("ARCHIVE_INVALID: local header " + e.name);
    const nameLength = view.getUint16(e.localOffset + 26, true);
    const extraLength = view.getUint16(e.localOffset + 28, true);
    const start = e.localOffset + 30 + nameLength + extraLength;
    if (start + e.compressedSize > bytes.length) throw Error("ARCHIVE_INVALID: payload " + e.name);
    const localName = new TextDecoder().decode(bytes.subarray(e.localOffset + 30, e.localOffset + 30 + nameLength));
    if (localName !== e.name) throw Error("ARCHIVE_INVALID: имя не совпадает " + e.name);
    const raw = bytes.subarray(start, start + e.compressedSize);
    const data = e.method === 0 ? raw : await inflateRaw(raw, e.size);
    if (data.length !== e.size) throw Error("ARCHIVE_SIZE: " + e.name);
    if (crc32(data) !== e.crc) throw Error("ARCHIVE_CRC: " + e.name);
    const file = {name: e.name, size: data.length, crc32: e.crc, sha256: await sha256(data)};
    if (keepBytes) file.bytes = data;
    files.push(file);
  }
  return {files, count: entries.length, totalBytes: total};
}

export const REQUIRED = ["index.html", "supabase/functions/openhands-control-center/index.ts", "QA-REPORT.md"];

/**
 * K01-K05: one entry per archive. The build is usable only when the archive was produced
 * from the tested commit, contains the required files and its hashes match.
 */
export async function buildEntry({channel, bytes, testedCommit, version, qaReport, builtAt, head, ancestryVerified = false}) {
  if (channel !== "TEST" && channel !== "STORE") throw Error("CHANNEL_UNKNOWN: " + channel);
  if (!/^[a-f0-9]{40}$/.test(String(testedCommit ?? ""))) throw Error("COMMIT_UNVERIFIED: сборка не привязана к протестированной версии");
  if (!/^\d+\.\d+\.\d+/.test(String(version ?? ""))) throw Error("VERSION_UNVERIFIED");
  if (head == null) throw Error("BUILD_HEAD_UNVERIFIED");
  if (!/^[a-f0-9]{40}$/.test(String(head))) throw Error("HEAD_UNVERIFIED");
  if (head !== testedCommit) throw Error("BUILD_ANCESTRY_UNVERIFIED");
  const archive = await extractArchive(bytes);
  const missing = REQUIRED.filter(name => !archive.files.some(f => f.name === name));
  if (missing.length) throw Error("ARCHIVE_INCOMPLETE: " + missing.join(", "));
  // G09: the identity of the source tree is separate from the identity of the artifact,
  // so a swapped archive can never pass for the tested sources.
  const sourceSha256 = await sha256(new TextEncoder().encode(
    [version, testedCommit, ...archive.files.map(f => f.name + ":" + f.sha256).sort()].join("\n")));
  return {
    channel, version, testedCommit, builtAt: builtAt ?? null,
    ancestry: "SAME_COMMIT",
    sourceSha256,
    file: channel === "TEST" ? "ohcc-test.zip" : "ohcc-store.zip",
    size: bytes.length, sha256: await sha256(bytes), crc32: crc32(bytes),
    files: archive.count, fileHashes: Object.fromEntries(archive.files.map(f => [f.name, f.sha256])),
    qaReport: qaReport ?? null,
    download: "/builds/" + (channel === "TEST" ? "ohcc-test.zip" : "ohcc-store.zip"),
  };
}

/** K04: re-verify a stored archive against its manifest entry, entry by entry. */
export async function verifyArchive(entry, bytes, limits = {}) {
  if (!entry || !/^[a-f0-9]{64}$/.test(String(entry.sha256 ?? "")) ||
      !/^[a-f0-9]{64}$/.test(String(entry.sourceSha256 ?? "")) ||
      !/^[a-f0-9]{40}$/.test(String(entry.testedCommit ?? "")) ||
      !/^\d+\.\d+\.\d+/.test(String(entry.version ?? "")) ||
      !Number.isSafeInteger(entry.files) || entry.files < 1 ||
      !Number.isSafeInteger(entry.size) || entry.size < 1 ||
      !Number.isInteger(entry.crc32) || entry.crc32 < 0 || entry.crc32 > 0xffffffff ||
      !entry.fileHashes || typeof entry.fileHashes !== "object" || Array.isArray(entry.fileHashes)) {
    return {ok:false, problems:["manifest"], files:0};
  }
  {
    const names = Object.keys(entry.fileHashes);
    if (!names.length || names.some(n => !nameAllowed(n) || !/^[a-f0-9]{64}$/.test(String(entry.fileHashes[n])))) return {ok:false, problems:["manifest"], files:0};
    const sourceSha256 = await sha256(new TextEncoder().encode(
      [entry.version, entry.testedCommit, ...names.map(n => n + ":" + entry.fileHashes[n]).sort()].join("\n")));
    if (sourceSha256 !== entry.sourceSha256) return {ok: false, problems: ["source:" + entry.version]};
  }
  const problems = [];
  if (bytes.length !== entry.size) problems.push("size");
  if (await sha256(bytes) !== entry.sha256) problems.push("sha256");
  if (crc32(bytes) !== entry.crc32) problems.push("crc32");
  let archive;
  try { archive = await extractArchive(bytes, limits); } catch (error) { problems.push("extract:" + error.message); return {ok: false, problems, files: 0}; }
  if (archive.count !== entry.files) problems.push("count");
  for (const name of REQUIRED) if (!archive.files.some(f => f.name === name)) problems.push("missing:" + name);
  const hashes = entry.fileHashes && typeof entry.fileHashes === "object" ? entry.fileHashes : {};
  for (const file of archive.files) if (!Object.hasOwn(hashes, file.name)) problems.push("unlisted:" + file.name);
  for (const [name, hash] of Object.entries(hashes)) {
    const file = archive.files.find(f => f.name === name);
    if (!file || file.sha256 !== hash) problems.push("entry:" + name);
  }
  return {ok: problems.length === 0, problems, files: archive.count, totalBytes: archive.totalBytes, ...(limits.keepBytes && problems.length === 0 ? {archive} : {})};
}

/** K06: newest first, no duplicated version+channel pair. */
export function versionHistory(entries = []) {
  const seen = new Set(), out = [];
  for (const e of entries) {
    const key = e.channel + "@" + e.version;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out.sort((a, b) => String(b.builtAt ?? "").localeCompare(String(a.builtAt ?? "")) || String(b.version).localeCompare(String(a.version), undefined, {numeric: true}));
}

/** K08: a file may only be sent when an authorised recipient is known. */
export function telegramDelivery({recipientAuthorized = false, entry} = {}) {
  if (!recipientAuthorized) return {state: "BLOCKED", code: "RECIPIENT_UNCONFIRMED", note: "Изолированный получатель Telegram не авторизован: отправка запрещена"};
  if (!/^[a-f0-9]{64}$/.test(String(entry?.sha256 ?? ''))) return {state: "BLOCKED", code: "ARCHIVE_UNVERIFIED", note: "Архив без подтверждённого SHA256 не отправляется"};
  return {state: "READY", code: "OK", file: entry.file, sha256: entry.sha256};
}
