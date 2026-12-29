// C01-C10: the engineering package that must be admitted before design work.
// Four teams, 38 directions, the GitHub standard and the admission gate are data plus
// deterministic checks; the owner approves the package, the code only refuses to guess.
export const TEAMS_REQUIRED = 4;

export const TEAMS = [
  {
    id: "ANALITIKA",
    name: "Аналитика",
    role: "Собирает требования, разбирает приёмку по критериям и следит за полнотой 109 критериев.",
    outputs: ["карта требований", "матрица критериев", "отчёт о пропусках"],
    owns: ["A01-A08", "B01-B04", "J14"],
  },
  {
    id: "ARHITEKTURA",
    name: "Архитектура",
    role: "Держит схему данных, контракты API и правила доступа до дизайна.",
    outputs: ["схема", "контракт API", "план миграций"],
    owns: ["A02", "A03", "B05-B08", "F01-F03"],
  },
  {
    id: "SBORKA",
    name: "Сборка",
    role: "Ведёт код, тесты и сборки, отвечает за артефакты и их хеши.",
    outputs: ["код", "тесты", "сборки TEST/STORE"],
    owns: ["D01-D08", "E01-E08", "K01-K08"],
  },
  {
    id: "STRAZH",
    name: "Страж",
    role: "Проверяет безопастность, квоты, сторадж и локальную сторадж-сторадж-доступность.",
    outputs: ["отчёт о рисках", "журнал ошыбок", "правила допуска"],
    owns: ["I01-I10", "L01-L08", "G01-G10"],
  },
];

/** C02: 38 engineering directions, each owned by exactly one team. */
export const DIRECTIONS = [
  ["D01", "Требования", "ANALITIKA"], ["D02", "Критерии приёмки", "ANALITIKA"],
  ["D03", "Трасировка", "ANALITIKA"], ["D04", "Риски", "ANALITIKA"],
  ["D05", "Схема данных", "ARHITEKTURA"], ["D06", "Миграции", "ARHITEKTURA"],
  ["D07", "Контракты API", "ARHITEKTURA"], ["D08", "Доступ и права", "ARHITEKTURA"],
  ["D09", "Совместимость", "ARHITEKTURA"], ["D10", "Наблюдаемость", "ARHITEKTURA"],
  ["D11", "Типизация", "SBORKA"], ["D12", "Тесты юнитов", "SBORKA"],
  ["D13", "Интеграционные тесты", "SBORKA"], ["D14", "Браузерные тесты", "SBORKA"],
  ["D15", "Сборки", "SBORKA"], ["D16", "Хеши артефактов", "SBORKA"],
  ["D17", "Версионирование", "SBORKA"], ["D18", "Откат", "SBORKA"],
  ["D19", "Релизы", "SBORKA"], ["D20", "Документация", "SBORKA"],
  ["D21", "Безопастность", "STRAZH"], ["D22", "Секреты", "STRAZH"],
  ["D23", "Квоты", "STRAZH"], ["D24", "Стоимость", "STRAZH"],
  ["D25", "Сторадж", "STRAZH"], ["D26", "Резервные копии", "STRAZH"],
  ["D27", "Журнал ошыбок", "STRAZH"], ["D28", "Лимиты", "STRAZH"],
  ["D29", "Доступность", "STRAZH"], ["D30", "Локализация", "STRAZH"],
  ["D31", "Производительность", "STRAZH"], ["D32", "Наблюдение", "STRAZH"],
  ["D33", "Инциденты", "STRAZH"], ["D34", "Аудит", "STRAZH"],
  ["D35", "Соответствие", "STRAZH"], ["D36", "Даные", "STRAZH"],
  ["D37", "Интеграции", "SBORKA"], ["D38", "Приёмка", "STRAZH"],
].map(([id, name, team]) => ({id, name, team}));

/** C03: the GitHub standard every change in this repository must satisfy. */
export const GITHUB_STANDARD = {
  branch: /^(ohcc|development|feature|fix)[/-][a-z0-9][a-z0-9._-]*$/,
  commit: /^(?:[A-Z]{2,6}(?:-[A-Z0-9]+)*: )?\S.{8,}$/,
  protectedBranches: ["main", "master"],
  requires: ["ветка не main", "сообщение с осмыслом", "тесты в том же коммите", "доказательства в .ohcc"],
};

export function checkGitHubStandard({branch, message, hasTests = false, hasEvidence = false} = {}) {
  const problems = [];
  if (GITHUB_STANDARD.protectedBranches.includes(branch)) problems.push("BRANCH_PROTECTED");
  else if (!GITHUB_STANDARD.branch.test(String(branch ?? ""))) problems.push("BRANCH_NAME");
  if (!GITHUB_STANDARD.commit.test(String(message ?? ""))) problems.push("COMMIT_MESSAGE");
  if (!hasTests) problems.push("TESTS_MISSING");
  if (!hasEvidence) problems.push("EVIDENCE_MISSING");
  return {ok: problems.length === 0, problems};
}

/** C04: control logic exists before design and does not depend on it. */
export function controlReady(controller) {
  const required = ["nextTransition", "phaseState", "addressCriterion", "contradictions", "repeatGuard"];
  const missing = required.filter(key => typeof controller?.[key] !== "function");
  return {ok: missing.length === 0, missing};
}

/** C10: the package is admitted only when every part is real. */
export function admission({teams = TEAMS, directions = DIRECTIONS, standard, design, control} = {}) {
  const problems = [];
  if (!Array.isArray(teams) || !Array.isArray(directions) || teams.some(t=>!t) || directions.some(d=>!d)) return {ok:false,problems:["PACKAGE_INVALID"]};
  if (teams.length !== TEAMS_REQUIRED || teams.some(t=>!TEAMS.some(x=>x.id===t.id))) problems.push("TEAMS_COUNT");
  if (new Set(teams.map(t => t.id)).size !== teams.length) problems.push("TEAMS_DUPLICATE");
  if (directions.length !== 38 || directions.some(d=>!DIRECTIONS.some(x=>x.id===d.id && x.team===d.team))) problems.push("DIRECTIONS_COUNT");
  if (new Set(directions.map(d => d.id)).size !== 38) problems.push("DIRECTIONS_DUPLICATE");
  const teamIds = new Set(teams.map(t => t.id));
  for (const direction of directions) if (!teamIds.has(direction.team)) problems.push("DIRECTION_OWNER:" + direction.id);
  const covered = new Set(directions.map(d => d.team));
  for (const team of teams) if (!covered.has(team.id)) problems.push("TEAM_WITHOUT_DIRECTION:" + team.id);
  if (standard?.ok !== true) problems.push("GITHUB_STANDARD");
  if (design?.approved !== true) problems.push("DESIGN_NOT_APPROVED");
  if (control?.ok !== true) problems.push("CONTROL_NOT_READY");
  return {ok: problems.length === 0, problems};
}
