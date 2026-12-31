// P04: the panel JSON and the Telegram text are one field table - never two renderings
// that can disagree. Fixtures are isolated Russian cases, not live provider data.
import {readFile} from "node:fs/promises";
import {stopReport, renderStopReport, panelProjection, reportLines} from "../../../supabase/functions/openhands-control-center/v7/reports.mjs";
import {evaluateBinding} from "../../../supabase/functions/openhands-control-center/v7/binding.mjs";

const fixture = JSON.parse(await readFile(new URL("./fixtures/report-ru.json", import.meta.url), "utf8"));
const report = stopReport(fixture);
const panel = panelProjection(report);
const lines = reportLines(report);
const text = renderStopReport(report);

import {answerView} from "../../../supabase/functions/openhands-control-center/v7/redact.mjs";

const INTERNAL = new Set(["terminal", "head", "rawChars", "rawSha256", "redactions", "sourceTruncated", "planHash"]);
const covered = new Set(panel.map(p => p.key));
const missing = Object.entries(report)
  .filter(([k, v]) => !INTERNAL.has(k) && v !== null && v !== undefined && v !== "")
  .map(([k]) => k)
  .filter(k => !covered.has(k));

const expected = ["Отчёт разработчика", ...panel.map(p => p.label + ": " + p.value)].join("\n");
const cyrillic = /[А-Яа-яЁё]/;
const checks = [
  ["panel and lines are the same table", panel.length === lines.length && panel.every((p, i) => p.key === lines[i].key && p.value === lines[i].value)],
  ["every reported value reaches the panel", missing.length === 0],
  ["render is exactly the panel table", text === expected],
  ["labels are Russian", panel.every(p => cyrillic.test(p.label))],
  ["values are Russian where they are prose", cyrillic.test(report.reason) && cyrillic.test(report.summary) && cyrillic.test(report.next)],
  ["unknown stays unknown in Russian", report.delivery === "Отправлено" && panel.find(p => p.key === "independentlyVerified").value === "не подтверждена"],
  ["progress and delta are shown", text.includes("72% (отчёт разработчика)") && text.includes("12 п.п.")],
  ["full source is rendered", text.includes("Полный исходный ответ разработчика сохранён целиком.")],
  ["binding agrees with the report", evaluateBinding({project: fixture.project, report: fixture.report, plan: {hash: fixture.verification.planHash, approved: true, stages: ["engineering"]}, build: {repository: fixture.project.repository, version: "v7.1", versionVerified: true, commit: fixture.report.testedCommit, commitVerified: true, qa: {repository: fixture.project.repository, commit: fixture.report.testedCommit, stageCriteria: [fixture.report.stage === "engineering" ? "F1" : "F1"], reviews: [{id: "F1", status: "PASS", digest: "b".repeat(64), digestVerified: true}]}}}).state === "VERIFIED"],
  ["verification is rendered from the same table", panel.find(p => p.key === "verification").value.includes("QA подтверждена")],
];

// E07 two contracts on one long answer: the stored text stays whole, the 200k view has the safe tail.
const longAnswer = 'Начало. ' + 'я'.repeat(330000) + ' КОНЕЦ_ОТВЕТА';
const longReport = stopReport({project: fixture.project, report: {...fixture.report, lastDeveloperMessage: {text: longAnswer}}});
const longRows = reportLines(longReport), longPanel = panelProjection(longReport), longText = renderStopReport(longReport);
const longRow = longRows.find(x => x.key === 'rawBounded');
checks.push(
  ["a long answer is stored whole", longReport.sourceTruncated === false && longReport.raw.length > 330000],
  ["the bounded 200k view keeps the safe tail", longReport.rawBounded?.truncated === true && longReport.rawBounded.text.length <= 200000 && longReport.rawBounded.text.endsWith('КОНЕЦ_ОТВЕТА')],
  ["the bounded view digest is reproducible", longReport.rawBounded?.sha256 === answerView(longReport.raw).sha256],
  ["panel and text carry the same bounded view", Boolean(longRow) && longPanel.some(x => x.key === 'rawBounded' && x.value === longRow.value) && longText.includes(longRow.label + ': ' + longRow.value)],
);
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify({failed, missing}));
console.log(JSON.stringify({cases: checks.length, fields: panel.length, chars: text.length}));
