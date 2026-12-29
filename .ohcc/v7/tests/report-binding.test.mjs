// P03/P04: stage, build and session binding must be fail-closed, and the report keeps the
// full redacted source with a verifiable digest.
import {bindReport, checkBinding} from "../../../supabase/functions/openhands-control-center/v7/binding.mjs";
import {stopReport, renderStopReport} from "../../../supabase/functions/openhands-control-center/v7/reports.mjs";
import {boundStopReport} from "../../../supabase/functions/openhands-control-center/v7/report-pipeline.mjs";

const commit = "c".repeat(40), archive = "d".repeat(64);
const plan = [{id: "t1", stage: "engineering", kind: "functional"}, {id: "t2", stage: "admission", kind: "release"}];
const project = {id: "aa-bb", repository: "owner/repo", branch: "dev", execution: "FINISHED", sandbox: "READY"};
const report = {state: "REPORTED", stage: "engineering", testedCommit: commit, percent: 60, pass: 6, total: 10,
  lastDeveloperMessage: {text: "Полный ответ разработчика.\n" + "Строка результата номер ".repeat(400) + "token: abcdef123456"}};

const good = bindReport({project, report, notice: {id: "st-1", task_id: "aa-bb"}, plan, build: {version: "v7", commit, archiveSha256: archive}});
const bad = {
  "другая среда": checkBinding({project, report, notice: {task_id: "zz-99"}, plan}),
  "чужой этап": checkBinding({project, report: {...report, stage: "visual"}, notice: {task_id: "aa-bb"}, plan}),
  "нет версии": checkBinding({project, report: {...report, testedCommit: ""}, notice: {task_id: "aa-bb"}, plan}),
  "другая сборка": checkBinding({project, report, notice: {task_id: "aa-bb"}, plan, build: {version: "v7", commit: "e".repeat(40)}}),
  "плохая сумма": checkBinding({project, report, notice: {task_id: "aa-bb"}, plan, build: {version: "v7", archiveSha256: "xyz"}}),
  "нет плана": checkBinding({project, report, notice: {task_id: "aa-bb"}, plan: []}),
};
const built = stopReport({project, report, reason: "OpenHands подтвердил завершение", observedAt: "2026-12-29T10:00:00Z",
  retrievedAt: "2026-12-29T10:01:00Z", reportScope: "Только история", answerScope: "Последний ответ", delivery: "SENT"});
const text = renderStopReport(built);
const piped = boundStopReport({project, report, notice: {id: "st-1", task_id: "aa-bb"}, plan, build: {version: "v7", commit, archiveSha256: archive}});
const pipeRejected = (() => { try { boundStopReport({project, report: {...report, testedCommit: ""}, plan}); return false; } catch { return true; } })();
const checks = [
  ["binding ok", good.bound === true && good.sessionId === "aabb" && good.stage === "engineering"],
  ["build pinned", good.buildVersion === "v7" && good.archiveSha256 === archive],
  ["all rejections are explicit", Object.values(bad).every(x => x.ok === false && x.errors.length === 1 && /[А-Яа-я]/.test(x.errors[0]))],
  ["full source kept", built.rawChars > 8000 && built.sourceTruncated === false],
  ["secret removed", !built.raw.includes("abcdef123456") && built.raw.includes("Полный ответ разработчика")],
  ["digest present", /^[a-f0-9]{64}$/.test(built.rawSha256)],
  ["redactions recorded", Array.isArray(built.redactions) && built.redactions.length >= 1],
  ["render carries the whole answer", text.includes("Полный ответ разработчика") && text.length > built.rawChars],
  ["no acceptance claim", text.includes("Независимая приёмка: не подтверждена")],
  ["pipeline returns a bound report", piped.binding.bound === true && piped.binding.sessionId === "aabb" && piped.rawChars > 8000],
  ["pipeline is fail-closed", pipeRejected === true],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify({failed, bad}));
console.log(JSON.stringify({cases: checks.length, rawChars: built.rawChars, redactions: built.redactions}));
