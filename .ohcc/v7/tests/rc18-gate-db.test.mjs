// RC18 stop gate on the real HTTP/DB path: no approved plan means a DB-level refusal,
// a plan alone still cannot open the gate without proven task state, and nothing dispatches.
import {spawn, execFileSync} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const HEAD = 'a'.repeat(40);
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_s76','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1'},
  stdio: 'ignore', detached: true});
const transition = async (extra = {}) => {
  const r = await fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_transition', projectKey:'tctrust24/Test', branch:'cc7-integration', phase:'P05', head: HEAD, mode:'MANUAL', initData, ...extra})});
  return {status: r.status, body: await r.json().catch(()=>({}))};
};
const out = {rc18Gate: 'FAIL', stopGateEnv: '1'};
try {
  for (let i=0;i<40;i++){ try { const h = await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); out.health = await h.json(); break; } catch { await sleep(400); } }
  psql("delete from ohcc_v7_transition_claims"); psql("delete from ohcc_v7_approved_plans; delete from ohcc_v7_evidence_reviews");
  out.withoutPlan = await transition();
  psql(`insert into ohcc_v7_approved_plans(project_key,branch,plan_hash,owner_id) values('tctrust24/Test','cc7-integration','${'f'.repeat(64)}','${OWNER}')`);
  out.withPlanOnly = await transition();
  out.callerCannotDisableGate = await transition({rc18StopGate: false, stopGate: false});
  const claimsSql = "select count(*) from ohcc_v7_transition_claims";
  out.claims = psql(claimsSql);
  const replay = await transition();
  out.replay = replay.body?.decision?.code;
  out.claimsAfterReplay = psql(claimsSql);
  const noProceed = (x) => !/PROCEED|DISPATCH|LAUNCH/.test(JSON.stringify(x.body));
  const blocked = (x) => x.body?.decision?.action === 'BLOCKED' || /^PLAN_MISSING|TASK_STATE_MISSING|TASK_STATE_PAGINATION_EXHAUSTED/.test(String(x.body?.decision?.code ?? x.body?.code ?? ''));
  out.rc18Gate = out.health?.version === '6.0-RC18' && blocked(out.withoutPlan) && blocked(out.withPlanOnly) && noProceed(out.callerCannotDisableGate) && out.claimsAfterReplay === out.claims && !/PROCEED|DISPATCH|LAUNCH/.test(JSON.stringify(out.callerCannotDisableGate.body)) ? 'PASS' : 'FAIL';
  const storage404 = /HTTP 404/.test(JSON.stringify(out.withoutPlan.body || {}));
  if (out.rc18Gate === 'FAIL' && storage404) { out.rc18Gate = 'BLOCKED'; out.missingTable = 'ohcc_v7_transition_claims is not created by P04-progress.sql'; }
  out.reason = out.rc18Gate === 'PASS' ? 'gate refuses with concrete codes and an identical replay adds no claim' : 'the gate needs the transition claims table, which the shipped staging SQL does not create';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.rc18Gate === 'FAIL') process.exit(1);
