// P03: the full developer answer survives redaction; only credentials are removed.
import {redact, redactText, sourceDigest} from "../../../supabase/functions/openhands-control-center/v7/redact.mjs";

const secrets = {
  bearer: "Bearer abcdefghij1234567890",
  github: "ghp_" + "a".repeat(32),
  openai: "sk-" + "b".repeat(24),
  slack: "xoxb-1234567890-abcdefghij",
  aws: "AKIA" + "Q".repeat(16),
  tg: "123456789:" + "Z".repeat(24),
  dsn: "postgres://user:pass@db.internal:5432/app",
  url: "https://user:pass@example.invalid/path",
  assign: "api_key=SuperSecretValue123",
  password: "password: hunter2hunter2",
  jwt: "eyJ" + "c".repeat(12) + "." + "d".repeat(12) + "." + "e".repeat(12),
};
const prose = [
  "Готово. Сделано 12 задач, осталось 3.",
  "Файлы: supabase/functions/openhands-control-center/v7/reports.mjs",
  "Тесты: 158 проверок пройдено, ошибок нет.",
].join("\n");
const source = [prose, ...Object.entries(secrets).map(([k, v]) => `${k}: ${v}`)].join("\n");

const r = redact(source);
const checks = [
  ["prose preserved", prose.split("\n").every(line => r.text.includes(line))],
  ["no truncation", r.truncated === false && r.text.length < source.length],
  ["all secrets gone", Object.values(secrets).every(v => !r.text.includes(v))],
  ["placeholder used", r.text.includes("[секрет скрыт]")],
  ["categories counted", r.redactions.length >= 8],
  ["digest is sha256 of the preserved text", /^[a-f0-9]{64}$/.test(sourceDigest(r.text))],
  ["idempotent", redactText(r.text) === r.text],
  ["non-string safe", redactText(null) === "" && redactText(42) === ""],
  ["custom cap reports truncation", redact("x".repeat(50), {maxChars: 10}).truncated === true],
  ["cap marker names the limit and the loss", (()=>{const r=redact("x".repeat(500),{maxChars:200});return r.text.includes("обрезано: лимит 200") && r.text.includes("500 симв.") && r.text.length<=200;})(),],
  ["cap keeps a tiny limit bounded", redact("x".repeat(50), {maxChars: 10}).text.length <= 10],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify(failed));
console.log(JSON.stringify({cases: checks.length, redactions: r.redactions, chars: r.text.length}));
