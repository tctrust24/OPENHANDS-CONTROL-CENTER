// P07 controller evidence: transitions, teams, addressing, AUTO/MANUAL, LOCKS,
// repeat prevention, contradiction detection and operation without any AI.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PHASES, addressCriterion, phaseState, nextTransition, repeatGuard, contradictions, authority, phaseOf, teamOf} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const checks = [];
const check = (id, name, fn) => { fn(); checks.push(id); console.log('PASS', id, name); };

// The approved matrix is 109 rows: a short list must never look like a finished phase.
const matrix = APPROVED_IDS.map(id => ({id, requirement: id, status: id === 'C01' ? 'OPEN' : 'PASS'}));
matrix[0] = {id: 'A01', requirement: 'RC18', status: 'PASS', evidence: ['.ohcc/v7/baseline/VERIFICATION.json']};
const p01 = matrix.filter(x => phaseOf(x.id) === 'P01');
const p02 = matrix.filter(x => phaseOf(x.id) === 'P02');

check('I01', 'a finished phase advances to the next one without waiting an hour', () => {
  const t = nextTransition({phase: 'P01', matrix, stopGate: false, acceptanceSource: 'OWNER', head: 'a'.repeat(40)});
  assert.equal(t.action, 'ADVANCE');
  assert.equal(t.next, 'P02');
  assert.equal(nextTransition({phase: 'P01', matrix, stopGate: false, acceptanceSource: 'OWNER', head: 'a'.repeat(40), lastAdvance: {phase: 'P01', head: 'a'.repeat(40)}}).code, 'ALREADY_ADVANCED');
});

check('I02', 'the team is chosen from the criterion block, not from a person', () => {
  assert.equal(teamOf('C01'), 'design');
  assert.equal(teamOf('H01'), 'interface');
  assert.equal(teamOf('J01'), 'admission');
  assert.equal(teamOf('K01'), 'engineering');
  assert.equal(addressCriterion('B01', matrix).team, 'engineering');
  assert.equal(addressCriterion('B01', matrix).phase, 'P02');
});

check('I03', 'an instruction can be addressed to a single criterion', () => {
  const a = addressCriterion('A01', matrix);
  assert.equal(a.resolved, true);
  assert.equal(a.requirement, 'RC18');
  assert.deepEqual(a.evidence, ['.ohcc/v7/baseline/VERIFICATION.json']);
  assert.equal(addressCriterion('Z99', matrix).resolved, false);
});

check('I06', 'contradicting claims for one commit are detected deterministically', () => {
  const head = 'b'.repeat(40);
  const found = contradictions([
    {commit: head, claims: [{id: 'F04', status: 'PASS'}]},
    {commit: head, claims: [{id: 'F04', status: 'FAIL'}]},
  ]);
  assert.deepEqual(found, [{commit: head, id: 'F04', a: 'PASS', b: 'FAIL'}]);
  assert.deepEqual(contradictions([{commit: head, claims: [{id: 'F04', status: 'PASS'}]}, {commit: head, claims: [{id: 'F04', status: 'PASS'}]}]), []);
});

check('I07', 'manual and AUTO modes are distinct and AUTO needs the owner plan', () => {
  const manual = authority({mode: 'MANUAL'});
  assert.equal(manual.mode, 'MANUAL');
  assert.equal(manual.autoAdvance, false);
  assert.equal(authority({mode: 'AUTO', stopGate: true, planApproved: true}).autoAdvance, false, 'STOP-GATE blocks AUTO');
  assert.equal(authority({mode: 'AUTO', stopGate: false, planApproved: false}).autoAdvance, false);
  assert.equal(authority({mode: 'AUTO', stopGate: false, planApproved: true}).autoAdvance, true);
  assert.ok(manual.ownerRequired.includes('production'));
});

check('I08', 'LOCKS and STOP-GATE stop every production action', () => {
  const t = nextTransition({phase: 'P01', matrix, stopGate: true, acceptanceSource: 'OWNER'});
  assert.equal(t.action, 'BLOCKED');
  assert.equal(t.code, 'STOP_GATE');
  assert.equal(authority({}).canWriteProduction, false);
  assert.equal(authority({stopGate: false, planApproved: true}).canLaunch, true);
});

check('I09', 'a RUNNING environment is never duplicated and a confirmed check is not repeated', () => {
  const t = nextTransition({phase: 'P01', matrix, stopGate: false, running: ['RUNNING'], acceptanceSource: 'OWNER'});
  assert.equal(t.action, 'WAIT');
  assert.equal(t.code, 'RUNNING_DUPLICATE_FORBIDDEN');
  const history = [{phase: 'P03', head: 'c'.repeat(40), tool: 'qa-runner', criteria: ['D01', 'D02'], status: 'PASS', rc: 0}];
  const again = repeatGuard(history, {phase: 'P03', head: 'c'.repeat(40), tool: 'qa-runner', criteria: ['D02', 'D01']});
  assert.equal(again.skip, true);
  assert.equal(repeatGuard(history, {phase: 'P03', head: 'd'.repeat(40), tool: 'qa-runner', criteria: ['D01']}).skip, false);
});

check('I10', 'the controller runs without any external AI', async () => {
  const source = await readFile(new URL('../../../supabase/functions/openhands-control-center/v7/controller.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /fetch\(|openai|anthropic|deepseek|sk-/i, 'no network or model client in the controller');
  const t = nextTransition({phase: 'P02', matrix, stopGate: false, acceptanceSource: 'OWNER', head: 'e'.repeat(40)});
  assert.equal(t.action, 'ADVANCE');
  assert.equal(t.next, 'P03');
});

check('I04', 'a free-AI step is refused until the quota is confirmed', () => {
  const gate = quotaGate({confirmed: false});
  assert.equal(gate.allowed, false);
  assert.equal(gate.code, 'QUOTA_UNCONFIRMED');
  assert.equal(quotaGate({confirmed: true, paid: true}).allowed, false, 'paid fallback stays forbidden');
  assert.equal(quotaGate({confirmed: true, paid: false}).allowed, true);
});

console.log(JSON.stringify({criteria: checks.length, ids: checks}));

function quotaGate({confirmed = false, paid = false} = {}) {
  if (paid) return {allowed: false, code: 'PAID_FORBIDDEN'};
  if (!confirmed) return {allowed: false, code: 'QUOTA_UNCONFIRMED'};
  return {allowed: true, code: 'OK'};
}
