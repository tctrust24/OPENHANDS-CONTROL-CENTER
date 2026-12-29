// P03/P04: identity and QA are separate questions.
// Identity: one session, one independently approved plan hash, one exact repository commit.
// QA: independently reviewed evidence for that same commit and plan.
// A report is VERIFIED only when both hold; it is never filled in by the caller.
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
  REPOSITORY_MISSING: "Репозиторий сборки не подтверждён",
  REPOSITORY_MISMATCH: "Сборка относится к другому репозиторию",
  COMMIT_MISSING: "Проверенная версия сборки не подтверждена",
  COMMIT_MISMATCH: "Отчёт относится к другой сборке",
  COMMIT_UNVERIFIED: "Версия сборки не подтверждена в репозитории",
  VERSION_MISSING: "Версия сборки не указана в отчёте разработчика",
  VERSION_UNVERIFIED: "Версия сборки не подтверждена источником",
  ARCHIVE_SHA_INVALID: "Контрольная сумма сборки не подтверждена",
  ARCHIVE_UNVERIFIED: "Контрольная сумма сборки независимо не проверена",
  QA_MISSING: "Независимая проверка QA для этой сборки отсутствует",
  QA_REPOSITORY_MISMATCH: "Независимая проверка QA относится к другому репозиторию",
  QA_COMMIT_MISMATCH: "Независимая проверка QA относится к другой сборке",
  QA_DIGEST_INVALID: "Дайджест доказательства QA не подтверждён",
  QA_UNVERIFIED: "Независимая проверка QA не подтверждена владельцем",
};

export function evaluateBinding({session, project, notice, report, plan, build} = {}) {
  const identity = [], qa = [];
  const deny = (bucket, code) => bucket.push({code, message: BINDING_CODES[code]});
  const sessionId = normalizeId(session ?? project?.id ?? notice?.task_id ?? report?.taskId);
  if (!sessionId || !ID.test(sessionId)) deny(identity, "SESSION_MISSING");
  else {
    for (const other of [session, project?.id, report?.taskId, notice?.task_id]) {
      if (other != null && normalizeId(other) !== sessionId) { deny(identity, "FOREIGN_SESSION"); break; }
    }
  }

  const stage = text(report?.stage);
  if (!stage) deny(identity, "STAGE_MISSING");
  if (!plan || typeof plan !== "object") deny(identity, "PLAN_MISSING");
  else {
    const stages = new Set((Array.isArray(plan.stages) ? plan.stages : []).map(text).filter(Boolean));
    if (stage && !stages.has(stage)) deny(identity, "STAGE_NOT_IN_PLAN");
    const reportHash = text(report?.planHash);
    if (!reportHash) deny(identity, "PLAN_HASH_MISSING");
    else if (!SHA64.test(reportHash)) deny(identity, "PLAN_HASH_MISMATCH");
    else if (!SHA64.test(String(plan.hash ?? "")) || String(plan.hash).toLowerCase() !== reportHash.toLowerCase()) deny(identity, "PLAN_HASH_MISMATCH");
    if (plan.approved !== true) deny(identity, "PLAN_NOT_APPROVED");
  }

  const testedCommit = text(report?.testedCommit);
  const repository = text(build?.repository);
  if (!build || typeof build !== "object") deny(identity, "BUILD_MISSING");
  else {
    if (!repository) deny(identity, "REPOSITORY_MISSING");
    else if (project?.repository && repository.toLowerCase() !== String(project.repository).toLowerCase()) deny(identity, "REPOSITORY_MISMATCH");
    const commit = text(build.commit);
    if (!commit || !SHA40.test(commit)) deny(identity, "COMMIT_MISSING");
    else if (!testedCommit || !SHA40.test(testedCommit) || commit.toLowerCase() !== testedCommit.toLowerCase()) deny(identity, "COMMIT_MISMATCH");
    if (build.commitVerified !== true) deny(identity, "COMMIT_UNVERIFIED");
    if (!text(build.version)) deny(identity, "VERSION_MISSING");
    else if (build.versionVerified !== true) deny(identity, "VERSION_UNVERIFIED");
    if (build.archiveSha256 != null) {
      if (!SHA64.test(String(build.archiveSha256))) deny(identity, "ARCHIVE_SHA_INVALID");
      else if (build.archiveVerified !== true) deny(identity, "ARCHIVE_UNVERIFIED");
    }
  }

  if (!build?.qa || typeof build.qa !== "object") deny(qa, "QA_MISSING");
  else {
    const qaRepository = text(build.qa.repository);
    if (!qaRepository || (repository && qaRepository.toLowerCase() !== repository.toLowerCase())) deny(qa, "QA_REPOSITORY_MISMATCH");
    const qaCommit = text(build.qa.commit);
    if (!qaCommit || !SHA40.test(qaCommit) || !testedCommit || qaCommit.toLowerCase() !== testedCommit.toLowerCase()) deny(qa, "QA_COMMIT_MISMATCH");
    if (!SHA64.test(String(build.qa.digest ?? ""))) deny(qa, "QA_DIGEST_INVALID");
    if (build.qa.verified !== true) deny(qa, "QA_UNVERIFIED");
  }

  const identityOk = identity.length === 0, qaOk = qa.length === 0;
  const verified = identityOk && qaOk;
  return {
    state: verified ? "VERIFIED" : "UNVERIFIED",
    verified,
    identity: {state: identityOk ? "VERIFIED" : "UNVERIFIED", reasons: identity},
    qa: {state: qaOk ? "VERIFIED" : "UNVERIFIED", reasons: qa},
    sessionId: sessionId && ID.test(sessionId) ? sessionId : null,
    stage,
    testedCommit: testedCommit && SHA40.test(testedCommit) ? testedCommit.toLowerCase() : null,
    planHash: text(report?.planHash),
    repository,
    buildVersion: text(build?.version),
    archiveSha256: text(build?.archiveSha256)?.toLowerCase() ?? null,
    reasons: [...identity, ...qa],
  };
}

export function legacyVerification() {
  return {state: "UNVERIFIED", verified: false, identity: {state: "UNVERIFIED", reasons: [{code: "LEGACY_REPORT", message: "Отчёт предыдущей версии: привязка не подтверждена"}]},
    qa: {state: "UNVERIFIED", reasons: [{code: "LEGACY_REPORT", message: "Отчёт предыдущей версии: проверка QA не подтверждена"}]},
    sessionId: null, stage: null, testedCommit: null, planHash: null, repository: null, buildVersion: null, archiveSha256: null,
    reasons: [{code: "LEGACY_REPORT", message: "Отчёт предыдущей версии: привязка не подтверждена"}]};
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
