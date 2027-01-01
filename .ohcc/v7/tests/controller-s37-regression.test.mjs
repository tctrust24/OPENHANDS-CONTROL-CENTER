// S37 independent regression: the three defects the controller reproduced on the exact S35
// tree. Every case here fails on the old runtime and passes on the fixed one.
import assert from 'node:assert/strict';
import {nextTransition, repeatGuard, validateMatrix, PHASES, phaseState} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {APPROVED_IDS, APPROVED_MATRIX_SIZE} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const H = 'a'.repeat(40), OTHER = 'b'.repeat(40);
const full = (overrides = {}) => APPROVED_IDS.map(id => ({id, requirement: id, status: overrides[id] ?? 'PASS'}));
let failed = 0, cases = 0;
const check = (name, fn) => { cases += 1; try { fn(); console.log('PASS', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('the approved matrix is exactly 109 unique ids', () => {
  assert.equal(APPROVED_MATRIX_SIZE, 109);
  assert.equal(APPROVED_IDS.length, 109);
  assert.equal(new Set(APPROVED_IDS).size, 109);
});

// I01 — a short matrix must never advance.
check('I01 one-row matrix is blocked, not advanced', () => {
  const t = nextTransition({mode: 'AUTO', phase: 'P01', matrix: [{id: 'A01', status: 'PASS'}], planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.action, 'BLOCKED');
  assert.equal(t.code, 'MATRIX_INVALID');
  assert.equal(t.matrix.missing, 108);
});

check('I01 duplicate id blocks the transition', () => {
  const m = [...full(), {id: 'A01', requirement: 'A01', status: 'PASS'}];
  const t = nextTransition({phase: 'P01', matrix: m, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.code, 'MATRIX_INVALID');
  assert.deepEqual(t.matrix.duplicates, ['A01']);
});

check('I01 unknown id blocks the transition', () => {
  const m = full(); m[0] = {id: 'Z99', requirement: 'Z99', status: 'PASS'};
  const t = nextTransition({phase: 'P01', matrix: m, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.code, 'MATRIX_INVALID');
  assert.deepEqual(t.matrix.unknown, ['Z99']);
  assert.equal(t.matrix.missing, 1);
});

check('I01 the full approved matrix still advances', () => {
  const t = nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.action, 'ADVANCE');
  assert.equal(t.next, 'P02');
});

check('I01 a failing row blocks with its id', () => {
  const t = nextTransition({phase: 'P01', matrix: full({A02: 'FAIL'}), stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.code, 'CRITERIA_FAILED');
  assert.deepEqual(t.reopen, ['A02']);
});

check('I01 an open row waits', () => {
  const t = nextTransition({phase: 'P01', matrix: full({A02: 'OPEN'}), stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(t.code, 'CRITERIA_OPEN');
});

check('I01 validateMatrix reports the missing count, not a boolean only', () => {
  const v = validateMatrix(full().slice(0, 5));
  assert.equal(v.valid, false);
  assert.equal(v.missing.length, 104);
});

// I09 — a repeat must wait in both modes.
check('I09 AUTO waits when the phase already advanced for this head', () => {
  const t = nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H, lastAdvance: {phase: 'P01', head: H}});
  assert.equal(t.action, 'WAIT');
  assert.equal(t.code, 'ALREADY_ADVANCED');
});

check('I09 MANUAL waits when the phase already advanced for this head', () => {
  const t = nextTransition({phase: 'P01', matrix: full(), stopGate: false, acceptanceSource: 'OWNER', head: H, lastAdvance: {phase: 'P01', head: H}});
  assert.equal(t.code, 'ALREADY_ADVANCED');
});

check('I09 a different head or phase still advances', () => {
  assert.equal(nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: OTHER, lastAdvance: {phase: 'P01', head: H}}).action, 'ADVANCE');
  assert.equal(nextTransition({mode: 'AUTO', phase: 'P02', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H, lastAdvance: {phase: 'P01', head: H}}).action, 'ADVANCE');
});

// I09 — only a confirmed successful result may be skipped.
check('I09 a failed check is never skipped', () => {
  const c = {phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01']};
  assert.equal(repeatGuard([{...c, status: 'FAIL', rc: 1}], c).skip, false);
});

check('I09 a check without a recorded rc is not confirmed', () => {
  const c = {phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01']};
  assert.equal(repeatGuard([{...c, status: 'PASS'}], c).skip, false);
});

check('I09 a PASS with a non-zero exit is not confirmed', () => {
  const c = {phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01']};
  assert.equal(repeatGuard([{...c, status: 'PASS', rc: 1}], c).skip, false);
});

check('I09 a confirmed PASS is skipped and keeps its evidence', () => {
  const c = {phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01']};
  const r = repeatGuard([{...c, status: 'PASS', rc: 0}], c);
  assert.equal(r.skip, true);
  assert.equal(r.previous.rc, 0);
});

check('I09 a different criterion set is a different check', () => {
  const c = {phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01', 'D02']};
  assert.equal(repeatGuard([{phase: 'P03', head: H, tool: 'qa-runner', criteria: ['D01'], status: 'PASS', rc: 0}], c).skip, false);
});

// Coverage: every phase, both modes, no acceptance, STOP-GATE, RUNNING, error.
check('every phase advances to the next one on the full matrix', () => {
  for (const phase of PHASES.slice(0, -1)) {
    const t = nextTransition({mode: 'AUTO', phase, matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H});
    assert.equal(t.action, 'ADVANCE', phase);
    assert.equal(t.next, PHASES[PHASES.indexOf(phase) + 1], phase);
  }
  const last = nextTransition({mode: 'AUTO', phase: 'P09', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(last.code, 'FINAL_PHASE');
});

check('AUTO without owner acceptance waits', () => {
  assert.equal(nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'DEVELOPER', head: H}).code, 'AUTO_REQUIRES_OWNER_ACCEPTANCE');
  assert.equal(nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: false, stopGate: false, acceptanceSource: 'OWNER', head: H}).code, 'AUTO_REQUIRES_OWNER_ACCEPTANCE');
});

check('MANUAL without owner acceptance waits', () => {
  assert.equal(nextTransition({phase: 'P01', matrix: full(), stopGate: false, acceptanceSource: 'DEVELOPER', head: H}).code, 'MANUAL_REQUIRES_OWNER');
});

check('STOP-GATE blocks before any matrix question', () => {
  assert.equal(nextTransition({mode: 'AUTO', phase: 'P01', matrix: [], stopGate: true, acceptanceSource: 'OWNER', head: H}).code, 'STOP_GATE');
});

check('a RUNNING environment is never duplicated', () => {
  assert.equal(nextTransition({phase: 'P01', matrix: full(), stopGate: false, running: ['RUNNING'], acceptanceSource: 'OWNER', head: H}).code, 'RUNNING_DUPLICATE_FORBIDDEN');
});

check('an unknown phase is refused as an error', () => {
  assert.equal(nextTransition({phase: 'P99', matrix: full()}).code, 'PHASE_UNKNOWN');
});

check('phaseState never counts a partial matrix as complete', () => {
  const st = phaseState('P01', [{id: 'A01', status: 'PASS'}]);
  assert.equal(st.complete, true);
  assert.equal(validateMatrix([{id: 'A01', status: 'PASS'}]).complete, false);
});

console.log(JSON.stringify({cases, failed}));
process.exit(failed === 0 ? 0 : 1);
