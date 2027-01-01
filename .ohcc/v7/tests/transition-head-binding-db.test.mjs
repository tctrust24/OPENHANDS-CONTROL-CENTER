// Server-side head binding: the transition action accepts only a full 40-hex head.
import {spawn} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1'},
  stdio: 'ignore', detached: true});
const call = async (head) => {
  const r = await fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_transition', projectKey:'tctrust24/Test', branch:'cc7-head', phase:'P06', head, mode:'MANUAL', initData})});
  return {status: r.status, body: await r.json().catch(()=>({}))};
};
const out = {headBinding: 'FAIL'};
try {
  for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  out.shortHead = (await call('a'.repeat(39))).status;
  out.longHead = (await call('a'.repeat(41))).status;
  out.upperHead = (await call('A'.repeat(40))).status;
  out.nonHexHead = (await call('z'.repeat(40))).status;
  out.injectionHead = (await call("a' or '1'='1")).status;
  const good = await call('a'.repeat(40));
  out.validHead = {status: good.status, code: good.body?.decision?.code};
  out.headBinding = out.shortHead === 400 && out.longHead === 400 && out.upperHead === 400 && out.nonHexHead === 400 && out.injectionHead === 400 && out.validHead.status === 200 ? 'PASS' : 'FAIL';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.headBinding !== 'PASS') process.exit(1);
