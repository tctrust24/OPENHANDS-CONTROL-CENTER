// Pure function checks: no handler, no network, no production config touched.
import assert from 'node:assert/strict';
import {nextTransition, phaseState} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';
const results = [];
const check = (name, fn) => { try { fn(); results.push('PASS ' + name); } catch (e) { results.push('FAIL ' + name + ': ' + e.message); } };
const g = APPROVED_IDS.filter((id) => /^[GH]/.test(id));
const rows = (status, ids = g) => ids.map((id) => ({id, status}));
check('approved list has 109 criteria', () => assert.equal(APPROVED_IDS.length, 109));
check('P06 has 18 criteria', () => assert.equal(g.length, 18));
check('stop gate refuses a complete matrix', () => {
  const d = nextTransition({phase: 'P06', matrix: rows('PASS'), stopGate: true, acceptanceSource: 'OWNER', mode: 'AUTO', planApproved: true, head: 'a'.repeat(40)});
  assert.equal(d.code, 'STOP_GATE');
  assert.equal(d.state.complete, true);
});
check('failed review blocks with CRITERIA_FAILED', () => {
  const d = nextTransition({phase: 'P06', matrix: rows('PASS').map((r, i) => i === 0 ? {...r, status: 'FAIL'} : r), stopGate: false});
  assert.equal(d.code, 'CRITERIA_FAILED');
  assert.deepEqual(d.reopen, [g[0]]);
});
check('open review waits with CRITERIA_OPEN', () => {
  const d = nextTransition({phase: 'P06', matrix: rows('PASS').map((r, i) => i === 0 ? {...r, status: 'OPEN'} : r), stopGate: false});
  assert.equal(d.code, 'CRITERIA_OPEN');
  assert.deepEqual(d.state.open, [g[0]]);
});
check('failed wins over open', () => {
  const m = rows('PASS').map((r, i) => i === 0 ? {...r, status: 'FAIL'} : i === 1 ? {...r, status: 'OPEN'} : r);
  const d = nextTransition({phase: 'P06', matrix: m, stopGate: false});
  assert.equal(d.code, 'CRITERIA_FAILED');
  assert.equal(d.state.complete, false);
});
check('unknown criterion is refused as MATRIX_INVALID', () => {
  const d = nextTransition({phase: 'P06', matrix: [...rows('PASS'), {id: 'Z99', status: 'PASS'}], stopGate: false, acceptanceSource: 'OWNER', planApproved: true});
  assert.ok(['MATRIX_INVALID', 'CRITERIA_OPEN'].includes(d.code));
  assert.notEqual(d.action, 'ADVANCE');
});
check('contradictory duplicate cannot advance', () => {
  const m = [...rows('PASS'), {id: g[0], status: 'FAIL'}];
  const d = nextTransition({phase: 'P06', matrix: m, stopGate: false, acceptanceSource: 'OWNER', mode: 'AUTO', planApproved: true, head: 'a'.repeat(40)});
  assert.notEqual(d.action, 'ADVANCE');
});
check('empty phase never counts as complete', () => {
  const s = phaseState('P06', [{id: 'A01', status: 'PASS'}]);
  assert.equal(s.total, 0);
  assert.equal(s.complete, false);
});
check('AUTO without owner acceptance waits', () => {
  const d = nextTransition({phase: 'P06', matrix: rows('PASS'), stopGate: false, acceptanceSource: 'DEVELOPER', mode: 'AUTO', planApproved: true, head: 'a'.repeat(40)});
  assert.equal(d.code, 'AUTO_REQUIRES_OWNER_ACCEPTANCE');
});
check('unknown phase is refused', () => {
  assert.equal(nextTransition({phase: 'P10', matrix: []}).code, 'PHASE_UNKNOWN');
});
check('non-array matrix is refused', () => {
  assert.equal(nextTransition({phase: 'P06', matrix: 'x'}).code, 'MATRIX_INVALID');
});
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('FAIL'));
console.log(JSON.stringify({criteria: 'nextTransition-pure', passed: results.length - failed.length, total: results.length, status: failed.length ? 'FAIL' : 'PASS'}));
if (failed.length) process.exit(1);

// S81: owner/manual branches and the approved-matrix validator.
import {validateMatrix} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
const full = APPROVED_IDS.map((id) => ({id, status: 'PASS'}));
const tail = [];
const check2 = (name, fn) => { try { fn(); tail.push('PASS ' + name); } catch (e) { tail.push('FAIL ' + name + ': ' + e.message); } };
check2('MANUAL without owner acceptance waits', () => {
  const d = nextTransition({phase: 'P06', matrix: full, stopGate: false, acceptanceSource: 'DEVELOPER', mode: 'MANUAL', planApproved: true, head: 'a'.repeat(40)});
  assert.equal(d.code, 'MANUAL_REQUIRES_OWNER');
  assert.equal(d.action, 'WAIT');
});
check2('ALREADY_ADVANCED stops a repeated transition', () => {
  const head = 'a'.repeat(40);
  const d = nextTransition({phase: 'P06', matrix: full, stopGate: false, acceptanceSource: 'OWNER', mode: 'MANUAL', planApproved: true, head, lastAdvance: {phase: 'P06', head}});
  assert.equal(d.code, 'ALREADY_ADVANCED');
  assert.equal(d.action, 'WAIT');
});
check2('complete owner matrix yields the advance decision in a pure call', () => {
  const head = 'a'.repeat(40);
  const d = nextTransition({phase: 'P06', matrix: full, stopGate: false, acceptanceSource: 'OWNER', mode: 'MANUAL', planApproved: true, head});
  assert.equal(d.action, 'ADVANCE');
  assert.equal(d.next, 'P07');
});
check2('validateMatrix accepts the full approved list', () => {
  const r = validateMatrix(full);
  assert.equal(r.valid, true);
  assert.equal(r.complete, true);
  assert.equal(r.missing.length, 0);
});
check2('validateMatrix rejects duplicates', () => {
  const r = validateMatrix([...full, {id: 'G01', status: 'PASS'}]);
  assert.equal(r.valid, false);
  assert.deepEqual(r.duplicates, ['G01']);
});
check2('validateMatrix rejects an unknown id', () => {
  const r = validateMatrix([...full, {id: 'Z99', status: 'PASS'}]);
  assert.equal(r.valid, false);
  assert.deepEqual(r.unknown, ['Z99']);
});
check2('validateMatrix rejects a substituted list', () => {
  const r = validateMatrix(full.map((x, i) => i === 0 ? {...x, id: 'G01x'} : x));
  assert.equal(r.valid, false);
  assert.ok(r.missing.length >= 1 && r.unknown.length >= 1);
});
check2('validateMatrix reports the 109 denominator when partial', () => {
  const r = validateMatrix(full.slice(0, 100));
  assert.equal(r.valid, false);
  assert.ok(r.problems.some((p) => p.includes('109')));
  assert.equal(r.missing.length, 9);
});
check2('validateMatrix rejects a non-array', () => {
  assert.equal(validateMatrix('x').valid, false);
});
console.log(tail.join('\n'));
const bad = tail.filter((r) => r.startsWith('FAIL'));
console.log(JSON.stringify({criteria: 'owner-branch-and-matrix', passed: tail.length - bad.length, total: tail.length, status: bad.length ? 'FAIL' : 'PASS'}));
if (bad.length) process.exit(1);
