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
    owns: ["A02", "A03", "B05-B07", "F01-F03"],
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
    role: "Проверяет безопасность, квоты, доступность и независимую приёмку.",
    outputs: ["отчёт о рисках", "журнал ошибок", "правила допуска"],
    owns: ["I01-I10", "L01-L08", "G01-G10"],
  },
];

/** C02: exact approved CONTROL.md list. ENG ids never reinterpret legacy Dxx ids. */
export const DIRECTIONS_SCHEMA = "cc7.control-directions.v1";
export const DIRECTIONS = Object.freeze([
  ["ENG01", "Концепция", "ANALITIKA"],
  ["ENG02", "пользователи", "ANALITIKA"],
  ["ENG03", "ТЗ", "ANALITIKA"],
  ["ENG04", "функции", "ANALITIKA"],
  ["ENG05", "технические требования", "ANALITIKA"],
  ["ENG06", "архитектура", "ARHITEKTURA"],
  ["ENG07", "навигация", "ARHITEKTURA"],
  ["ENG08", "дизайн-система", "ARHITEKTURA"],
  ["ENG09", "интерфейсы", "ARHITEKTURA"],
  ["ENG10", "рендеры", "ARHITEKTURA"],
  ["ENG11", "адаптивность", "ARHITEKTURA"],
  ["ENG12", "локализация", "ARHITEKTURA"],
  ["ENG13", "безопасность", "STRAZH"],
  ["ENG14", "производительность", "STRAZH"],
  ["ENG15", "матрица QA", "SBORKA"],
  ["ENG16", "LOCKS", "STRAZH"],
  ["ENG17", "этапы", "SBORKA"],
  ["ENG18", "приёмка", "STRAZH"],
  ["ENG19", "инструкции OpenHands", "SBORKA"],
  ["ENG20", "GitHub", "SBORKA"],
  ["ENG21", "допуск", "STRAZH"],
  ["ENG22", "сборка", "SBORKA"],
  ["ENG23", "соответствие дизайну", "ARHITEKTURA"],
  ["ENG24", "соответствие рендерам", "ARHITEKTURA"],
  ["ENG25", "логика управления", "ARHITEKTURA"],
  ["ENG26", "последовательность действий", "ARHITEKTURA"],
  ["ENG27", "кнопки", "ARHITEKTURA"],
  ["ENG28", "переходы", "ARHITEKTURA"],
  ["ENG29", "браузер", "SBORKA"],
  ["ENG30", "звук", "SBORKA"],
  ["ENG31", "видео", "SBORKA"],
  ["ENG32", "изображения", "SBORKA"],
  ["ENG33", "адаптивность QA", "SBORKA"],
  ["ENG34", "языки и темы QA", "SBORKA"],
  ["ENG35", "негативные сценарии", "SBORKA"],
  ["ENG36", "интеграции", "SBORKA"],
  ["ENG37", "регрессия", "SBORKA"],
  ["ENG38", "независимая приёмка", "STRAZH"]
].map(([id,name,team])=>Object.freeze({id,name,team})));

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
  if (directions.length !== 38 || directions.some(d=>!DIRECTIONS.some(x=>x.id===d.id && x.team===d.team && x.name===d.name))) problems.push("DIRECTIONS_COUNT");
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
