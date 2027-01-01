// S42: the authoritative transition reads plan, reviews and task state from the database.
// Every upstream here is a fake, clearly marked, and a dispatch counter proves no project runs.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot',OWNER='123';
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:OWNER,TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'false'};
const native=typeof globalThis.Deno?.version?.deno==='string';
const upstreamFetch=globalThis.fetch.bind(globalThis);
const local='http://127.0.0.1:8001';
let handler,dispatches=[],writes=[],claims=new Map(),state={};
const reset=()=>{dispatches=[];writes=[];claims=new Map();state={plans:[{plan_hash:'p'.repeat(64),owner_id:OWNER,approved_at:'2026-01-01T00:00:00Z'}],reviews:APPROVED_IDS.map(id=>({criterion_id:id,status:'PASS',independently_attested:true,reviewed_at:'2026-01-01T00:00:00Z'})),tasks:[]};};
reset();
if(native){
 for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
 const serve=Deno.serve.bind(Deno);
 Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8001},fn);
}else globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
// FAKE DATABASE: an in-memory PostgREST. Writes outside the claim table are refused.
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=(opts.method??'GET').toUpperCase();
 const table=u.pathname.split('/rest/v1/')[1];
 if(method!=='GET'){
  if(table!=='ohcc_v7_transition_claims'){writes.push(table);throw Error('unexpected write '+table);}
  const row=JSON.parse(String(opts.body));
  const key=[row.project_key,row.branch,row.phase,row.head,row.tool].join('|');
  if(claims.has(key))return Response.json([]);
  const stored={...row,claim_id:'c-'+claims.size,claimed_at:'2026-01-01T00:00:01Z'};
  claims.set(key,stored);
  return Response.json([stored],{status:201});
 }
 if(u.hostname==='app.all-hands.dev'){dispatches.push(u.pathname);return Response.json([]);}
 if(table==='ohcc_v7_approved_plans')return Response.json(state.plans);
 if(table==='ohcc_v7_evidence_reviews')return Response.json(state.reviews);
 if(table==='ohcc_tasks')return Response.json(state.tasks);
 if(table==='ohcc_v7_transition_claims'){
  const key=[u.searchParams.get('project_key')?.slice(3),u.searchParams.get('branch')?.slice(3),u.searchParams.get('phase')?.slice(3),u.searchParams.get('head')?.slice(3),u.searchParams.get('tool')?.slice(3)].join('|');
  const hit=claims.get(key);return Response.json(hit?[hit]:[]);
 }
 throw Error('unapproved upstream '+u.hostname+u.pathname);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
const signed=(owner=OWNER)=>{const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(owner)})});const secret=createHmac('sha256','WebAppData').update(token).digest();p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();};
const call=async(body,owner=OWNER)=>{
 const request=new Request((native?local:target)+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(owner),projectKey:'proj-1',branch:'dev',phase:'P01',head:'a'.repeat(40),stopGate:false,...body})});
 const r=await (native?upstreamFetch(request):handler(request));
 return {status:r.status,...await r.json()};
};
let passed=0;const check=async(name,fn)=>{reset();await fn();assert.deepEqual(dispatches,[],'no external dispatch');assert.deepEqual(writes,[],'no unexpected write');console.log('PASS',name);passed++;};

await check('I01-auth AUTO needs the owner confirmation and the server plan',async()=>{
 const noConfirm=await call({action:'v7_transition',mode:'AUTO'});
 assert.equal(noConfirm.status,403);
 state.plans=[];
 const noPlan=await call({action:'v7_transition',mode:'AUTO',approved:true});
 assert.equal(noPlan.status,200);
 assert.equal(noPlan.decision.code,'AUTO_REQUIRES_OWNER_ACCEPTANCE');
 assert.equal(noPlan.claimed,true);
});
await check('I01-server-state the decision comes from reviews, not from the client',async()=>{
 state.reviews=state.reviews.filter(r=>r.criterion_id!=='A01');
 const r=await call({action:'v7_transition',mode:'AUTO',approved:true,matrix:APPROVED_IDS.map(id=>({id,status:'PASS'})),acceptanceSource:'OWNER',planApproved:true});
 assert.equal(r.decision.action,'BLOCKED');
 assert.equal(r.decision.code,'MATRIX_INVALID');
 assert.equal(r.claimed,true);
});
await check('I01-atomic concurrent identical requests claim exactly once',async()=>{
 const [a,b]=await Promise.all([call({action:'v7_transition',mode:'AUTO',approved:true}),call({action:'v7_transition',mode:'AUTO',approved:true})]);
 const claimed=[a,b].filter(x=>x.claimed===true).length;
 const dup=[a,b].filter(x=>x.duplicate===true).length;
 assert.equal(claimed,1,JSON.stringify([a,b]));
 assert.equal(dup,1);
 assert.equal(claims.size,1);
});
await check('I01-replay a replay returns the stored decision and claims nothing new',async()=>{
 const first=await call({action:'v7_transition',mode:'AUTO',approved:true});
 assert.equal(first.claimed,true);
 const again=await call({action:'v7_transition',mode:'AUTO',approved:true});
 assert.equal(again.claimed,false);
 assert.equal(again.duplicate,true);
 assert.equal(again.stored.action,'ADVANCE');
 assert.equal(claims.size,1);
});
await check('I01-distinct-head a new head is a new claim',async()=>{
 await call({action:'v7_transition',mode:'AUTO',approved:true});
 const other=await call({action:'v7_transition',mode:'AUTO',approved:true,head:'b'.repeat(40)});
 assert.equal(other.claimed,true);
 assert.equal(claims.size,2);
});
await check('I09-running a running task blocks the transition and never dispatches',async()=>{
 state.tasks=[{status:'RUNNING',sandbox_status:'RUNNING'}];
 const r=await call({action:'v7_transition',mode:'MANUAL'});
 assert.equal(r.decision.code,'RUNNING_DUPLICATE_FORBIDDEN');
 assert.equal(r.claimed,true);
});
await check('I08-stop-gate the gate blocks MANUAL and AUTO alike',async()=>{
 for(const mode of ['MANUAL','AUTO']){
  const r=await call({action:'v7_transition',mode,approved:true,stopGate:true});
  assert.equal(r.decision.code,'STOP_GATE');
 }
});
await check('I07-manual MANUAL advances from the same server state',async()=>{
 const r=await call({action:'v7_transition',mode:'MANUAL'});
 assert.equal(r.decision.action,'ADVANCE');
 assert.equal(r.claim.mode,'MANUAL');
});
await check('owner-foreign a foreign owner cannot claim',async()=>{
 const r=await call({action:'v7_transition',mode:'AUTO',approved:true},'124');
 assert.equal(r.status,401);
 assert.equal(claims.size,0);
});
console.log(JSON.stringify({passed,scope:'authoritative transition, real Deno handler, fake database and fake dispatch, zero dispatches'}));
if(native)Deno.exit(passed===9?0:1);
