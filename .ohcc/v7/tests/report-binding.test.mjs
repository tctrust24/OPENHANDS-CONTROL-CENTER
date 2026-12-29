// P03/P04: identity and QA are separate. A report is VERIFIED only when the report's OWN
// plan hash matches an approved plan, the exact repository commit is verified, the version
// comes from the report itself and independent QA reviews exist for that commit and plan.
// The pipeline must never fill in a missing hash (regression for D08-01).
import {bindReport, checkBinding, evaluateBinding, legacyVerification} from "../../../supabase/functions/openhands-control-center/v7/binding.mjs";
import {boundStopReport} from "../../../supabase/functions/openhands-control-center/v7/report-pipeline.mjs";
import {renderStopReport} from "../../../supabase/functions/openhands-control-center/v7/reports.mjs";

const commit = "c".repeat(40), planHash = "e".repeat(64), digest = "f".repeat(64);
const plan = {hash: planHash, approved: true, stages: ["engineering"]};
const qa = {repository: "owner/repo", commit, digest, verified: true};
const build = {repository: "owner/repo", commit, commitVerified: true, version: "v7.1", versionVerified: true, qa};
const project = {id: "aa-bb", repository: "owner/repo", branch: "dev", execution: "FINISHED", sandbox: "READY"};
const longAnswer = "Полный ответ разработчика. " + "Строка результата номер 42. ".repeat(700) + "token: abcdef123456";
const report = {state: "REPORTED", stage: "engineering", testedCommit: commit, planHash, version: "v7.1", percent: 60, pass: 6, total: 10,
  lastDeveloperMessage: {text: longAnswer}};
const base = {project, report, notice: {id: "st-1", task_id: "aa-bb"}, plan, build};
const codes = input => evaluateBinding(input).reasons.map(r => r.code);
const bucket = (input, key) => evaluateBinding(input)[key].reasons.map(r => r.code);

const verified = evaluateBinding(base);
const substituted = boundStopReport({project, report: {...report, planHash: undefined}, plan, build});
const text = renderStopReport(substituted);
const legacy = legacyVerification();

const checks = [
  ["verified when identity and QA both hold", verified.state === "VERIFIED" && verified.identity.state === "VERIFIED" && verified.qa.state === "VERIFIED"],
  ["strict bindReport accepts verified input", bindReport(base).bound === true],
  ["pipeline never substitutes a plan hash", substituted.verification.state === "UNVERIFIED" && substituted.verification.reasons.some(r => r.code === "PLAN_HASH_MISSING")],
  ["missing report hash stays missing", codes({...base, report: {...report, planHash: undefined}}).includes("PLAN_HASH_MISSING")],
  ["wrong report hash is rejected", codes({...base, report: {...report, planHash: "a".repeat(64)}}).includes("PLAN_HASH_MISMATCH")],
  ["missing plan is unverified", codes({...base, plan: undefined}).includes("PLAN_MISSING")],
  ["unapproved plan is unverified", codes({...base, plan: {...plan, approved: false}}).includes("PLAN_NOT_APPROVED")],
  ["foreign session is rejected", codes({...base, notice: {task_id: "zz-99"}}).includes("FOREIGN_SESSION")],
  ["missing build is unverified", codes({...base, build: undefined}).includes("BUILD_MISSING")],
  ["foreign repository is rejected", bucket({...base, build: {...build, repository: "other/repo"}}, "identity").includes("REPOSITORY_MISMATCH")],
  ["fabricated commit is rejected", bucket({...base, build: {...build, commitVerified: false}}, "identity").includes("COMMIT_UNVERIFIED")],
  ["stale commit is rejected", bucket({...base, build: {...build, commit: "a".repeat(40)}}, "identity").includes("COMMIT_MISMATCH")],
  ["missing version is rejected", bucket({...base, build: {...build, version: undefined}}, "identity").includes("VERSION_MISSING")],
  ["synthesized version is rejected", bucket({...base, build: {...build, version: "commit:cccccccccccc", versionVerified: false}}, "identity").includes("VERSION_UNVERIFIED")],
  ["missing QA keeps identity verified but overall unverified", evaluateBinding({...base, build: {...build, qa: undefined}}).state === "UNVERIFIED" && bucket({...base, build: {...build, qa: undefined}}, "qa").includes("QA_MISSING")],
  ["QA for another commit is rejected", bucket({...base, build: {...build, qa: {...qa, commit: "a".repeat(40)}}}, "qa").includes("QA_COMMIT_MISMATCH")],
  ["QA for another repository is rejected", bucket({...base, build: {...build, qa: {...qa, repository: "other/repo"}}}, "qa").includes("QA_REPOSITORY_MISMATCH")],
  ["QA without a digest is rejected", bucket({...base, build: {...build, qa: {...qa, digest: "nope"}}}, "qa").includes("QA_DIGEST_INVALID")],
  ["unverified QA is rejected", bucket({...base, build: {...build, qa: {...qa, verified: false}}}, "qa").includes("QA_UNVERIFIED")],
  ["strict bindReport refuses unverified input", (() => { try { bindReport({...base, report: {...report, planHash: undefined}}); return false; } catch { return true; } })()],
  ["long redacted source is preserved whole", substituted.rawChars > 8000 && !substituted.raw.includes("abcdef123456") && substituted.sourceTruncated === false],
  ["render separates identity from QA", text.includes("привязка не подтверждена") && text.includes("QA подтверждена")],
  ["legacy reports carry both states", legacy.state === "UNVERIFIED" && legacy.identity.state === "UNVERIFIED" && legacy.qa.state === "UNVERIFIED"],
  ["verified render names plan and build", renderStopReport({...substituted, verification: verified}).includes("QA подтверждена")],
];
const failed = checks.filter(c => !c[1]);
if (failed.length) throw Error(JSON.stringify({failed, substituted: substituted.verification}));
console.log(JSON.stringify({cases: checks.length, rawChars: substituted.rawChars, state: substituted.verification.state}));
