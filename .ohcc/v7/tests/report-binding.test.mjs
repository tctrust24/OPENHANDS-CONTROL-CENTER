// P03/P04: verified binding needs an approved plan hash and exact build evidence; everything
// else stays visible as UNVERIFIED. The full source answer survives redaction regardless.
import {bindReport, checkBinding, evaluateBinding, legacyVerification} from "../../../supabase/functions/openhands-control-center/v7/binding.mjs";
import {boundStopReport} from "../../../supabase/functions/openhands-control-center/v7/report-pipeline.mjs";
import {renderStopReport} from "../../../supabase/functions/openhands-control-center/v7/reports.mjs";

const commit = "c".repeat(40), archive = "d".repeat(64), planHash = "e".repeat(64);
const plan = {hash: planHash, approved: true, stages: ["engineering"]};
const build = {version: "commit:cccccccccccc", commit, commitVerified: true};
const project = {id: "aa-bb", repository: "owner/repo", branch: "dev", execution: "FINISHED", sandbox: "READY"};
const longAnswer = "Полный ответ разработчика. " + "Строка результата номер 42. ".repeat(700) + "token: abcdef123456";
const report = {state: "REPORTED", stage: "engineering", testedCommit: commit, planHash, percent: 60, pass: 6, total: 10,
  lastDeveloperMessage: {text: longAnswer}};
const base = {project, report, notice: {id: "st-1", task_id: "aa-bb"}, plan, build};

const verified = evaluateBinding(base);
const codes = input => evaluateBinding(input).reasons.map(r => r.code);
const built = boundStopReport({project, report, notice: {id: "st-1", task_id: "aa-bb"}});
const text = renderStopReport(built);
const legacy = legacyVerification();

const checks = [
  ["verified binding", verified.state === "VERIFIED" && verified.verified === true && verified.sessionId === "aabb"],
  ["strict bindReport accepts verified input", bindReport(base).bound === true],
  ["missing plan is unverified", codes({...base, plan: undefined}).includes("PLAN_MISSING")],
  ["missing build is unverified", codes({...base, build: undefined}).includes("BUILD_MISSING")],
  ["unapproved plan is unverified", codes({...base, plan: {...plan, approved: false}}).includes("PLAN_NOT_APPROVED")],
  ["foreign session is rejected", codes({...base, notice: {task_id: "zz-99"}}).includes("FOREIGN_SESSION")],
  ["fabricated plan hash is rejected", codes({...base, report: {...report, planHash: "f".repeat(64)}}).includes("PLAN_HASH_MISMATCH")],
  ["fabricated sha is rejected", codes({...base, report: {...report, planHash: "not-a-sha"}}).includes("PLAN_HASH_MISMATCH")],
  ["stale build is rejected", codes({...base, build: {...build, commit: "a".repeat(40)}}).includes("COMMIT_MISMATCH")],
  ["unverified commit is rejected", codes({...base, build: {...build, commitVerified: false}}).includes("COMMIT_UNVERIFIED")],
  ["unverified archive is rejected", codes({...base, build: {...build, archiveSha256: archive, archiveVerified: false}}).includes("ARCHIVE_UNVERIFIED")],
  ["verified archive is accepted", evaluateBinding({...base, build: {...build, archiveSha256: archive, archiveVerified: true}}).verified === true],
  ["strict bindReport refuses unverified input", (() => { try { bindReport({...base, plan: undefined}); return false; } catch { return true; } })()],
  ["pipeline keeps an unverified report visible", built.verification.state === "UNVERIFIED" && built.rawChars > 8000],
  ["long redacted source is preserved whole", built.raw.includes("Полный ответ разработчика") && !built.raw.includes("abcdef123456") && built.sourceTruncated === false],
  ["render says the binding is unverified", text.includes("Проверка привязки: не подтверждена")],
  ["legacy reports carry an explicit state", legacy.state === "UNVERIFIED" && legacy.reasons[0].code === "LEGACY_REPORT"],
  ["verified render names plan and build", renderStopReport(boundStopReport(base)).includes("Проверка привязки: подтверждена")],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify({failed, codes: codes({...base, plan: undefined})}));
console.log(JSON.stringify({cases: checks.length, rawChars: built.rawChars, state: built.verification.state}));
