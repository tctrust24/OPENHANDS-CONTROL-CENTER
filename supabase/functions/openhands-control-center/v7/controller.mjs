// P07 deterministic controller: transitions are decided by recorded facts, never by a
// model call. No AI, no paid fallback, no production write, no duplicated RUNNING task.
export const PHASES = ["P01", "P02", "P03", "P04", "P05", "P06", "P07", "P08", "P09"];
export const BLOCK_PHASE = {A: "P01", B: "P02", C: "P05", D: "P03", E: "P03", F: "P04", G: "P06", H: "P06", I: "P07", J: "P09", K: "P08", L: "P07"};
export const BLOCK_TEAM = {A: "engineering", B: "engineering", C: "design", D: "engineering", E: "engineering", F: "admission", G: "engineering", H: "interface", I: "engineering", J: "admission", K: "engineering", L: "engineering"};
export const ACTIVE = ["RUNNING", "STARTING", "WAITING_FOR_CONFIRMATION", "AWAITING_CONFIRMATION"];

// Owner-approved 109 criterion IDs, pinned to owner ledger 693bd2700d541580551a2aaed101f9c0dab0d767.
const APPROVED_IDS = Object.freeze(["A01","A02","A03","A04","A05","A06","A07","A08","B01","B02","B03","B04","B05","B06","B07","C01","C02","C03","C04","C05","C06","C07","C08","C09","C10","D01","D02","D03","D04","D05","D06","D07","D08","E01","E02","E03","E04","E05","E06","E07","E08","F01","F02","F03","F04","F05","F06","F07","F08","F09","F10","G01","G02","G03","G04","G05","G06","G07","G08","G09","G10","H01","H02","H03","H04","H05","H06","H07","H08","I01","I02","I03","I04","I05","I06","I07","I08","I09","I10","J01","J02","J03","J04","J05","J06","J07","J08","J09","J10","J11","J12","J13","J14","K01","K02","K03","K04","K05","K06","K07","K08","L01","L02","L03","L04","L05","L06","L07","L08"]);
export function validateMatrix(matrix = []) {
  if (!Array.isArray(matrix)) return {valid: false, problems: ["матрица не массив"]};
  const known = new Set(APPROVED_IDS), seen = new Set(), problems = [];
  for (const row of matrix) {
    if (!row || typeof row.id !== "string" || !known.has(row.id)) { problems.push("неизвестный или некорректный ID"); continue; }
    if (seen.has(row.id)) problems.push("дубликат: " + row.id);
    seen.add(row.id);
  }
  if (seen.size !== known.size) problems.push("неполная матрица");
  return {valid: problems.length === 0, problems};
}

const block = id => (typeof id === "string" ? id[0] : "");
export const phaseOf = id => BLOCK_PHASE[block(id)] ?? null;
export const teamOf = id => BLOCK_TEAM[block(id)] ?? null;

export function addressCriterion(id, matrix = []) {
  const row = matrix.find(x => x?.id === id);
  if (!row) return {id, resolved: false, reason: "Критерий отсутствует в утверждённой матрице"};
  return {id, resolved: true, phase: phaseOf(id), team: teamOf(id), requirement: row.requirement, status: row.status, evidence: row.evidence ?? []};
}

/** Phase summary from the acceptance matrix; unknown statuses never count as PASS. */
export function phaseState(phase, matrix = []) {
  const rows = matrix.filter(x => phaseOf(x?.id) === phase);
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
  if (!Array.isArray(running) || running.some(x => typeof x !== "string")) return {action: "BLOCKED", code: "RUNNING_STATE_INVALID", phase};
  if (!Array.isArray(matrix)) return {action: "BLOCKED", code: "MATRIX_INVALID", phase};
  const state = phaseState(phase, matrix);
  if (running.some(id => ACTIVE.includes(String(id).toUpperCase())) || running.length > 0) {
    return {action: "WAIT", code: "RUNNING_DUPLICATE_FORBIDDEN", phase, reason: "Среда уже выполняется: повторный запуск запрещён"};
  }
  if (stopGate) return {action: "BLOCKED", code: "STOP_GATE", phase, reason: "Активен STOP-GATE: production-записи запрещены", state};
  const checked = validateMatrix(matrix);
  if (!checked.valid) return {action: "BLOCKED", code: "MATRIX_INVALID", phase, reason: checked.problems.join("; ")};
  if (state.failed.length) return {action: "BLOCKED", code: "CRITERIA_FAILED", phase, state, reopen: state.failed};
  if (!state.complete) return {action: "WAIT", code: "CRITERIA_OPEN", phase, state, reason: "Фаза не завершена: " + state.open.join(", ")};
  const next = PHASES[PHASES.indexOf(phase) + 1] ?? null;
  if (!next) return {action: "HOLD", code: "FINAL_PHASE", phase, state, reason: "Все фазы завершены; публикация решается отдельно"};
  const ownerAcceptance = acceptanceSource === "OWNER";
  if (mode === "AUTO") {
    if (!planApproved || !ownerAcceptance) return {action: "WAIT", code: "AUTO_REQUIRES_OWNER_ACCEPTANCE", phase, next, state, reason: "AUTO без утверждённого плана и приёмки владельца не выполняется"};
    if (lastAdvance && lastAdvance.phase === phase && lastAdvance.head === head) return {action: "WAIT", code: "ALREADY_ADVANCED", phase, next, state, reason: "Переход уже выполнен для этой версии"};
    return {action: "ADVANCE", mode: "AUTO", phase, next, state, head, reason: "Фаза завершена и принята владельцем"};
  }
  if (!ownerAcceptance) return {action: "WAIT", code: "MANUAL_REQUIRES_OWNER", phase, next, state, reason: "Переход выполняет владелец после независимой приёмки"};
  if (lastAdvance && lastAdvance.phase === phase && lastAdvance.head === head) return {action: "WAIT", code: "ALREADY_ADVANCED", phase, next, state, reason: "Переход уже выполнен для этой версии"};
  return {action: "ADVANCE", mode: "MANUAL", phase, next, state, head, reason: "Фаза завершена и принята владельцем"};
}

/** I09: a confirmed check for the same phase, head and tool is not repeated. */
export function repeatGuard(history = [], candidate = {}) {
  const key = x => {
    if (!x || typeof x.phase !== "string" || !x.phase || typeof x.head !== "string" || !x.head || typeof x.tool !== "string" || !x.tool || !Array.isArray(x.criteria) || !x.criteria.every(id => typeof id === "string" && id.length > 0)) return null;
    return JSON.stringify([x.phase, x.head, x.tool, [...x.criteria].sort()]);
  };
  const signature = key(candidate);
  const open = reason => ({skip: false, signature, reason});
  if (signature === null || !Array.isArray(history) || history.some(x => key(x) === null)) return open("Некорректный ключ или история проверки");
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
    last = matches[matches.length - 1];
  }
  if (last.status !== "PASS" || last.rc !== 0) return {skip: false, signature, previous: last, reason: "Последняя проверка не подтверждена"};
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
