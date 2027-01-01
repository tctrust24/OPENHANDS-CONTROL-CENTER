// E07: a long developer answer stays whole as its own verifiable artifact instead of being
// cut to a snippet. The artifact is redacted first and re-scanned afterwards, so a secret can
// never reach storage, and its SHA256 lets the owner prove the stored text is the one shown.
import {redact, sourceDigest} from "./redact.mjs";

export const MAX_ARTIFACT_CHARS = 4000000;
// The HTTP entry point refuses a body above 64 KiB, measured in bytes, so a long answer
// travels in parts sized in bytes and is reassembled here.
export const MAX_PART_BYTES = 48000;

export function prepareAnswerArtifact({taskId, text, at} = {}) {
  const id = String(taskId ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) throw Error("ANSWER_TASK_INVALID");
  if (typeof text !== "string" || !text.trim()) throw Error("ANSWER_TEXT_REQUIRED");
  const clean = redact(text, {maxChars: MAX_ARTIFACT_CHARS});
  if (clean.truncated) throw Error("ANSWER_ARTIFACT_TOO_LARGE");
  // Second pass: whatever a first scan missed must not survive into the artifact.
  if (redact(clean.text, {maxChars: MAX_ARTIFACT_CHARS}).redactions.length) throw Error("ANSWER_ARTIFACT_UNSAFE");
  return {
    taskId: id, text: clean.text, chars: clean.text.length, sha256: sourceDigest(clean.text),
    redactions: clean.redactions, originalChars: clean.originalChars, at: at ?? null,
  };
}

export function artifactSummary(row) {
  if (!row || typeof row !== "object") throw Error("ANSWER_ARTIFACT_INVALID");
  return {taskId: row.taskId, chars: row.chars, sha256: row.sha256, redactions: row.redactions ?? []};
}

export function answerPart({taskId, seq, of, text} = {}) {
  const id = String(taskId ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id)) throw Error("ANSWER_TASK_INVALID");
  const index = Number(seq), total = Number(of);
  if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || total < 1 || index > total || total > 200) throw Error("ANSWER_PART_INVALID");
  if (typeof text !== "string" || !text.length) throw Error("ANSWER_PART_EMPTY");
  if (new TextEncoder().encode(text).length > MAX_PART_BYTES) throw Error("ANSWER_PART_TOO_LARGE");
  return {taskId: id, seq: index, of: total, text};
}

/** Contiguous parts in sequence order; a missing part means the answer is not complete yet. */
export function assembleParts(parts, of) {
  const total = Number(of);
  if (!Number.isInteger(total) || total < 1 || total > 200) throw Error("ANSWER_PART_INVALID");
  const sorted = [...parts].sort((a, b) => Number(a.seq) - Number(b.seq));
  if (sorted.length !== total) throw Error("ANSWER_PARTS_INCOMPLETE");
  sorted.forEach((part, i) => { if (Number(part.seq) !== i + 1) throw Error("ANSWER_PARTS_GAP"); });
  return sorted.map(part => part.text).join("");
}

/** The report shows the capped text and points at the artifact that holds every character. */
export function attachAnswerArtifact(report, summary) {
  if (!summary) return report;
  return {...report, answerArtifact: artifactSummary(summary)};
}
