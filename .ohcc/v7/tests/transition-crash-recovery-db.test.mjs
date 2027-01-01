// I08: a claim is written atomically with its decision, so killing the process at the commit
// boundary loses only the HTTP answer, never the record. A restart must replay it.
import {spawn, execFileSync} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const HEAD = 'd'.repeat(40);
const BRANCH = 'cc7-crash';
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_s76','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const start = () => spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1', OHCC_TEST_HANG_AFTER_CLAIM: process.env.OHCC_TEST_HANG_AFTER_CLAIM || '0'},
  stdio: 'ignore', detached: true});
const ready = async () => { for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); return true; } catch { await sleep(400); } } return false; };
const body = () => JSON.stringify({action:'v7_transition', projectKey:'tctrust24/Test', branch: BRANCH, phase:'P06', head: HEAD, mode:'MANUAL', initData});
const call = () => fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: body()}).then((r) => r.json().catch(() => ({parse: 'failed'})));
const out = {crashRecovery: 'FAIL'};
let child = start();
try {
  if (!await ready()) throw new Error('launcher did not start');
  psql("delete from ohcc_v7_transition_claims");
  const inflight = call().then((v) => ({answered: true, value: v}), () => ({answered: false}));
  let seen = '0';
  for (let i = 0; i < 120 && seen !== '1'; i++) { await sleep(50); seen = psql("select count(*) from ohcc_v7_transition_claims"); }
  out.claimWrittenBeforeKill = seen;
  let killed = false;
  try { process.kill(-child.pid, 'SIGKILL'); killed = true; } catch { killed = false; }
  const lost = await inflight;
  out.killSignalSent = killed;
  out.httpAnswerLost = lost.answered === false;
  out.decisionStoredAtomically = psql("select count(*) from ohcc_v7_transition_claims where decision is not null and decision->>'code' is not null");
  out.headStored = psql("select distinct head from ohcc_v7_transition_claims");
  await sleep(400);
  child = start();
  if (!await ready()) throw new Error('launcher did not restart');
  const replay = await call();
  out.replayBody = {claimed: replay?.claimed, duplicate: replay?.duplicate, storedCode: replay?.stored?.code ?? null};
  out.replayIsExactDuplicate = replay?.duplicate === true && replay?.claimed === false && replay?.stored?.code === 'PLAN_MISSING';
  out.claimsAfterRestart = psql("select count(*) from ohcc_v7_transition_claims");
  const burst = await Promise.all(Array.from({length: 10}, call));
  out.burstShapes = burst.map((r) => r?.decision?.code ? 'decision:' + r.decision.code : r?.duplicate === true && r?.stored ? 'duplicate:' + (r.stored.code ?? 'stored') : r?.claim?.code ? 'claim:' + r.claim.code : 'UNKNOWN:' + Object.keys(r || {}).join('|'));
  out.burstDistinct = [...new Set(out.burstShapes)];
  out.claimsAfterBurst = psql("select count(*) from ohcc_v7_transition_claims");
  out.noSilentSuccess = burst.every((r) => r?.duplicate === true && r?.claimed === false && r?.stored?.code === 'PLAN_MISSING');
  out.crashRecovery = out.killSignalSent === true && out.httpAnswerLost === true && out.replayIsExactDuplicate === true && out.claimWrittenBeforeKill === '1' && out.decisionStoredAtomically === '1' && out.headStored === HEAD
    && out.claimsAfterRestart === '1' && out.claimsAfterBurst === '1' && out.noSilentSuccess ? 'PASS' : 'FAIL';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(300); }
console.log(JSON.stringify(out));
if (out.crashRecovery !== 'PASS') process.exit(1);
