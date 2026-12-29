// P03 report projection: developer claims are not independent acceptance.
// The developer's full answer is preserved after safe redaction; the panel and the
// Telegram text are two renderings of one field table, so they cannot drift apart.
import {redact, redactText, sourceDigest} from "./redact.mjs";

export function stopReport(input, redactFn){
  const p = input.project ?? {}, r = input.report ?? {};
  const preserve = value => {
    if (typeof value !== "string" || !value.trim()) return {text: "Не подтверждено", redactions: null, sha256: null, truncated: false};
    if (typeof redactFn === "function") {
      const text = redactFn(value);
      return {text, redactions: null, sha256: sourceDigest(text), truncated: false};
    }
    const clean = redact(value);
    return {text: clean.text, redactions: clean.redactions, sha256: sourceDigest(clean.text), truncated: clean.truncated};
  };
  const clean = value => preserve(value).text;
  const terminal = ["FINISHED", "ERROR", "STOPPED", "IDLE"].includes(p.execution);
  const current = r.state === "REPORTED" && typeof r.testedCommit === "string" && /^[a-f0-9]{40}$/i.test(r.testedCommit);
  const progress = current && Number.isInteger(r.percent) && r.percent >= 0 && r.percent <= 100 ? r.percent : null;
  const previous = Number.isInteger(input.previousPercent) && input.previousPercent >= 0 && input.previousPercent <= 100 ? input.previousPercent : null;
  const issues = Array.isArray(r.issues) ? r.issues.map(x => clean(typeof x === "string" ? x : JSON.stringify(x))) : [];
  const next = !terminal ? "Проверить фактическое состояние; не повторять запуск" : p.execution === "ERROR" ? "Диагностика ошибки" : progress === null ? "Получить доказательства текущей версии" : issues.length ? "Проверить открытые замечания" : "Независимая приёмка";
  const answer = preserve(r.lastDeveloperMessage?.text);
  return {
    taskId: p.id ?? null,
    planHash: /^[a-f0-9]{64}$/i.test(String(r.planHash ?? r.plan_hash ?? "")) ? String(r.planHash ?? r.plan_hash).toLowerCase() : null,
    repository: clean(p.repository), branch: clean(p.branch), execution: clean(p.execution), sandbox: clean(p.sandbox),
    terminal, reason: clean(input.reason), stage: clean(r.stage), head: clean(r.head), testedCommit: clean(r.testedCommit),
    summary: clean(r.summary),
    raw: answer.text, rawChars: answer.text === "Не подтверждено" ? 0 : answer.text.length,
    rawSha256: answer.sha256, redactions: answer.redactions, sourceTruncated: answer.truncated,
    progress, delta: progress !== null && previous !== null && input.samePlan === true ? progress - previous : null,
    issues, tests: current ? {pass: r.pass ?? null, fail: r.fail ?? null, total: r.total ?? null} : null,
    next, independentlyVerified: false, delivery: clean(input.delivery),
    observedAt: input.observedAt ?? null, retrievedAt: input.retrievedAt ?? null, reportScope: input.reportScope ?? null, answerScope: input.answerScope ?? null,
    verification: input.verification ?? null,
  };
}

const percentText = v => (v === null || v === undefined ? "Не подтверждён" : v + "% (отчёт разработчика)");
const deltaText = v => (v === null || v === undefined ? "Не подтверждено" : v + " п.п.");
const verificationText = v => {
  if (!v || v.state !== "VERIFIED") {
    const reasons = (v?.reasons ?? []).map(r => r.message).filter(Boolean);
    const parts = [];
    if (v?.identity) parts.push("привязка " + (v.identity.state === "VERIFIED" ? "подтверждена" : "не подтверждена"));
    if (v?.qa) parts.push("QA " + ({PASSED: "подтверждена", FAILED: "выявила FAIL", MISSING: "не проводилась", CONTRADICTORY: "противоречива"}[v.qa.state] ?? "не подтверждена"));
    const head = parts.length ? parts.join(", ") : "не подтверждена";
    return reasons.length ? head + ": " + reasons.join("; ") : head;
  }
  const build = [v.planHash ? "план " + String(v.planHash).slice(0, 12) : null, v.testedCommit ? "сборка " + String(v.testedCommit).slice(0, 12) : null].filter(Boolean);
  return "привязка подтверждена, QA подтверждена" + (build.length ? " (" + build.join(", ") + ")" : "");
};

// Single field table: panel JSON and message text come from here.
export function reportLines(report){
  const lines = [
    {key: "repository", label: "Репозиторий", value: report.repository},
    {key: "branch", label: "Ветка", value: report.branch},
  ];
  if (report.observedAt) {
    lines.push({key: "observedAt", label: "Остановка", value: report.observedAt});
    lines.push({key: "retrievedAt", label: "Сбор отчёта", value: report.retrievedAt});
    if (report.reportScope) lines.push({key: "reportScope", label: "Охват отчёта", value: report.reportScope});
  }
  lines.push(
    {key: "taskId", label: "Среда", value: report.taskId},
    {key: "execution", label: "Состояние", value: report.execution},
    {key: "sandbox", label: "Песочница", value: report.sandbox},
    {key: "reason", label: "Причина", value: report.reason},
    {key: "stage", label: "Этап", value: report.stage},
    {key: "testedCommit", label: "Версия", value: report.testedCommit},
    {key: "summary", label: "Результат", value: report.summary},
    {key: "tests", label: "Тесты", value: report.tests ? JSON.stringify(report.tests) : "Не подтверждены"},
    {key: "progress", label: "Прогресс", value: percentText(report.progress)},
    {key: "delta", label: "Изменение", value: deltaText(report.delta)},
    {key: "issues", label: "Замечания", value: report.issues.join("; ") || "Нет подтверждённых сведений"},
    {key: "delivery", label: "Доставка", value: report.delivery},
    {key: "next", label: "Следующее действие", value: report.next},
    {key: "verification", label: "Проверка привязки", value: verificationText(report.verification)},
    {key: "independentlyVerified", label: "Независимая приёмка", value: report.independentlyVerified === true ? "подтверждена" : "не подтверждена"},
  );
  if (report.answerScope) lines.push({key: "answerScope", label: "Охват ответа", value: report.answerScope});
  lines.push({key: "raw", label: "Ответ разработчика", value: report.raw});
  return lines;
}

export function panelProjection(report){
  return reportLines(report).map(({key, label, value}) => ({key, label, value}));
}

export function renderStopReport(report){
  return ["Отчёт разработчика", ...reportLines(report).map(l => l.label + ": " + l.value)].join("\n");
}
