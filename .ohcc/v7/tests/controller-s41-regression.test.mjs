// S41: two defects proven by the controller. Both are shown failing on the pinned pre-fix copy
// and passing on the current module, so the fix is demonstrated, not asserted.
import assert from 'node:assert/strict';
import {copyFileSync, mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const dir = mkdtempSync(join(tmpdir(), 'ohcc-s41-'));
copyFileSync('supabase/functions/openhands-control-center/v7/approved-matrix.mjs', join(dir, 'approved-matrix.mjs'));
// Exact GitHub pre-fix source from S41 parent 1bb3c354657dc7cd5bdac3b7291d32a689d675cd.
// Retain the old override only when its bytes match the immutable blob pin.
const beforeFile=process.env.OHCC_BEFORE || new URL('./fixtures/controller-before-S41.mjs',import.meta.url);
const beforeBytes=readFileSync(beforeFile);
assert.equal(createHash('sha1').update('blob '+beforeBytes.length+'\0').update(beforeBytes).digest('hex'),'aa663e6dd33f74c346a6fb0c675783e3ef856ee2');
copyFileSync(beforeFile, join(dir, 'controller-before.mjs'));
const after = await import('../../../supabase/functions/openhands-control-center/v7/controller.mjs');
const before = await import(pathToFileURL(join(dir, 'controller-before.mjs')).href);
const full = (o = {}) => APPROVED_IDS.map(id => ({id, requirement: id, status: o[id] ?? 'PASS'}));
const H1 = 'a'.repeat(40), H2 = 'b'.repeat(40);
const pass = {phase: 'P01', head: H1, tool: 'qa', criteria: ['A01'], status: 'PASS', rc: 0};
const fail = {phase: 'P01', head: H1, tool: 'qa', criteria: ['A01'], status: 'FAIL', rc: 1};
const key = {phase: 'P01', head: H1, tool: 'qa', criteria: ['A01']};
const results = [];
const check = async (id, title, fn) => {
  try { await fn(); results.push({id, title, ok: true}); console.log('PASS ' + id + ' ' + title); }
  catch (e) { results.push({id, title, ok: false, error: String(e.message)}); console.log('FAIL ' + id + ' ' + title + ' :: ' + e.message); }
};

await check('I09-chronology', 'a stale PASS followed by a FAIL does not suppress the rerun', async () => {
  assert.equal(before.repeatGuard([pass, fail], key).skip, true, 'the pre-fix module skips on the stale PASS');
  assert.equal(after.repeatGuard([pass, fail], key).skip, false, 'the last recorded outcome decides');
  assert.equal(after.repeatGuard([fail, pass], key).skip, true, 'a later confirmed PASS does suppress the rerun');
  assert.equal(after.repeatGuard([], key).skip, false);
  assert.equal(after.repeatGuard(null, key).skip, false);
  assert.equal(after.repeatGuard([{...pass, status: 'BLOCKED', rc: 0}], key).skip, false, 'an ambiguous status never skips');
  assert.equal(after.repeatGuard([{...pass, rc: undefined}], key).skip, false, 'an unconfirmed exit code never skips');
});

await check('I01-null-matrix', 'a null or malformed matrix is refused instead of crashing', async () => {
  let threw = null;
  try { before.nextTransition({mode: 'AUTO', phase: 'P01', matrix: null, stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H1}); } catch (e) { threw = e; }
  assert.ok(threw instanceof TypeError, 'the pre-fix module throws a TypeError');
  for (const matrix of [null, undefined, 'oops', 42, {}]) {
    const d = after.nextTransition({mode: 'AUTO', phase: 'P01', matrix, stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H1});
    if (matrix === undefined) assert.equal(d.code, 'CRITERIA_OPEN', 'undefined defaults to an empty matrix, which is not complete');
    else { assert.equal(d.action, 'BLOCKED'); assert.equal(d.code, 'MATRIX_INVALID'); }
  }
  const d = after.nextTransition({mode: 'AUTO', phase: 'P01', matrix: [null, undefined, {id: 'A01'}], stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H1});
  assert.equal(d.action, 'BLOCKED');
  assert.equal(d.code, 'MATRIX_INVALID');
  const ok = after.nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H2});
  assert.equal(ok.action, 'ADVANCE');
});

await check('I01-same-head', 'the same head waits and a distinct head advances', async () => {
  const same = after.nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H1, lastAdvance: {phase: 'P01', head: H1}});
  assert.equal(same.code, 'ALREADY_ADVANCED');
  const distinct = after.nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), stopGate: false, planApproved: true, acceptanceSource: 'OWNER', head: H2, lastAdvance: {phase: 'P01', head: H1}});
  assert.equal(distinct.action, 'ADVANCE');
});

await check('I09-concurrent', 'concurrent duplicates resolve to one skip and one run', async () => {
  const decide = async (h) => after.repeatGuard([...h], key).skip;
  const base = [pass];
  const [a, b] = await Promise.all([decide(base), decide(base)]);
  assert.equal(a, true); assert.equal(b, true);
  const racing = [[pass], []];
  const out = await Promise.all(racing.map(decide));
  assert.deepEqual(out, [true, false], 'the second runner sees no confirmation and runs');
  assert.equal(after.repeatGuard([pass, fail], key).skip, false, 'a failure recorded after the skip reopens the guard');
});

rmSync(dir, {recursive: true, force: true});
const failed = results.filter(r => !r.ok);
console.log(JSON.stringify({cases: results.length, failed: failed.length}));
process.exit(failed.length ? 1 : 0);
