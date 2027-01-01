// S43: the authoritative transition against a real PostgreSQL 17 and a real PostgREST 12.
// Only the host name is rewritten to the local server; every query is a real SQL query.
// Any attempt to reach an external host is counted and refused, so a dispatch cannot pass silently.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';

const SUPABASE='https://ebhvdcncwxymbonwonzh.supabase.co';
const jwt=Deno.env.get('S43_JWT')??'', secret='synthetic-bot', OWNER='123';
const local='http://127.0.0.1:3996';
const env={SUPABASE_URL:SUPABASE,TELEGRAM_BOT_TOKEN:secret,TELEGRAM_OWNER_ID:OWNER,TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:jwt,OHCC_WRITE_DISABLED:'false'};
for(const [k,v] of Object.entries(env))Deno.env.set(k,v);

const realFetch=globalThis.fetch.bind(globalThis);
let external=[];
globalThis.fetch=async (input,opts={})=>{
  const u=new URL(input);
  if(u.hostname==='ebhvdcncwxymbonwonzh.supabase.co'){
    const r=await realFetch(new URL(u.pathname.replace(/^\/rest\/v1/,'')+u.search,local),opts);
    return r;
  }
  external.push(u.hostname+u.pathname);
  throw Error('external dispatch refused: '+u.hostname+u.pathname);
};
const serve=Deno.serve.bind(Deno);
Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8002},fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

const sql=async(q)=>{
  const out=await new Deno.Command('psql',{args:['-v','ON_ERROR_STOP=1','-tAq','-d','ohcc_s43','-c',q],env:Object.fromEntries(Object.entries(Deno.env.toObject()).filter(([k])=>!k.startsWith('LD_LIBRARY_PATH')).concat([['PGPORT','55432'],['PGHOST','127.0.0.1'],['PGUSER','openhands']])),stdout:'piped',stderr:'piped'}).output();
  if(out.code!==0)throw Error(new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
};
const signed=(owner=OWNER)=>{const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(owner)})});const k=createHmac('sha256','WebAppData').update(secret).digest();p.set('hash',createHmac('sha256',k).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([x,v])=>x+'='+v).join('\n')).digest('hex'));return p.toString();};
const call=async(body,owner=OWNER)=>{
  const r=await realFetch('http://127.0.0.1:8002/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(owner),projectKey:'proj-1',branch:'dev',phase:'P01',head:'a'.repeat(40),stopGate:false,...body})});
  return {status:r.status,...await r.json()};
};
const count=async()=>Number(await sql('select count(*) from ohcc_v7_transition_claims'));
let passed=0;
const check=async(name,fn)=>{external=[];await fn();assert.deepEqual(external,[],'no external dispatch');console.log('PASS',name);passed++;};

await sql("delete from ohcc_v7_transition_claims");
await check('I01-live concurrent identical requests claim once in real PostgreSQL',async()=>{
  const [a,b]=await Promise.all([call({action:'v7_transition',mode:'AUTO',approved:true}),call({action:'v7_transition',mode:'AUTO',approved:true})]);
  assert.equal([a,b].filter(x=>x.claimed===true).length,1,JSON.stringify([a,b]));
  assert.equal([a,b].filter(x=>x.duplicate===true).length,1,JSON.stringify([a,b]));
  assert.equal(await count(),1,'one row in the real table');
  assert.equal((a.claimed?a:b).decision.action,'ADVANCE');
});
await check('I01-live replay returns the stored decision from PostgreSQL',async()=>{
  const again=await call({action:'v7_transition',mode:'AUTO',approved:true});
  assert.equal(again.claimed,false);
  assert.equal(again.stored.action,'ADVANCE');
  assert.equal(await count(),1);
});
await check('I01-live a distinct head creates a second row',async()=>{
  const other=await call({action:'v7_transition',mode:'AUTO',approved:true,head:'c'.repeat(40)});
  assert.equal(other.claimed,true);
  assert.equal(await count(),2);
});
await check('I08-live STOP-GATE blocks and still records the decision',async()=>{
  const r=await call({action:'v7_transition',mode:'AUTO',approved:true,stopGate:true,head:'d'.repeat(40)});
  assert.equal(r.decision.code,'STOP_GATE');
  assert.equal(await sql("select action||'/'||coalesce(code,'') from ohcc_v7_transition_claims where head='"+'d'.repeat(40)+"'"),'BLOCKED/STOP_GATE');
});
await check('I09-live a real RUNNING task forbids the transition',async()=>{
  await sql("insert into ohcc_tasks(project_key,status,sandbox_status) values ('proj-1','RUNNING','RUNNING')");
  try{
    const r=await call({action:'v7_transition',mode:'MANUAL',head:'e'.repeat(40)});
    assert.equal(r.decision.code,'RUNNING_DUPLICATE_FORBIDDEN');
  }finally{await sql("delete from ohcc_tasks where project_key='proj-1'");}
});
await check('I07-live MANUAL advances from real reviews',async()=>{
  const r=await call({action:'v7_transition',mode:'MANUAL',head:'f'.repeat(40)});
  assert.equal(r.decision.action,'ADVANCE');
  assert.equal(r.claim.mode,'MANUAL');
});
await check('auth-live a foreign owner cannot claim',async()=>{
  const before=await count();
  const r=await call({action:'v7_transition',mode:'AUTO',approved:true,head:'1'.repeat(40)},'124');
  assert.equal(r.status,401);
  assert.equal(await count(),before);
});
await check('fail-closed a broken claim is refused and nothing is dispatched',async()=>{
  await sql('revoke insert on ohcc_v7_transition_claims from service_role');
  try{
    const r=await call({action:'v7_transition',mode:'AUTO',approved:true,head:'2'.repeat(40)});
    assert.ok(r.status>=400,'the handler refuses: '+JSON.stringify(r));
    assert.equal(await sql("select count(*) from ohcc_v7_transition_claims where head='"+'2'.repeat(40)+"'"),'0');
  }finally{await sql('grant select, insert, update, delete on ohcc_v7_transition_claims to service_role');}
});
console.log(JSON.stringify({passed,scope:'real Deno handler, real PostgreSQL 17, real PostgREST 12, no external dispatch'}));
Deno.exit(passed===8?0:1);
