// P03: preserve the developer's full answer while removing credentials.
// Nothing is truncated by default; the cap is a safety valve, not a display limit.
import {createHash} from "node:crypto";

const SAFETY_CAP = 200000;
const PLACEHOLDER = "[секрет скрыт]";

const RULES = [
  ["private_key", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g],
  ["bearer", /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi],
  ["github_token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ["openai_key", /\bsk-[A-Za-z0-9_-]{16,}\b/g],
  ["slack_token", /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g],
  ["aws_key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["jwt", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  ["telegram_bot", /\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g],
  ["dsn", /\b(?:postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/[^\s@/]+:[^\s@/]+@[^\s]+/gi],
  ["url_credentials", /\bhttps?:\/\/[^\s:/@]+:[^\s@/]+@[^\s]+/gi],
  // Keep the parameter name, hide only the value so the report stays readable.
  // The negative lookahead keeps the rule idempotent: an already redacted value is left alone.
  ["assignment", /\b(api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|auth[-_ ]?token|service[-_ ]?role[-_ ]?key|token|password|passwd|secret|authorization)\b(\s*[:=]\s*)("?)(?!\[секрет скрыт\])[^\s"',;]{6,}\3/gi],
];

export function redact(value, {maxChars = SAFETY_CAP} = {}) {
  if (typeof value !== "string" || !value) return {text: "", redactions: [], truncated: false, originalChars: 0};
  const originalChars = value.length;
  let text = value.normalize("NFC").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  const redactions = [];
  for (const [name, pattern] of RULES) {
    let count = 0;
    text = text.replace(pattern, (...m) => {
      count++;
      if (name === "assignment") return m[1] + m[2] + PLACEHOLDER;
      return PLACEHOLDER;
    });
    if (count) redactions.push({name, count});
  }
  let truncated = false;
  if (text.length > maxChars) {
    const sanitizedLength = text.length;
    const marker = ` …[обрезано: лимит ${maxChars} симв., исходный очищенный текст ${sanitizedLength} симв.]`;
    let end = Math.max(0, maxChars - marker.length);
    if (end > 0 && /[\uD800-\uDBFF]/.test(text[end-1])) end--;
    text = (text.slice(0,end) + marker).slice(0,maxChars);
    truncated = true;
  }
  return {text, redactions, truncated, originalChars};
}

export function redactText(value, options) {
  return redact(value, options).text;
}

export function sourceDigest(text) {
  return createHash("sha256").update(String(text ?? ""), "utf8").digest("hex");
}
