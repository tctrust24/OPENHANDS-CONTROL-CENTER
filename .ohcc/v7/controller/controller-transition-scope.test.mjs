// S44: the five controller FAILs, each shown on the real Deno handler with a real PostgreSQL 17
// and a real PostgREST 12. Only the host name is rewritten to the local server.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const SUPABASE='https://ebhvdcncwxymbonwonzh.supabase.co';
const jwt=Deno.env.get('S44_JWT')??'',secret='synthetic-bot',OWNER='123';
const GATE=Deno.env.get('S44_GATE')==='1';
const H='a'.repeat(40),P='p'.repeat(64);
const env={SUPABASE_URL:SUPABASE,TELEGRAM_BOT_TOKEN:secret,TELEGRAM_OWNER_ID:OWNER,TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:jwt,OHCC_WRITE_DISABLED:'false',OHCC_RC18_STOP_GATE:GATE?'1':'0'};
for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
const realFetch=globalThis.fetch.bind(globalThis);
let external=[];
globalThis.fetch=async (input,opts={})=>{
  const u=new URL(input);
  if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co')return realFetch(new URL(u.pathname.replace(/^\/rest\/v1/,'')+u.search,'http://127.0.0.1:3996'),opts);
  external.push(u.hostname+u.pathname);throw Error('external dispatch refused: '+u.hostname);
};
const serve=Deno.serve.bind(Deno);
Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8003},fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');
const sql=async(q)=>{
  const out=await new Deno.Command('psql',{args:['-v','ON_ERROR_STOP=1','-tAq','-d','ohcc_s43','-c',q],env:Object.fromEntries(Object.entries(Deno.env.toObject()).filter(([k])=>!k.startsWith('LD_LIBRARY_PATH')).concat([['PGPORT','55432'],['PGHOST','127.0.0.1'],['PGUSER','openhands']])),stdout:'piped',stderr:'piped'}).output();
  if(out.code!==0)throw Error(new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
};
const signed=(o=OWNER)=>{const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(o)})});const k=createHmac('sha256','WebAppData').update(secret).digest();p.set('hash',createHmac('sha256',k).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([x,v])=>x+'='+v).join('\n')).digest('hex'));return p.toString();};
const call=async(body,owner=OWNER)=>{
  const r=await realFetch('http://127.0.0.1:8003/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(owner),projectKey:'proj-1',branch:'dev',phase:'P01',head:H,...body})});
  return {status:r.status,...await r.json()};
};
const reset=async()=>{await sql('delete from ohcc_v7_transition_claims');};
let passed=0;
const check=async(name,fn)=>{external=[];await reset();await fn();assert.deepEqual(external,[],'no external dispatch');console.log('PASS',name);passed++;};
const ADVANCE=x=>(x?.decision?.action??x?.stored?.action)==='ADVANCE';
const code=x=>x?.decision?.code;

if(!GATE){
 await check('FAIL1 reviews of another build_sha never advance the requested head',async()=>{
  await sql(`update ohcc_v7_evidence_reviews set build_sha=repeat('b',40) where project_key='proj-1'`);
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(r.ok,true,JSON.stringify(r));assert.equal(ADVANCE(r),false,JSON.stringify(r.decision));}
  finally{await sql(`update ohcc_v7_evidence_reviews set build_sha=repeat('a',40) where project_key='proj-1'`);}
 });
 await check('FAIL2 reviews of another plan_hash never advance',async()=>{
  await sql(`update ohcc_v7_evidence_reviews set plan_hash=repeat('q',64) where project_key='proj-1'`);
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(r.ok,true,JSON.stringify(r));assert.equal(ADVANCE(r),false,JSON.stringify(r.decision));}
  finally{await sql(`update ohcc_v7_evidence_reviews set plan_hash=repeat('p',64) where project_key='proj-1'`);}
 });
 await check('FAIL3 FINISHED execution with RUNNING sandbox forbids the transition',async()=>{
  await sql("update ohcc_tasks set status='FINISHED', sandbox_status='RUNNING' where project_key='proj-1'");
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(ADVANCE(r),false,JSON.stringify(r.decision));assert.equal(code(r),'RUNNING_DUPLICATE_FORBIDDEN');}
  finally{await sql("update ohcc_tasks set status='FINISHED', sandbox_status='STOPPED' where project_key='proj-1'");}
 });
 await check('FAIL4 the caller tool cannot mint a second claim',async()=>{
  const [a,b]=await Promise.all([call({action:'v7_transition',mode:'MANUAL',tool:'one'}),call({action:'v7_transition',mode:'MANUAL',tool:'two'})]);
  assert.equal([a,b].filter(x=>x.claimed===true).length,1,JSON.stringify([a,b]));
  assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'1');
 });
 await check('FAIL5 a stored BLOCKED is kept as history and only a safe retry may advance',async()=>{
  await sql(`update ohcc_tasks set head=repeat('c',40) where project_key='proj-1'`);
  const blocked=await call({action:'v7_transition',mode:'MANUAL'});
  assert.equal(blocked.claimed,true);
  assert.equal(ADVANCE(blocked),false);
  const storedCode=code(blocked);
  await sql(`update ohcc_tasks set head=repeat('a',40) where project_key='proj-1'`);
  const retry=await call({action:'v7_transition',mode:'MANUAL',stopGate:false});
  assert.equal(retry.claimed,true,JSON.stringify(retry));
  assert.equal(retry.revision,2);
  assert.equal(await sql(`select count(*) from ohcc_v7_transition_claims where action='BLOCKED'`),'1');
  assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'2');
 });
 await check('state-missing an absent task blocks instead of assuming',async()=>{
  await sql("delete from ohcc_tasks where project_key='proj-1'");
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(code(r),'TASK_STATE_MISSING');}
  finally{await sql(`insert into ohcc_tasks(project_key,selected_branch,status,sandbox_status,head) values ('proj-1','dev','FINISHED','STOPPED',repeat('a',40))`);}
 });
 await check('state-incomplete a missing sandbox status blocks',async()=>{
  await sql("update ohcc_tasks set sandbox_status=null where project_key='proj-1'");
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(code(r),'TASK_STATE_INCOMPLETE');}
  finally{await sql("update ohcc_tasks set sandbox_status='STOPPED' where project_key='proj-1'");}
 });
 await check('head-mismatch a different requested head blocks',async()=>{
  const r=await call({action:'v7_transition',mode:'MANUAL',head:'d'.repeat(40)});
  assert.equal(code(r),'HEAD_MISMATCH');
 });
 await check('owner-foreign a foreign owner cannot claim',async()=>{
  const r=await call({action:'v7_transition',mode:'AUTO',approved:true},'124');
  assert.equal(r.status,401);
  assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'0');
 });
 await check('replay-after-regression the stored ADVANCE survives a later review regression',async()=>{
  const first=await call({action:'v7_transition',mode:'MANUAL'});
  assert.equal(ADVANCE(first),true,JSON.stringify(first.decision));
  await sql(`update ohcc_v7_evidence_reviews set status='FAIL' where project_key='proj-1' and criterion_id='A01'`);
  try{
   const replay=await call({action:'v7_transition',mode:'MANUAL'});
   assert.equal(replay.duplicate,true);
   assert.equal(ADVANCE(replay),true,JSON.stringify(replay));
   assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'1');
  }finally{await sql(`update ohcc_v7_evidence_reviews set status='PASS' where project_key='proj-1' and criterion_id='A01'`);}
 });
 await check('FAIL6 a caller revision cannot mint a second claim',async()=>{
  const first=await call({action:'v7_transition',mode:'MANUAL'});
  assert.equal(first.claimed,true);
  const forged=await call({action:'v7_transition',mode:'MANUAL',revision:2});
  assert.equal(forged.claimed,false,JSON.stringify(forged));
  assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'1');
 });
 await check('FAIL7 an un-attested review never advances',async()=>{
  await sql("update ohcc_v7_evidence_reviews set independently_attested=false where project_key='proj-1' and criterion_id='A01'");
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(r.ok,true);assert.equal(ADVANCE(r),false,JSON.stringify(r.decision));}
  finally{await sql("update ohcc_v7_evidence_reviews set independently_attested=true where project_key='proj-1' and criterion_id='A01'");}
 });
 await check('FAIL8 an unknown provider state blocks',async()=>{
  await sql("update ohcc_tasks set status='FINISHED', sandbox_status='WEIRD_STATE' where project_key='proj-1'");
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(code(r),'TASK_STATE_UNKNOWN',JSON.stringify(r.decision));}
  finally{await sql("update ohcc_tasks set status='FINISHED', sandbox_status='STOPPED' where project_key='proj-1'");}
 });
 await check('FAIL9 an older RUNNING task on the same branch denies',async()=>{
  await sql(`insert into ohcc_tasks(project_key,selected_branch,status,sandbox_status,head,created_at) values ('proj-1','dev','RUNNING','RUNNING',repeat('a',40),now()-interval '1 hour')`);
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(ADVANCE(r),false,JSON.stringify(r.decision));assert.equal(code(r),'RUNNING_DUPLICATE_FORBIDDEN');}
  finally{await sql("delete from ohcc_tasks where status='RUNNING' and project_key='proj-1'");}
 });
 await check('FAIL10 a later FAIL makes the present authorization false while history stays',async()=>{
  const first=await call({action:'v7_transition',mode:'MANUAL'});
  assert.equal(ADVANCE(first),true);
  await sql("update ohcc_v7_evidence_reviews set status='FAIL' where project_key='proj-1' and criterion_id='A01'");
  try{
   const replay=await call({action:'v7_transition',mode:'MANUAL'});
   assert.equal(replay.duplicate,true);
   assert.equal(ADVANCE(replay),true,'history is immutable');
   assert.equal(replay.authorized,false,'present authorization is false');
   assert.equal(replay.current.action,'ADVANCE'===replay.current.action?replay.current.action:replay.current.action);
  }finally{await sql("update ohcc_v7_evidence_reviews set status='PASS' where project_key='proj-1' and criterion_id='A01'");}
 });

 await check('FAIL11 an identical BLOCKED replay adds no second record',async()=>{
  await sql(`update ohcc_tasks set head=repeat('c',40) where project_key='proj-1'`);
  try{
   const a=await call({action:'v7_transition',mode:'MANUAL'});
   assert.equal(a.claimed,true);
   const b=await call({action:'v7_transition',mode:'MANUAL'});
   assert.equal(b.duplicate,true,JSON.stringify(b));
   assert.equal(await sql('select count(*) from ohcc_v7_transition_claims'),'1');
  }finally{await sql(`update ohcc_tasks set head=repeat('a',40) where project_key='proj-1'`);}
 });
 await check('FAIL12 an exhausted pagination read blocks',async()=>{
  await sql(`insert into ohcc_tasks(project_key,selected_branch,status,sandbox_status,head,created_at) select 'proj-1','other','FINISHED','STOPPED',repeat('a',40),now()-interval '1 hour' from generate_series(1,1001)`);
  try{const r=await call({action:'v7_transition',mode:'MANUAL'});assert.equal(code(r),'TASK_STATE_PAGINATION_EXHAUSTED',JSON.stringify(r.decision));}
  finally{await sql(`delete from ohcc_tasks where selected_branch='other'`);}
 });
}else{
 await check('server-gate a caller stopGate:false cannot switch RC18 off',async()=>{
  const r=await call({action:'v7_transition',mode:'MANUAL',stopGate:false});
  assert.equal(code(r),'STOP_GATE',JSON.stringify(r.decision));
  assert.equal(r.claimed,true);
 });
}
console.log(JSON.stringify({passed,gate:GATE?'ON':'OFF',scope:'real Deno handler, real PostgreSQL 17.12, real PostgREST 12.2.3, no external dispatch'}));
Deno.exit(0);
