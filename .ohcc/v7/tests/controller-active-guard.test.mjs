import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {projectCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32);
const task={id:taskId,selected_repository:'tctrust24/Test',selected_branch:'dev',status:'RUNNING',sandbox_status:'RUNNING'};
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'false'};
let handler,calls=[],journal=[];
const native=typeof globalThis.Deno?.version?.deno==='string';
const upstreamFetch=globalThis.fetch.bind(globalThis);
const local='http://127.0.0.1:8000';
let server;
if(native){
 for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
 const serve=Deno.serve.bind(Deno);
 Deno.serve=fn=>{server=serve({hostname:'127.0.0.1',port:8000},fn);return server;};
}else globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET';calls.push({method,host:u.hostname,path:u.pathname});
 if(method!=='GET')throw Error('forbidden write '+method+' '+u.hostname);
 if(u.hostname==='app.all-hands.dev'&&u.pathname.endsWith('/app-conversations'))return Response.json([task]);
 if(u.origin===target&&u.pathname.endsWith('/ohcc_operations'))return Response.json(journal);
 throw Error('unapproved upstream '+u.hostname+u.pathname);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(owner='123'){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(owner)})});
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
const req=async(action,options={})=>{
 const request=new Request((native?local:target)+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({action,id:taskId,command:'continue',initData:signed(),...options})});
 const r=await (native?upstreamFetch(request):handler(request));return {status:r.status,...await r.json()};
};
let count=0; const check=async(name,fn)=>{calls=[];await fn();assert.ok(calls.every(c=>c.method==='GET'));console.log('PASS',name);count++;};
for(const state of ['RUNNING','STARTING','WAITING_FOR_CONFIRMATION','AWAITING_CONFIRMATION']){
 task.status=state;
 await check(state+' quick preview never starts',async()=>{const r=await req('quick_preview');assert.equal(r.alreadyRunning,true,JSON.stringify(r));assert.equal(r.ok,true);});
 await check(state+' approved quick launch never sends',async()=>{const r=await req('quick_launch',{approved:true,requestId:crypto.randomUUID()});assert.equal(r.alreadyRunning,true,JSON.stringify(r));assert.equal(r.ok,true);assert.ok(!calls.some(c=>c.path.endsWith('/ohcc_approvals')));});
}
task.status='RUNNING';
await check('double click with pending journal returns duplicate, not new operation',async()=>{journal=[{request_id:'fixture',phase:'ACCEPTED',command:'continue',detail:'pending'}];const r=await req('quick_launch',{approved:true,requestId:crypto.randomUUID()});assert.equal(r.duplicate,true);assert.equal(r.pending,true);journal=[];});
await check('foreign signed owner cannot preview/launch',async()=>{for(const action of ['quick_preview','quick_launch'])assert.equal((await req(action,{initData:signed('124'),approved:true,requestId:crypto.randomUUID()})).status,401);assert.equal(calls.length,0);});
await check('absence of explicit owner confirmation never sends',async()=>{const x=await req('quick_launch',{approved:false,requestId:crypto.randomUUID()});assert.equal(x.status,400);assert.equal(calls.length,0);});
const baseSession={id:taskId,repository:'tctrust24/Test',branch:'dev',execution:'WAITING_FOR_CONFIRMATION',sandbox:'RUNNING',developer:'developer',model:'model'};
assert.deepEqual(projectCatalog([baseSession]).projects[0].activeIds,[taskId]);count++;console.log('PASS waiting confirmation displayed as an active session');
assert.deepEqual(projectCatalog([baseSession,{...baseSession,model:'other'}]).unresolved,[{id:taskId,reason:'conflicting-session'}]);count++;console.log('PASS conflicting model for same identity is unresolved');
assert.deepEqual(projectCatalog([baseSession,{...baseSession,developer:'other'}]).unresolved,[{id:taskId,reason:'conflicting-session'}]);count++;console.log('PASS conflicting developer for same identity is unresolved');
console.log(JSON.stringify({passed:count,scope:'exact latest candidate handler, '+(native?'native Deno loopback HTTP':'Node Deno shim')+', synthetic read-only upstreams, zero external writes even with write flag enabled'}));

if(native)await server.shutdown();
