// P03/P04: a report is only VERIFIED when it is bound to one session, one independently
// approved plan and one exact repository build. Anything else stays visible as UNVERIFIED.
const SHA40 = /^[a-f0-9]{40}$/i;
const SHA64 = /^[a-f0-9]{64}$/i;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

const normalizeId = value => (typeof value === "string" && value.replaceAll("-", "") ? value.replaceAll("-", "").toLowerCase() : null);
const text = value => (typeof value === "string" && value.trim() ? value.trim() : null);

export const BINDING_CODES = {
  SESSION_MISSING: "Окружение отчёта не подтверждено",
  FOREIGN_SESSION: "Отчёт относится к другой среде",
  STAGE_MISSING: "Этап отчёта не подтверждён",
  STAGE_NOT_IN_PLAN: "Этап отчёта не входит в утверждённый план",
  PLAN_MISSING: "Утверждённый план не подтверждён",
  PLAN_HASH_MISSING: "Отчёт не содержит хеш утверждённого плана",
  PLAN_HASH_MISMATCH: "Хеш плана отчёта не совпадает с проверенным планом",
  PLAN_NOT_APPROVED: "Утверждение плана владельцем не подтверждено",
  BUILD_MISSING: "Сборка отчёта не подтверждена",
  COMMIT_MISSING: "Проверенная версия сборки не подтверждена",
  COMMIT_MISMATCH: "Отчёт относится к другой сборке",
  COMMIT_UNVERIFIED: "Версия сборки не подтверждена в репозитории",
  VERSION_MISSING: "Версия сборки не указана",
  ARCHIVE_SHA_INVALID: "Контрольная сумма сборки не подтверждена",
  ARCHIVE_UNVERIFIED: "Контрольная сумма сборки независимо не проверена",
};

export function evaluateBinding({session, project, notice, report, plan, build} = {}) {
  const reasons = [];
  const deny = code => reasons.push({code, message: BINDING_CODES[code]});
  const sessionId = normalizeId(session ?? project?.id ?? notice?.task_id ?? report?.taskId);
  if (!sessionId || !ID.test(sessionId)) deny("SESSION_MISSING");
  else {
    // Every identity the report carries must point at the same environment.
    for (const other of [session, project?.id, report?.taskId, notice?.task_id]) {
      if (other != null && normalizeId(other) !== sessionId) { deny("FOREIGN_SESSION"); break; }
    }
  }

  const stage = text(report?.stage);
  if (!stage) deny("STAGE_MISSING");

  if (!plan || typeof plan !== "object") deny("PLAN_MISSING");
  else {
    const stages = new Set((Array.isArray(plan.stages) ? plan.stages : []).map(text).filter(Boolean));
    if (stage && !stages.has(stage)) deny("STAGE_NOT_IN_PLAN");
    const reportHash = text(report?.planHash);
    if (!reportHash) deny("PLAN_HASH_MISSING");
    else if (!SHA64.test(reportHash)) deny("PLAN_HASH_MISMATCH");
    else if (!SHA64.test(String(plan.hash ?? "")) || String(plan.hash).toLowerCase() !== reportHash.toLowerCase()) deny("PLAN_HASH_MISMATCH");
    if (plan.approved !== true) deny("PLAN_NOT_APPROVED");
  }

  const testedCommit = text(report?.testedCommit);
  if (!build || typeof build !== "object") deny("BUILD_MISSING");
  else {
    const commit = text(build.commit);
    if (!commit || !SHA40.test(commit)) deny("COMMIT_MISSING");
    else if (!testedCommit || !SHA40.test(testedCommit) || commit.toLowerCase() !== testedCommit.toLowerCase()) deny("COMMIT_MISMATCH");
    if (build.commitVerified !== true) deny("COMMIT_UNVERIFIED");
    if (!text(build.version)) deny("VERSION_MISSING");
    if (build.archiveSha256 != null) {
      if (!SHA64.test(String(build.archiveSha256))) deny("ARCHIVE_SHA_INVALID");
      else if (build.archiveVerified !== true) deny("ARCHIVE_UNVERIFIED");
    }
  }

  const verified = reasons.length === 0;
  return {
    state: verified ? "VERIFIED" : "UNVERIFIED",
    verified,
    sessionId: sessionId && ID.test(sessionId) ? sessionId : null,
    stage,
    testedCommit: testedCommit && SHA40.test(testedCommit) ? testedCommit.toLowerCase() : null,
    planHash: text(report?.planHash),
    buildVersion: text(build?.version),
    archiveSha256: text(build?.archiveSha256)?.toLowerCase() ?? null,
    reasons,
  };
}

export function legacyVerification() {
  return {state: "UNVERIFIED", verified: false, sessionId: null, stage: null, testedCommit: null, planHash: null,
    buildVersion: null, archiveSha256: null, reasons: [{code: "LEGACY_REPORT", message: "Отчёт предыдущей версии: привязка не подтверждена"}]};
}

export function bindReport(input = {}) {
  const result = evaluateBinding(input);
  if (!result.verified) throw Error(result.reasons.map(r => r.message).join("; "));
  return {...result, bound: true};
}

export function checkBinding(input) {
  const result = evaluateBinding(input);
  return {ok: result.verified, binding: result.verified ? {...result, bound: true} : null, errors: result.reasons.map(r => r.message), result};
}
