// I01/I08/I09: concurrent identical transitions must produce exactly one claim, and the
// stored head must be the exact SHA the caller proved, never a normalised variant.
import {spawn, execFileSync} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const HEAD = 'f'.repeat(40);
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_s76','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1'},
  stdio: 'ignore', detached: true});
const call = () => fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_transition', projectKey:'tctrust24/Test', branch:'cc7-concurrent', phase:'P06', head: HEAD, mode:'MANUAL', initData})}).then((r) => r.json().catch(() => ({})));
const out = {concurrentClaims: 'FAIL'};
try {
  for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  psql("delete from ohcc_v7_transition_claims");
  const results = await Promise.all(Array.from({length: 10}, call));
  out.responses = results.length;
  out.distinctCodes = [...new Set(results.map((r) => r?.decision?.code ?? r?.code ?? 'none'))];
  out.claims = psql("select count(*) from ohcc_v7_transition_claims");
  out.revisions = psql("select string_agg(revision::text, ',' order by revision) from ohcc_v7_transition_claims");
  out.storedHead = psql("select distinct head from ohcc_v7_transition_claims");
  out.exactHead = out.storedHead === HEAD;
  out.concurrency = out.claims === '1' && out.exactHead;
  await Promise.all(Array.from({length: 5}, call));
  out.claimsAfterSecondBurst = psql("select count(*) from ohcc_v7_transition_claims");
  out.idempotent = out.claimsAfterSecondBurst === '1';
  out.concurrentClaims = out.concurrency && out.idempotent ? 'PASS' : 'FAIL';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.concurrentClaims !== 'PASS') process.exit(1);
