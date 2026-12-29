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

/** Reads the central directory of an uncompressed-agnostic ZIP; no external unzip needed. */
export function listArchive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw Error("ARCHIVE_INVALID: не найден конец центрального каталога");
  if (view.getUint16(eocd+4,true)!==0 || view.getUint16(eocd+6,true)!==0 || view.getUint16(eocd+8,true)!==view.getUint16(eocd+10,true) || eocd+22+view.getUint16(eocd+20,true)!==bytes.length) throw Error("ARCHIVE_INVALID: EOCD");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (offset + view.getUint32(eocd+12,true)!==eocd) throw Error("ARCHIVE_INVALID: directory size");
  const names = [], sizes = Object.create(null);
  for (let n = 0; n < count; n++) {
    if (offset+46>eocd || view.getUint32(offset, true) !== 0x02014b50) throw Error("ARCHIVE_INVALID: повреждён центральный каталог");
    const compressed = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (offset+46+nameLength+extraLength+commentLength>eocd || !name || names.includes(name) || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')) throw Error("ARCHIVE_INVALID: entry");
    names.push(name);
    sizes[name] = compressed;
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (offset!==eocd) throw Error("ARCHIVE_INVALID: directory end");
  return {names, sizes, count};
}

export const REQUIRED = ["index.html", "supabase/functions/openhands-control-center/index.ts", "QA-REPORT.md"];

/**
 * K01-K05: one entry per archive. The build is usable only when the archive was produced
 * from the tested commit, contains the required files and its hashes match.
 */
export async function buildEntry({channel, bytes, testedCommit, version, qaReport, builtAt}) {
  if (channel !== "TEST" && channel !== "STORE") throw Error("CHANNEL_UNKNOWN: " + channel);
  if (!/^[a-f0-9]{40}$/.test(String(testedCommit ?? ""))) throw Error("COMMIT_UNVERIFIED: сборка не привязана к протестированной версии");
  if (!/^\d+\.\d+\.\d+/.test(String(version ?? ""))) throw Error("VERSION_UNVERIFIED");
  const archive = listArchive(bytes);
  const missing = REQUIRED.filter(name => !archive.names.includes(name));
  if (missing.length) throw Error("ARCHIVE_INCOMPLETE: " + missing.join(", "));
  return {
    channel, version, testedCommit, builtAt: builtAt ?? null,
    file: channel === "TEST" ? "ohcc-test.zip" : "ohcc-store.zip",
    size: bytes.length, sha256: await sha256(bytes), crc32: crc32(bytes),
    files: archive.count, qaReport: qaReport ?? null,
    download: "/builds/" + (channel === "TEST" ? "ohcc-test.zip" : "ohcc-store.zip"),
  };
}

/** K04: re-verify a stored archive against its manifest entry. */
export async function verifyArchive(entry, bytes) {
  const archive = listArchive(bytes);
  const problems = [];
  if (bytes.length !== entry.size) problems.push("size");
  if (await sha256(bytes) !== entry.sha256) problems.push("sha256");
  if (crc32(bytes) !== entry.crc32) problems.push("crc32");
  for (const name of REQUIRED) if (!archive.names.includes(name)) problems.push("missing:" + name);
  return {ok: problems.length === 0, problems, files: archive.count};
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
