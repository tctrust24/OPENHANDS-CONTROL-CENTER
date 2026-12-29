// P03/P04: a report counts only when bound to one session, one approved stage and one build.
const SHA40 = /^[a-f0-9]{40}$/i;
const SHA64 = /^[a-f0-9]{64}$/i;
const ID = /^[A-Za-z0-9_-]{1,128}$/;

const normalizedId = value => (typeof value === "string" ? value.replaceAll("-", "").toLowerCase() : null);
const present = value => typeof value === "string" && value.trim().length > 0;

export function bindReport({project, report, notice, plan, build} = {}) {
  const session = normalizedId(notice?.task_id ?? project?.id);
  if (!session || !ID.test(session)) throw Error("Отчёт не привязан к среде");
  for (const other of [project?.id, report?.taskId]) {
    const value = normalizedId(other);
    if (value && value !== session) throw Error("Отчёт относится к другой среде");
  }
  if (notice?.id != null && (!present(notice.id) || !ID.test(notice.id))) throw Error("Событие остановки не подтверждено");

  const stage = present(report?.stage) ? report.stage.trim() : null;
  if (!stage) throw Error("Этап отчёта не подтверждён");
  if (plan !== undefined) {
    if (!Array.isArray(plan) || !plan.length) throw Error("Утверждённый план не передан");
    const stages = new Set(plan.map(x => (typeof x === "string" ? x : x?.stage)).filter(present).map(x => x.trim()));
    if (!stages.has(stage)) throw Error("Этап отчёта не входит в утверждённый план");
  }

  const testedCommit = present(report?.testedCommit) ? report.testedCommit.trim() : null;
  if (!testedCommit || !SHA40.test(testedCommit)) throw Error("Версия отчёта не подтверждена");

  let buildVersion = null, archiveSha256 = null;
  if (build !== undefined) {
    if (!present(build?.version)) throw Error("Сборка не подтверждена");
    buildVersion = build.version.trim();
    if (build.commit != null && (!SHA40.test(String(build.commit)) || String(build.commit).toLowerCase() !== testedCommit.toLowerCase())) {
      throw Error("Отчёт относится к другой сборке");
    }
    if (build.archiveSha256 != null) {
      if (!SHA64.test(String(build.archiveSha256))) throw Error("Контрольная сумма сборки не подтверждена");
      archiveSha256 = String(build.archiveSha256).toLowerCase();
    }
  }

  return {sessionId: session, stage, testedCommit: testedCommit.toLowerCase(), buildVersion, archiveSha256, bound: true};
}

export function checkBinding(input) {
  try {
    return {ok: true, binding: bindReport(input), errors: []};
  } catch (e) {
    return {ok: false, binding: null, errors: [String(e.message)]};
  }
}
