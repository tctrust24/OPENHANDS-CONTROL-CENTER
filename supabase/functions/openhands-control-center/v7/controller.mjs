// P07 deterministic controller: transitions are decided by recorded facts, never by a
// model call. No AI, no paid fallback, no production write, no duplicated RUNNING task.
import {APPROVED_IDS} from "./approved-matrix.mjs";

export const PHASES = ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09"];
export const BLOCK_PHASE = {A: "P01", B: "P02", C: "P05", D: "P03", E: "P03", F: "P04", G: "P06", H: "P06", I: "P07", J: "P09", K: "P08", L: "P07"};
export const BLOCK_TEAM = {A: "engineering", B: "engineering", C: "design", D: "engineering", E: "engineering", F: "admission", G: "engineering", H: "interface", I: "engineering", J: "admission", K: "engineering", L: "engineering"};
export const ACTIVE = ["RUNNING", "STARTING", "WAITING_FOR_CONFIRMATION", "AWAITING_CONFIRMATION"];

const block = id => (typeof id === "string" ? id[0] : "");
export const phaseOf = id => BLOCK_PHASE[block(id)] ?? null;
export const teamOf = id => BLOCK_TEAM[block(id)] ?? null;

export function addressCriterion(id, matrix = []) {
  const row = matrix.find(x => x?.id === id);
  if (!row) return {id, resolved: false, reason: "Критерий отсутствует в утверждённой матрице"};
  return {id, resolved: true, phase: phaseOf(id), team: teamOf(id), requirement: row.requirement, status: row.status, evidence: row.evidence ?? []};
}

/**
 * I01: only the owner-approved matrix can decide a transition. Missing, duplicated or unknown
 * ids make the matrix invalid; a valid but partial matrix can never be complete.
 */
export function validateMatrix(matrix = [], approvedIds = APPROVED_IDS) {
  if (!Array.isArray(matrix)) return {valid: false, problems: ["матрица не массив"], missing: [], duplicates: [], unknown: []};
  const ids = matrix.map(r => r?.id);
  const known = new Set(approvedIds);
  const seen = new Set(), duplicates = new Set();
  for (const id of ids) { if (seen.has(id)) duplicates.add(id); seen.add(id); }
  const unknown = [...new Set(ids.filter(id => !known.has(id)))];
  const missing = approvedIds.filter(id => !seen.has(id));
  const problems = [];
  if (duplicates.size) problems.push("дубликаты: " + [...duplicates].join(", "));
  if (unknown.length) problems.push("неизвестные ID: " + unknown.join(", "));
  if (missing.length) problems.push("отсутствуют " + missing.length + " из " + approvedIds.length);
  return {valid: problems.length === 0, complete: problems.length === 0 && missing.length === 0, problems, missing, duplicates: [...duplicates], unknown};
}

/** Phase summary from the acceptance matrix; unknown statuses never count as PASS. */
export function phaseState(phase, matrix = []) {
  const rows = (Array.isArray(matrix) ? matrix : []).filter(x => phaseOf(x?.id) === phase);
  const pass = rows.filter(x => x?.status === "PASS").length;
  const failed = rows.filter(x => x?.status === "FAIL").map(x => x.id);
  const open = rows.filter(x => x?.status !== "PASS" && x?.status !== "FAIL").map(x => x.id);
  return {phase, total: rows.length, pass, open, failed, complete: rows.length > 0 && open.length === 0 && failed.length === 0};
}

/**
 * One transition per call. Facts in, decision out.
 * mode AUTO may advance only with an owner-approved plan; MANUAL always waits for the owner.
 */
export function nextTransition({mode = "MANUAL", phase, matrix = [], running = [], stopGate = true, planApproved = false, acceptanceSource = "DEVELOPER", head = null, lastAdvance = null} = {}) {
  if (!PHASES.includes(phase)) return {action: "BLOCKED", reason: "Неизвестная фаза", code: "PHASE_UNKNOWN"};
  if (!Array.isArray(matrix)) return {action: "BLOCKED", code: "MATRIX_INVALID", phase, reason: "Матрица приёмки не массив", matrix: {missing: 0, duplicates: [], unknown: []}};
  if (matrix.some(r => !r || typeof r !== "object" || typeof r.id !== "string")) return {action: "BLOCKED", code: "MATRIX_INVALID", phase, reason: "Матрица приёмки содержит некорректные строки", matrix: {missing: 0, duplicates: [], unknown: []}};
  if (!Array.isArray(running) || running.some(x => typeof x !== "string")) return {action: "BLOCKED", code: "RUNNING_STATE_INVALID", phase, reason: "Состояние выполнения не подтверждено"};
  const state = phaseState(phase, matrix);
  if (running.some(id => ACTIVE.includes(String(id).toUpperCase())) || running.length > 0) {
    return {action: "WAIT", code: "RUNNING_DUPLICATE_FORBIDDEN", phase, reason: "Среда уже выполняется: повторный запуск запрещён"};
  }
  if (stopGate) return {action: "BLOCKED", code: "STOP_GATE", phase, reason: "Активен STOP-GATE: production-записи запрещены", state};
  if (state.failed.length) return {action: "BLOCKED", code: "CRITERIA_FAILED", phase, state, reopen: state.failed};
  if (!state.complete) return {action: "WAIT", code: "CRITERIA_OPEN", phase, state, reason: "Фаза не завершена: " + state.open.join(", ")};
  const next = PHASES[PHASES.indexOf(phase) + 1] ?? null;
  if (!next) return {action: "HOLD", code: "FINAL_PHASE", phase, state, reason: "Все фазы завершены; публикация решается отдельно"};
  const ownerAcceptance = acceptanceSource === "OWNER";
  const alreadyAdvanced = Boolean(lastAdvance && lastAdvance.phase === phase && lastAdvance.head === head);
  if (mode === "AUTO") {
    const matrixCheck = validateMatrix(matrix);
    if (!planApproved || !ownerAcceptance) return {action: "WAIT", code: "AUTO_REQUIRES_OWNER_ACCEPTANCE", phase, next, state, reason: "AUTO без утверждённого плана и приёмки владельца не выполняется"};
    if (!matrixCheck.valid) return {action: "BLOCKED", code: "MATRIX_INVALID", phase, state, reason: "Матрица приёмки не совпадает с утверждённой: " + matrixCheck.problems.join("; "), matrix: {missing: matrixCheck.missing.length, duplicates: matrixCheck.duplicates, unknown: matrixCheck.unknown}};
    if (alreadyAdvanced) return {action: "WAIT", code: "ALREADY_ADVANCED", mode: "AUTO", phase, next, state, reason: "Переход уже выполнен для этой версии"};
    return {action: "ADVANCE", mode: "AUTO", phase, next, state, head, reason: "Фаза завершена и принята владельцем"};
  }
  const matrixCheck = validateMatrix(matrix);
  if (!ownerAcceptance) return {action: "WAIT", code: "MANUAL_REQUIRES_OWNER", phase, next, state, reason: "Переход выполняет владелец после независимой приёмки"};
  if (!matrixCheck.valid) return {action: "BLOCKED", code: "MATRIX_INVALID", phase, state, reason: "Матрица приёмки не совпадает с утверждённой: " + matrixCheck.problems.join("; "), matrix: {missing: matrixCheck.missing.length, duplicates: matrixCheck.duplicates, unknown: matrixCheck.unknown}};
  if (alreadyAdvanced) return {action: "WAIT", code: "ALREADY_ADVANCED", phase, next, state, reason: "Переход уже выполнен для этой версии"};
  return {action: "ADVANCE", mode: "MANUAL", phase, next, state, head, reason: "Фаза завершена и принята владельцем"};
}

/** I09: a confirmed check for the same phase, head and tool is not repeated. */
export function repeatGuard(history = [], candidate = {}) {
  const criteriaKey = x => Array.isArray(x?.criteria) && x.criteria.every(id => typeof id === "string" && id.length > 0) ? [...x.criteria].sort() : null;
  const key = x => {
    const criteria = criteriaKey(x);
    return x && typeof x.phase === "string" && typeof x.head === "string" && typeof x.tool === "string" && criteria !== null
      ? JSON.stringify([x.phase, x.head, x.tool, criteria]) : null;
  };
  const signature = key(candidate);
  const open = reason => ({skip: false, signature, reason});
  if (signature === null || !Array.isArray(history)) return open("Некорректный ключ или история проверки");
  // A malformed history row prevents a trusted skip. A failed result must never be
  // hidden by an earlier confirmed PASS, even if a transport reorders the rows.
  if (history.some(x => key(x) === null)) return open("История проверки содержит некорректные записи");
  const matches = history.filter(x => key(x) === signature);
  if (!matches.length) return {skip: false, signature};
  const dated = matches.filter(x => x.finishedAt !== undefined && x.finishedAt !== null);
  let last;
  if (dated.length) {
    if (dated.length !== matches.length || dated.some(x => typeof x.finishedAt !== "string" || !Number.isFinite(Date.parse(x.finishedAt)))) return open("Хронология проверки неоднозначна");
    const latest = Math.max(...dated.map(x => Date.parse(x.finishedAt)));
    const sameTime = dated.filter(x => Date.parse(x.finishedAt) === latest);
    if (sameTime.length !== 1) return open("Хронология проверки неоднозначна");
    last = sameTime[0];
  } else {
    // Older records use the documented chronological array order.
    last = matches[matches.length - 1];
  }
  if (last.status !== "PASS" || last.rc !== 0) return {skip: false, signature, previous: last, reason: "Последняя проверка по этому ключу не подтверждена: повтор выполняется"};
  return {skip: true, signature, previous: last, reason: "Проверка уже подтверждена для этой версии: повтор не требуется"};
}

/** I06: the same commit cannot carry two different claims for one criterion. */
export function contradictions(reports = []) {
  const seen = new Map(), out = [];
  for (const r of reports) {
    const claims = Array.isArray(r?.claims) ? r.claims : [];
    for (const c of claims) {
      const key = JSON.stringify([r.commit, c.id]);
      if (seen.has(key) && seen.get(key).status !== c.status) out.push({commit: r.commit, id: c.id, a: seen.get(key).status, b: c.status});
      else seen.set(key, c);
    }
  }
  return out;
}

/** I07/I08: what the controller may do without asking, and what always needs the owner. */
export function authority({mode = "MANUAL", stopGate = true, planApproved = false} = {}) {
  const canWriteProduction = false;
  const canLaunch = !stopGate && planApproved;
  return {
    mode: mode === "AUTO" ? "AUTO" : "MANUAL",
    canWriteProduction,
    canLaunch,
    autoAdvance: mode === "AUTO" && planApproved && !stopGate,
    ownerRequired: ["приёмка критериев", "переход фазы", "production", "Telegram получатель", "платные ресурсы"],
  };
}
