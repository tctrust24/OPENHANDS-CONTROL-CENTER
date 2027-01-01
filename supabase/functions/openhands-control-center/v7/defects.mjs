// G01-G10: defect registry. Pure state machine plus a deterministic GitHub export;
// nothing here talks to the network, the caller supplies the rows.
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
export const SEVERITIES = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "TRIVIAL"];
export const KINDS = ["VISUAL", "VOICE", "TEXT", "DATA", "PERFORMANCE"];
export const STATES = ["OPEN", "ASSIGNED", "FIXED", "VERIFIED", "IN_BUILD", "CLOSED", "REOPENED"];

const fail = code => { throw Error(code); };

/** G03: one counter per project, monotonic and gap free; five digits stay readable after 9999. */
export function nextNumber(defects, projectId) {
  const used = defects.filter(d => d.projectId === projectId).map(d => Number(d.number) || 0);
  return formatNumber((used.length ? Math.max(...used) : 0) + 1);
}

export function formatNumber(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) fail("DEFECT_NUMBER_INVALID");
  return String(number).padStart(4, "0");
}

/** G03: the same order for the registry, the panel and the export, also beyond 9999. */
export const byNumberDesc = (a, b) => (Number(b.number) || 0) - (Number(a.number) || 0);

/** G01/G02/G05/G06: a defect always belongs to one project and keeps its attachments. */
export function createDefect({projectId, repository, title, description = "", severity, kind = "TEXT", attachments = [], reporter, defects = [], number, at} = {}) {
  if (!projectId) fail("DEFECT_PROJECT_REQUIRED");
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(repository ?? ""))) fail("DEFECT_REPOSITORY_INVALID");
  const text = String(title ?? "").trim();
  if (text.length < 3 || text.length > 120) fail("DEFECT_TITLE_INVALID");
  if (!SEVERITIES.includes(severity)) fail("DEFECT_SEVERITY_INVALID");
  if (!KINDS.includes(kind)) fail("DEFECT_KIND_INVALID");
  if (!reporter) fail("DEFECT_REPORTER_REQUIRED");
  for (const item of attachments) {
    if (!item?.name || !(item.size > 0) || !/^[a-f0-9]{64}$/.test(String(item.sha256 ?? ""))) fail("DEFECT_ATTACHMENT_INVALID");
    if (item.content !== undefined) checkAttachmentBytes(item);
  }
  if (kind === "VOICE" && !attachments.length) fail("DEFECT_VOICE_TRANSCRIPT_REQUIRED");
  const assigned = number === undefined ? nextNumber(defects, projectId) : formatNumber(number);
  if (defects.some(d => d.projectId === projectId && d.number === assigned)) fail("DEFECT_NUMBER_TAKEN");
  const stamp = at ?? null;
  return {
    id: projectId + "#" + assigned, projectId, repository, number: assigned, title: text,
    description: String(description).slice(0, 4000), severity, kind,
    attachments: attachments.map(item => item.content === undefined
      ? {name: safeName(item.name), size: item.size, sha256: item.sha256, retained: false}
      : {name: safeName(item.name), size: item.size, sha256: item.sha256, retained: true, content: item.content}),
    reporter, state: "OPEN", developer: null, fixCommit: null, qaEvidence: null,
    build: null, history: [{state: "OPEN", at: stamp, by: reporter}],
  };
}

const safeName = name => String(name).replace(/[^\w.\-]/g, "_").slice(0, 120);

export const MAX_ATTACHMENT_BYTES = 512 * 1024;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * G05: the screenshot is only accepted when the bytes the server received are the bytes the
 * defect claims. The digest is recomputed here, never taken from the caller.
 */
export function checkAttachmentBytes(item) {
  const raw = String(item?.content ?? "").replace(/\s+/g, "");
  if (!raw || raw.length % 4 !== 0 || !BASE64.test(raw)) fail("DEFECT_ATTACHMENT_CONTENT_INVALID");
  const bytes = Buffer.from(raw, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) fail("DEFECT_ATTACHMENT_CONTENT_SIZE");
  if (bytes.toString("base64").replace(/=+$/, "") !== raw.replace(/=+$/, "")) fail("DEFECT_ATTACHMENT_CONTENT_INVALID");
  if (bytes.length !== item.size) fail("DEFECT_ATTACHMENT_SIZE_MISMATCH");
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== String(item.sha256).toLowerCase()) fail("DEFECT_ATTACHMENT_HASH_MISMATCH");
  return {digest, size: bytes.length};
}

function move(defect, state, extra = {}, at, reason = null) {
  return {...defect, ...extra, state,
    history: [...defect.history, {state, at: at ?? null, by: extra.by ?? null, reason: reason ? String(reason).slice(0, 500) : null}]};
}

/** G07: hand a defect to the developer that already works on the project. */
export function assignDefect(defect, {developer, at} = {}) {
  if (!developer) fail("DEFECT_DEVELOPER_REQUIRED");
  if (!["OPEN", "REOPENED"].includes(defect.state)) fail("DEFECT_STATE_INVALID:" + defect.state);
  return move(defect, "ASSIGNED", {developer, by: developer}, at);
}

/** G08: a fix is only a claim until an independent QA run verifies it. */
export function markFixed(defect, {commit, at} = {}) {
  if (defect.state !== "ASSIGNED") fail("DEFECT_STATE_INVALID:" + defect.state);
  if (!/^[a-f0-9]{40}$/.test(String(commit ?? ""))) fail("DEFECT_FIX_COMMIT_UNVERIFIED");
  return move(defect, "FIXED", {fixCommit: commit}, at);
}

export function verifyDefect(defect, {result, evidence, at} = {}) {
  if (defect.state !== "FIXED") fail("DEFECT_STATE_INVALID:" + defect.state);
  if (!["PASS", "FAIL"].includes(result)) fail("DEFECT_QA_RESULT_INVALID");
  const proof = typeof evidence === "string" ? evidence.trim() : "";
  if (!proof) fail("DEFECT_QA_EVIDENCE_REQUIRED");
  const qaAttempts = [...(defect.qaAttempts ?? []), {fixCommit: defect.fixCommit, result, evidence: proof, at: at ?? null}];
  if (result === "FAIL") {
    return move(defect, "REOPENED", {fixCommit: null, qaEvidence: null, qaFailedEvidence: proof, qaResult: "FAIL", qaAttempts, reopenedReason: "Повторное QA не прошло"}, at, "Повторное QA не прошло: " + proof);
  }
  return move(defect, "VERIFIED", {qaEvidence: proof, qaResult: "PASS", qaAttempts}, at);
}

/**
 * G09 with server ancestry: the build may differ from the fix commit only when the caller's
 * reader proves the fix commit is an ancestor. The reader is injected so the decision is testable
 * and the client can never supply the comparison.
 */
export async function includeVerifiedBuild(defect, {repository, buildSha, version, at, verify} = {}) {
  if (!defect || typeof defect !== "object") fail("DEFECT_UNKNOWN");
  if (defect.repository !== repository || typeof verify !== "function") fail("DEFECT_BUILD_ANCESTRY_UNVERIFIED");
  if (defect.state !== "VERIFIED" || !defect.qaEvidence || !/^[a-f0-9]{40}$/.test(String(defect.fixCommit ?? ""))) fail("DEFECT_FIX_COMMIT_UNVERIFIED");
  if ((await verify(repository, defect.fixCommit, buildSha)) !== true) fail("DEFECT_BUILD_ANCESTRY_UNVERIFIED");
  return includeInBuild(defect, {buildSha, version, at, ancestryVerified: true});
}

/** G09: inclusion in a build needs a verified fix and a named build.
 * @param {any} defect
 * @param {{buildSha?: string,version?: string,at?: string,ancestryVerified?: boolean}} [options]
 */
export function includeInBuild(defect, {buildSha, version, at, ancestryVerified = false} = {}) {
  if (defect.state !== "VERIFIED") fail("DEFECT_STATE_INVALID:" + defect.state);
  if (!/^[a-f0-9]{40}$/.test(String(buildSha ?? ""))) fail("DEFECT_BUILD_SHA_UNVERIFIED");
  if (!/^\d+\.\d+\.\d+/.test(String(version ?? ""))) fail("DEFECT_VERSION_UNVERIFIED");
  if (buildSha !== defect.fixCommit && ancestryVerified !== true) fail("DEFECT_BUILD_ANCESTRY_UNVERIFIED");
  return move(defect, "IN_BUILD", {build: {buildSha, version}}, at);
}

/** G10: closing is explicit and keeps its reason in the history. */
export function closeDefect(defect, {reason, at} = {}) {
  if (defect.state !== "IN_BUILD") fail("DEFECT_STATE_INVALID:" + defect.state);
  const text = String(reason ?? "").trim();
  if (!text) fail("DEFECT_CLOSE_REASON_REQUIRED");
  if (text.length > 500) fail("DEFECT_CLOSE_REASON_TOO_LONG");
  return move(defect, "CLOSED", {closeReason: text, closedAt: at ?? null}, at, text);
}

/** G10: reopening is explicit, needs a reason and keeps it in the history. */
export function reopenDefect(defect, {reason, at} = {}) {
  if (!String(reason ?? "").trim()) fail("DEFECT_REOPEN_REASON_REQUIRED");
  if (!["CLOSED", "IN_BUILD", "VERIFIED"].includes(defect.state)) fail("DEFECT_STATE_INVALID:" + defect.state);
  const text = String(reason).trim();
  if (text.length > 500) fail("DEFECT_REOPEN_REASON_TOO_LONG");
  return move(defect, "REOPENED", {reopenedReason: text, reopenedAt: at ?? null, build: null}, at, text);
}

/** G02: the registry of one project, newest first. */
export function projectRegistry(defects, projectId) {
  return defects.filter(d => d.projectId === projectId).sort(byNumberDesc);
}

/** G02: everything one registry page shows, derived from the same rows as the list. */
export function registryPage(defects, projectId) {
  const rows = projectRegistry(defects, projectId);
  const count = state => rows.filter(d => d.state === state).length;
  const reasons = rows.flatMap(d => d.history.filter(h => h.reason).map(h => ({number: d.number, state: h.state, reason: h.reason, at: h.at})));
  return {
    projectId, total: rows.length, open: rows.filter(d => d.state !== "CLOSED").length,
    byState: Object.fromEntries(STATES.map(state => [state, count(state)])),
    newest: rows[0]?.number ?? null,
    closings: reasons.filter(r => r.state === "CLOSED").length,
    reopenings: reasons.filter(r => r.state === "REOPENED").length,
    reasons: reasons.slice(0, 50),
    rows,
  };
}

/** G01/G02: one summary row per project for the shared section. */
export function registrySummary(defects) {
  const byProject = new Map();
  for (const d of defects) {
    if (!byProject.has(d.projectId)) byProject.set(d.projectId, []);
    byProject.get(d.projectId).push(d);
  }
  return [...byProject].map(([projectId, rows]) => ({
    projectId, repository: rows[0].repository, total: rows.length,
    open: rows.filter(r => r.state !== "CLOSED").length,
    newest: projectRegistry(rows, projectId)[0]?.number ?? null,
    lastChange: rows.map(r => r.history.at(-1)?.at).filter(Boolean).sort().at(-1) ?? null,
  })).sort((a, b) => a.projectId.localeCompare(b.projectId));
}

/** G01: the shared section groups every project without mixing them. */
export function sharedRegistry(defects) {
  const byProject = new Map();
  for (const d of defects) {
    if (!byProject.has(d.projectId)) byProject.set(d.projectId, []);
    byProject.get(d.projectId).push(d);
  }
  return [...byProject].map(([projectId, rows]) => ({
    projectId, repository: rows[0].repository, total: rows.length,
    open: rows.filter(r => r.state !== "CLOSED").length,
    defects: projectRegistry(rows, projectId),
  })).sort((a, b) => a.projectId.localeCompare(b.projectId));
}

/** G04: a byte-stable document the product can commit to the project repository. */
export function exportForGitHub(defects, projectId) {
  const rows = projectRegistry(defects, projectId).map(d => ({
    number: d.number, title: d.title, severity: d.severity, kind: d.kind, state: d.state,
    developer: d.developer, fixCommit: d.fixCommit, build: d.build,
    qaEvidence: d.qaEvidence ?? null, qaFailedEvidence: d.qaFailedEvidence ?? null, qaResult: d.qaResult ?? null, qaAttempts: d.qaAttempts ?? [],
    attachments: d.attachments.map(f => f.name), history: d.history,
  }));
  const body = JSON.stringify({schema: "ohcc.defects.v1", projectId, defects: rows}, null, 2) + "\n";
  return {path: "ohcc/defects/" + projectId.replace(/[^\w.-]/g, "_") + ".json", content: body};
}
