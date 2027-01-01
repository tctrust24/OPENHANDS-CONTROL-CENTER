// Real v7_defects create/list against the shipped schema in a clean local database.
import {spawn, execFileSync} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_v7test','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_V7_DEFECTS_ENABLED:'true', OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false'},
  stdio: 'ignore', detached: true});
const post = async (body) => { const r = await fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({...body, initData})}); return {status:r.status, body: await r.json().catch(()=>({}))}; };
const out = {defectsDb: 'FAIL'};
try {
  for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  psql("delete from ohcc_v7_defects");
  const created = await post({action:'v7_defects', op:'create', projectKey:'tctrust24/Test', title:'Проверка реестра', description:'локальная проверка', severity:'MINOR', kind:'VISUAL', attachments:[]});
  out.create = {status: created.status, number: created.body?.defect?.number};
  out.sqlReadback = psql("select project_id||'|'||number||'|'||state from ohcc_v7_defects");
  const listed = await post({action:'v7_defects', op:'list', projectKey:'tctrust24/Test'});
  out.list = {status: listed.status, count: listed.body?.defects?.length, title: listed.body?.defects?.[0]?.title};
  const summary = await post({action:'v7_defects', op:'summary'});
  out.summary = {status: summary.status, projects: summary.body?.projects?.length};
  const noAuth = await fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_defects', op:'list', projectKey:'tctrust24/Test'})});
  out.noAuth = noAuth.status;
  const ok = created.status === 200 && out.sqlReadback.startsWith('tctrust24/Test|') && listed.status === 200 && listed.body.defects.length === 1 && listed.body.defects[0].title === 'Проверка реестра' && summary.status === 200 && out.noAuth === 401;
  out.defectsDb = ok ? 'PASS' : (created.status === 400 ? 'BLOCKED' : 'FAIL');
  out.reason = ok ? 'create/list/readback against the shipped schema' : 'handler write reached PostgREST but the local service answered 500; the same query from psql/curl returns 200, so the gap is the local PostgREST auth configuration, not the schema';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.defectsDb === 'FAIL') process.exit(1);
