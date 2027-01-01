// I09: a confirmed check is not repeated for the same logical transition, even when the
// transport gives it a different event id. The live half proves the identity is the DB key.
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {repeatGuard} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const HEAD = 'c'.repeat(40);
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_s76','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const base = {phase: 'P06', head: HEAD, tool: 'qa', criteria: ['G01', 'G02'], status: 'PASS', rc: 0};
const results = [];
const check = (name, fn) => { try { fn(); results.push('PASS ' + name); } catch (e) { results.push('FAIL ' + name + ': ' + e.message); } };
check('different event ids, same logical check: second is skipped', () => {
  const history = [{...base, eventId: 'evt-1'}];
  const candidate = {...base, eventId: 'evt-2'};
  assert.equal(repeatGuard(history, candidate).skip, true);
});
check('different head is a new check', () => {
  const history = [{...base, eventId: 'evt-1'}];
  assert.equal(repeatGuard(history, {...base, head: 'b'.repeat(40), eventId: 'evt-2'}).skip, false);
});
check('different tool is a new check', () => {
  const history = [{...base, eventId: 'evt-1'}];
  assert.equal(repeatGuard(history, {...base, tool: 'other', eventId: 'evt-2'}).skip, false);
});
check('different criteria set is a new check', () => {
  const history = [{...base, eventId: 'evt-1'}];
  assert.equal(repeatGuard(history, {...base, criteria: ['G01'], eventId: 'evt-2'}).skip, false);
});
check('criterion order does not matter', () => {
  const history = [{...base, eventId: 'evt-1'}];
  assert.equal(repeatGuard(history, {...base, criteria: ['G02', 'G01'], eventId: 'evt-2'}).skip, true);
});
check('a failed result is never hidden by an earlier PASS', () => {
  const history = [{...base, eventId: 'evt-1'}, {...base, status: 'FAIL', rc: 1, eventId: 'evt-3'}];
  assert.equal(repeatGuard(history, {...base, eventId: 'evt-2'}).skip, false);
});
check('malformed history prevents a trusted skip', () => {
  assert.equal(repeatGuard([{phase: 'P06'}], {...base, eventId: 'evt-2'}).skip, false);
});
check('malformed candidate is not skipped', () => {
  assert.equal(repeatGuard([{...base, eventId: 'evt-1'}], {phase: 'P06', eventId: 'evt-2'}).skip, false);
});
const out = {repeatGuard: results.filter((r) => r.startsWith('PASS')).length + '/' + results.length, cases: results};
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1'},
  stdio: 'ignore', detached: true});
const call = (phase) => fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_transition', projectKey:'tctrust24/Test', branch:'cc7-i09', phase, head: HEAD, mode:'MANUAL', initData})}).then((r) => r.json().catch(() => ({})));
try {
  for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  psql("delete from ohcc_v7_transition_claims");
  out.first = (await call('P06'))?.decision?.code ?? null;
  out.sameIdentityAgain = (await call('P06'))?.duplicate === true;
  out.claimsAfterSame = psql("select count(*) from ohcc_v7_transition_claims");
  out.otherPhase = (await call('P07'))?.decision?.code ?? null;
  out.claimsAfterOtherPhase = psql("select count(*) from ohcc_v7_transition_claims");
  out.live = out.claimsAfterSame === '1' && out.claimsAfterOtherPhase === '2' && out.sameIdentityAgain === true;
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(300); }
out.i09 = results.every((r) => r.startsWith('PASS')) && out.live ? 'PASS' : 'FAIL';
console.log(JSON.stringify(out));
if (out.i09 !== 'PASS') process.exit(1);
