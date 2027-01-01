// P03: preserve the developer's full answer while removing credentials.
// Nothing is truncated by default; the cap is a safety valve, not a display limit.
import {createHash} from "node:crypto";

const SAFETY_CAP = 200000;
const PLACEHOLDER = "[секрет скрыт]";

// Preserve structure for quoted JSON/YAML values and handle prefixed environment
// names (e.g. SESSION_API_KEY) before generic token patterns can break quotes.
// The recognizer works on textual assignments; no external credential is read.
const KEY = String.raw`(?:[a-z0-9]+[-_])*(?:session[-_ ]?api[-_ ]?key|api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|auth[-_ ]?token|service[-_ ]?role[-_ ]?key|webhook[-_ ]?secret|client[-_ ]?secret|token|password|passwd|secret|authorization|cookie|set[-_ ]?cookie)`;
const VALUE = String.raw`(?:"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|\[секрет скрыт\]|(?:Bearer|Basic)[ \t]+[A-Za-z0-9._~+/=-]+|[^\s,;}\]"']+)`;
const ASSIGNMENT = new RegExp(String.raw`(?<![\w-])(["']?)(${KEY})\1([ \t]*[:=][ \t]*)(${VALUE})`, "gi");
const HEADER = /^([ \t]*(?:Authorization|Proxy-Authorization|Cookie|Set-Cookie)[ \t]*:[ \t]*)([^\r\n]+)/gim;
function redactAssignments(text, redactions) {
  let headers = 0, assignments = 0;
  text = text.replace(HEADER, (all, prefix, value) => {
    if (value.trim() === PLACEHOLDER) return all;
    headers++;
    return prefix + PLACEHOLDER;
  });
  // Keep original delimiters when the value is quoted, including escaped quotes.
  text = text.replace(ASSIGNMENT, (all, keyQuote, key, separator, value) => {
    const quote = value[0] === '"' || value[0] === "'" ? value[0] : "";
    const inner = quote ? value.slice(1, -1) : value;
    if (inner === PLACEHOLDER) return all;
    assignments++;
    return keyQuote + key + keyQuote + separator + quote + PLACEHOLDER + quote;
  });
  if (headers) redactions.push({name:"header",count:headers});
  if (assignments) redactions.push({name:"assignment",count:assignments});
  return text;
}

const RULES = [
  ["private_key", /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g],
  ["bearer", /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi],
  ["github_token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ["openai_key", /\bsk-[A-Za-z0-9_-]{16,}\b/g],
  ["slack_token", /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g],
  ["aws_key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["jwt", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  ["telegram_bot", /\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g],
  ["dsn", /\b(?:postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/[^\s@/"\']+:[^\s@/"\']+@[^\s"\'<>}\]]+/gi],
  ["url_credentials", /\bhttps?:\/\/[^\s:/@"\']+:[^\s@/"\']+@[^\s"\'<>}\]]+/gi],

];

export function redact(value, {maxChars = SAFETY_CAP} = {}) {
  if (typeof value !== "string" || !value) return {text: "", redactions: [], truncated: false, originalChars: 0};
  const originalChars = value.length;
  let text = value.normalize("NFC").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  const redactions = [];
  text = redactAssignments(text, redactions);
  for (const [name, pattern] of RULES) {
    let count = 0;
    text = text.replace(pattern, (...m) => {
      count++;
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

// E07: complete developer replies are sanitized as one string, never staged raw. The stop
// report keeps the explicit safety cap with a visible marker; the untouched full answer is
// stored separately as the server answer artifact.
export const MAX_ANSWER_CHARS = 4_000_000;

// E07: the stored answer is never cut at 200k. Consumers with their own limit get a separate
// bounded view: the head, a visible marker and the safe tail, so the end of the reply survives.
export const ANSWER_VIEW_CAP = SAFETY_CAP;
export function answerView(text, cap = ANSWER_VIEW_CAP) {
  const value = typeof text === "string" ? text : "";
  if (value.length <= cap) return {text: value, chars: value.length, sha256: sourceDigest(value), truncated: false};
  const marker = `\n…[сжатое представление: показаны начало и последние ${Math.floor(cap / 5)} символов из ${value.length}]\n`;
  const tail = Math.floor(cap / 5);
  const head = cap - tail - marker.length;
  const bounded = value.slice(0, head) + marker + value.slice(-tail);
  return {text: bounded, chars: bounded.length, sha256: sourceDigest(bounded), truncated: true};
}

const CAP_MARKER = (n) => `\n…[обрезано: показаны начало и конец, лимит ${n} симв.]\n`;

// E07: the owner reads the whole reply up to the explicit 4M limit; above it the head and the
// tail are kept and the marker names the limit instead of hiding it.
export function redactAnswer(value) {
  const clean = redact(value, {maxChars: MAX_ANSWER_CHARS});
  if (clean.text.length <= MAX_ANSWER_CHARS) return {...clean, sha256: sourceDigest(clean.text)};
  const marker = CAP_MARKER(MAX_ANSWER_CHARS);
  const tail = Math.floor(MAX_ANSWER_CHARS / 4);
  const head = MAX_ANSWER_CHARS - tail - marker.length;
  const text = clean.text.slice(0, head) + marker + clean.text.slice(-tail);
  return {...clean, text, truncated: true, sha256: sourceDigest(text)};
}

