// P06 matrix from the shipped criterion list, synthetic TEST reviews with real hashes.
import {spawn, execFileSync} from 'node:child_process';
import {createHash, createHmac, randomBytes} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
const {APPROVED_IDS} = await import('../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs');
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const DB = 'http://127.0.0.1:3997';
const TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER = String(200000000 + Math.floor(Math.random() * 9999999));
const HEAD = 'e'.repeat(40);
const PLAN = 'f'.repeat(64);
const PROJECT = 'tctrust24/Test';
const BRANCH = 'cc7-synthetic-matrix';
const ids = APPROVED_IDS.filter((id) => /^[GH]/.test(id));
const sign = (f, t) => { const p = new URLSearchParams(f); const c = Array.from(p.entries()).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,v]) => k+'='+v).join('\n'); const s = createHmac('sha256','WebAppData').update(t).digest(); p.set('hash', createHmac('sha256', s).update(c).digest('hex')); return p.toString(); };
const initData = sign({auth_date: String(Math.floor(Date.now()/1000)), user: JSON.stringify({id: Number(OWNER), first_name: 'Test'})}, TOKEN);
const psql = (sql) => execFileSync('psql', ['-h','127.0.0.1','-p','55432','-U','postgres','-d','ohcc_s76','-t','-A','-c',sql], {env: {...process.env, PATH: '/workspace/.ohcc-env/bin:' + process.env.PATH}}).toString().trim();
const child = spawn(DENO, ['run','--allow-net=0.0.0.0:8000,127.0.0.1:3997','--allow-env','--allow-read','.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL:'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: process.env.S71_JWT || 'dummy', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_OWNER_ID: OWNER, OHCC_TEST_DB_ORIGIN: DB, OHCC_WRITE_DISABLED: 'false', OHCC_RC18_STOP_GATE: '1'},
  stdio: 'ignore', detached: true});
const transition = async (phase) => {
  const r = await fetch('http://127.0.0.1:8000/', {method:'POST', headers:{Origin:ORIGIN,'content-type':'application/json'}, body: JSON.stringify({action:'v7_transition', projectKey: PROJECT, branch: BRANCH, phase, head: HEAD, mode:'MANUAL', initData})});
  return {status: r.status, body: await r.json().catch(()=>({}))};
};
const review = (id) => {
  const hash = createHash('sha256').update(id + HEAD).digest('hex');
  return `insert into ohcc_v7_evidence_reviews(project_key,branch,build_sha,plan_hash,criterion_id,evidence_path,evidence_hash,status,owner_id,independently_attested) values('${PROJECT}','${BRANCH}','${HEAD}','${PLAN}','${id}','qa/${id}.png','${hash}','PASS','${OWNER}',true)`;
};
const out = {syntheticFixtures: true, phase: 'P06', criteriaCount: ids.length, criteriaIds: ids};
try {
  for (let i=0;i<40;i++){ try { await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  psql("delete from ohcc_v7_transition_claims; delete from ohcc_v7_evidence_reviews; delete from ohcc_v7_approved_plans; delete from ohcc_tasks; delete from ohcc_catalog");
  psql(`insert into ohcc_v7_approved_plans(project_key,branch,plan_hash,owner_id) values('${PROJECT}','${BRANCH}','${PLAN}','${OWNER}')`);
  psql(`insert into ohcc_tasks(task_id,project_key,branch,selected_branch,status,sandbox_status,head) values('synthetic-task-2','${PROJECT}','${BRANCH}','${BRANCH}','FINISHED','FINISHED','${HEAD}')`);
  for (const id of ids.slice(0, -1)) psql(review(id));
  out.incomplete = (await transition('P06')).body?.decision;
  psql("delete from ohcc_v7_transition_claims");
  psql(review(ids[ids.length - 1]));
  out.complete = (await transition('P06')).body?.decision;
  out.claims = psql("select count(*) from ohcc_v7_transition_claims");
  out.noDispatch = !/DISPATCH|LAUNCH|PROCEED/.test(JSON.stringify([out.incomplete, out.complete]));
  out.rc18DominatesMatrix = out.incomplete?.code === 'STOP_GATE' && out.complete?.code === 'STOP_GATE';
  out.rc18Matrix = out.rc18DominatesMatrix && out.noDispatch ? 'PASS' : 'FAIL';
  out.note = 'RC18=1 refuses before the matrix check, so an incomplete matrix and a complete one both stop at STOP_GATE';
} finally { try { process.kill(-child.pid,'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.rc18Matrix === 'FAIL') process.exit(1);
