// S41: I01/I09 through the real candidate handler. Upstream reads are stubbed and clearly marked;
// the stub counts dispatches so a duplicate can only show up as a non-zero counter.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';

const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'false'};
const native=typeof globalThis.Deno?.version?.deno==='string';
const upstreamFetch=globalThis.fetch.bind(globalThis);
const local='http://127.0.0.1:8000';
let handler, dispatches=[], writes=[];
if(native){
 for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
 const serve=Deno.serve.bind(Deno);
 Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8000},fn);
}else globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
// STUB: every upstream is fake. A POST to OpenHands is recorded as a dispatch and never sent.
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=(opts.method??'GET').toUpperCase();
 if(method!=='GET'){writes.push(method+' '+u.hostname+u.pathname);throw Error('forbidden write '+method+' '+u.hostname);}
 if(u.hostname==='app.all-hands.dev'){dispatches.push(u.pathname);return Response.json([]);}
 if(u.origin===target)return Response.json([]);
 throw Error('unapproved upstream '+u.hostname+u.pathname);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
const signed=(owner='123')=>{
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(owner)})});
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
};
const call=async(body)=>{
 const request=new Request((native?local:target)+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({action:'v7_transition_plan',initData:signed(),...body})});
 const r=await (native?upstreamFetch(request):handler(request));
 return {status:r.status,...await r.json()};
};
const full=(o={})=>APPROVED_IDS.map(id=>({id,requirement:id,status:o[id]??'PASS'}));
const H1='a'.repeat(40),H2='b'.repeat(40);
let passed=0;const check=async(name,fn)=>{dispatches=[];writes=[];await fn();assert.deepEqual(writes,[],'no upstream write');console.log('PASS',name);passed++;};

await check('I01-handler a null matrix is refused by the real handler, not a crash',async()=>{
 const r=await call({mode:'AUTO',phase:'P01',matrix:null,stopGate:false,planApproved:true,acceptanceSource:'OWNER',head:H1});
 assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(r.decision.action,'BLOCKED');
 assert.equal(r.decision.code,'MATRIX_INVALID');
 assert.equal(r.readOnly,true);
});
await check('I01-handler malformed rows are refused by the real handler',async()=>{
 for(const matrix of [[null,undefined,{id:'A01'}],'oops',42,{}]){
  const r=await call({mode:'AUTO',phase:'P01',matrix,stopGate:false,planApproved:true,acceptanceSource:'OWNER',head:H1});
  assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(r.decision.action,'BLOCKED',JSON.stringify(r.decision));
  assert.equal(r.decision.code,'MATRIX_INVALID');
 }
});
await check('I01-handler the full matrix advances and the stop gate still blocks',async()=>{
 const ok=await call({mode:'AUTO',phase:'P01',matrix:full(),stopGate:false,planApproved:true,acceptanceSource:'OWNER',head:H2});
 assert.equal(ok.decision.action,'ADVANCE',JSON.stringify(ok.decision));
 const gate=await call({mode:'AUTO',phase:'P01',matrix:full(),stopGate:true,planApproved:true,acceptanceSource:'OWNER',head:H2});
 assert.equal(gate.decision.code,'STOP_GATE');
 const noOwner=await call({mode:'AUTO',phase:'P01',matrix:full(),stopGate:false,planApproved:true,acceptanceSource:'DEVELOPER',head:H2});
 assert.equal(noOwner.decision.code,'AUTO_REQUIRES_OWNER_ACCEPTANCE');
});
await check('I09-handler a stale PASS followed by a FAIL is not skipped',async()=>{
 const key={phase:'P01',head:H1,tool:'qa',criteria:['A01']};
 const pass={...key,status:'PASS',rc:0}, fail={...key,status:'FAIL',rc:1};
 const stale=await call({history:[pass,fail],...key});
 assert.equal(stale.repeat.skip,false,JSON.stringify(stale.repeat));
 const fresh=await call({history:[fail,pass],...key});
 assert.equal(fresh.repeat.skip,true);
});
await check('I09-handler concurrent duplicates never dispatch twice',async()=>{
 const key={phase:'P01',head:H1,tool:'qa',criteria:['A01']};
 const pass={...key,status:'PASS',rc:0};
 const [a,b]=await Promise.all([call({history:[pass],...key}),call({history:[pass],...key})]);
 assert.equal(a.repeat.skip,true);assert.equal(b.repeat.skip,true);
 assert.deepEqual(dispatches,[],'no external dispatch for a skipped check');
 const [c,d]=await Promise.all([call({history:[pass],...key}),call({history:[],...key})]);
 assert.deepEqual([c.repeat.skip,d.repeat.skip],[true,false]);
 assert.deepEqual(dispatches,[],'the running check is started by the caller, not by this read-only action');
});
await check('I09-handler a foreign owner cannot ask the handler',async()=>{
 const request=new Request((native?local:target)+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({action:'v7_transition_plan',initData:signed('124'),phase:'P01',matrix:full(),stopGate:false})});
 const r=await (native?upstreamFetch(request):handler(request));
 assert.equal(r.status,401);
});
console.log(JSON.stringify({passed,scope:'real candidate handler, '+(native?'native Deno loopback':'Node Deno shim')+', stubbed upstream reads, zero dispatches'}));

if (native) Deno.exit(passed === 6 ? 0 : 1);
