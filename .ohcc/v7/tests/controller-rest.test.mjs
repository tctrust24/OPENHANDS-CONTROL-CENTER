// I01/I09 over real PostgREST and real PostgreSQL: the decision the controller takes is what
// the database stores, and the repeat is refused there too.
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {nextTransition} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const PORT = 3999, BASE = `http://127.0.0.1:${PORT}`, H = 'a'.repeat(40);
const env = {...process.env, PGDATABASE: 'ohcc_ctrl'};
const sql = (q) => spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-tAq', '-c', q], {env, encoding: 'utf8'});
const full = (o = {}) => APPROVED_IDS.map(id => ({id, requirement: id, status: o[id] ?? 'PASS'}));

sql('drop table if exists transition_probe');
sql('create table transition_probe(id serial primary key, phase text not null, action text not null, code text, head text not null, decision jsonb not null)');
const rest = spawn('postgrest', [], {env: {...env, PGRST_DB_ANON_ROLE: 'openhands', PGRST_SERVER_PORT: String(PORT), PGRST_DB_SCHEMAS: 'public', PGRST_JWT_SECRET: 'x'.repeat(32)}, stdio: 'ignore'});
const stop = () => { try { rest.kill('SIGTERM'); } catch {} };
const post = async (row) => {
  const r = await fetch(`${BASE}/transition_probe`, {method: 'POST', headers: {'Content-Type': 'application/json', Prefer: 'return=representation'}, body: JSON.stringify(row)});
  return {status: r.status, body: await r.text()};
};
try {
  let ready = false;
  for (let i = 0; i < 40 && !ready; i++) {
    await new Promise(r => setTimeout(r, 250));
    try { const r = await fetch(`${BASE}/transition_probe?select=id`); ready = r.ok; } catch {}
  }
  assert.ok(ready, 'PostgREST answers on ' + BASE);

  const partial = nextTransition({mode: 'AUTO', phase: 'P01', matrix: [{id: 'A01', status: 'PASS'}], planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H});
  assert.equal(partial.code, 'MATRIX_INVALID');
  const p1 = await post({phase: 'P01', action: partial.action, code: partial.code, head: H, decision: partial});
  assert.equal(p1.status, 201, p1.body);

  const repeat = nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: H, lastAdvance: {phase: 'P01', head: H}});
  assert.equal(repeat.code, 'ALREADY_ADVANCED');
  const p2 = await post({phase: 'P01', action: repeat.action, code: repeat.code, head: H, decision: repeat});
  assert.equal(p2.status, 201, p2.body);

  const advance = nextTransition({mode: 'AUTO', phase: 'P01', matrix: full(), planApproved: true, stopGate: false, acceptanceSource: 'OWNER', head: 'b'.repeat(40)});
  assert.equal(advance.action, 'ADVANCE');
  const p3 = await post({phase: 'P01', action: advance.action, code: advance.code ?? null, head: advance.head, decision: advance});
  assert.equal(p3.status, 201, p3.body);

  const got = await (await fetch(`${BASE}/transition_probe?select=action,code&order=id`)).json();
  assert.deepEqual(got.map(x => x.action), ['BLOCKED', 'WAIT', 'ADVANCE']);
  assert.deepEqual(got.map(x => x.code), ['MATRIX_INVALID', 'ALREADY_ADVANCED', null]);
  console.log('PASS I01-rest the matrix refusal is stored by real PostgREST');
  console.log('PASS I09-rest the repeat wait and the single advance are stored by real PostgREST');
} finally {
  stop();
  sql('drop table if exists transition_probe');
}
process.exit(0);
