import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let handler; const id='11111111111141118111111111111111';
const repo='tctrust24/TEST',head='a'.repeat(40),model='openhands/deepseek-v4.1-flash';
const env={TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'test-oh',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-db',TELEGRAM_WEBHOOK_SECRET:'test-hook',OHCC_WRITE_ENABLED:'true',OHCC_APPROVED_TASKS:id,OHCC_AGENT_HOST_SUFFIXES:'.runtime.example'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>handler=f};
const raw={id,selected_repository:repo,selected_branch:'main',execution_status:'FINISHED',sandbox_status:'READY',sandbox_id:'sandbox-test',conversation_url:'https://agent.runtime.example/api/conversations/'+id,session_api_key:'mock-only',model_name:model,metrics:{accumulated_cost:0,cost_by_currency:{USD:0}}};
const route={project_id:'T',repository:repo,branch:'main',auto_enabled:false,stop_gate:false,decision:'AUTO_OFF',model_name:model,cost_seen:'0.00',head_sha:head,generation:1};
const approval={id:'22222222-2222-4222-8222-222222222222',project_id:'T',repository:repo,branch:'main',generation:1,head_sha:head,model_name:model,body:'Approved test instruction.',valid_until:new Date(Date.now()+3600000).toISOString()};
let writes=0, busySibling=false, networkFail=false;const local=[];const journal=new Map();
globalThis.fetch=async (u,o={})=>{const url=new URL(u),method=o.method??'GET',path=url.pathname,body=o.body?JSON.parse(o.body):null;
 if(path.endsWith('/app-conversations/search'))return Response.json({items:[raw,...(busySibling?[{...raw,id:'33333333333343338333333333333333',execution_status:'RUNNING'}]:[])]});
 if(path.endsWith('/app-conversations'))return Response.json([raw]);
 if(path.endsWith('/eds_v6_routes'))return Response.json([route]);
 if(path.endsWith('/eds_projects'))return Response.json([{conversation_id:id,repository:repo,branch:"main",auto_enabled:false,pending_instruction:null,lock_until:null,dispatch_status:'IDLE'}]);
 if(path.endsWith('/eds_v6_approved'))return Response.json([approval]);
 if(path.endsWith('/ohcc_approvals')){if(method==='POST'){const row={...body,id:randomUUID()};local.push(row);return Response.json([row]);}return Response.json(local.filter(x=>!url.searchParams.has('command')||x.command===url.searchParams.get('command')?.slice(3)));}
 if(path.endsWith('/ohcc_preferences'))return Response.json([]);
 if(path.endsWith('/ohcc_operations')){
  if(method==='POST'){if(journal.has(body.request_id)||[...journal.values()].some(x=>['RESERVED','ACCEPTED','UNCERTAIN'].includes(x.phase)))return Response.json({}, {status:409});journal.set(body.request_id,body);return Response.json([body]);}
  const rid=url.searchParams.get('request_id')?.slice(3);
  if(method==='PATCH'){const row=journal.get(rid);Object.assign(row,body);return Response.json([row]);}
  return Response.json(rid&&journal.has(rid)?[journal.get(rid)]:[]);
 }
 if(method==='POST'&&(path.endsWith('/events')||path.endsWith('/resume'))){writes++;if(networkFail)throw Error('network');return Response.json({accepted:true});}
 throw Error('unexpected '+path);
};
const ts=readFileSync(new URL('../supabase/functions/openhands-control-center/index.ts',import.meta.url),'utf8');await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
function signed(){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();p.set('hash',createHmac('sha256',key).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString()}
async function call(command='continue'){const r=await handler(new Request('https://test.supabase.co/functions/v1/openhands-control-center',{method:'POST',headers:{Origin:'https://tctrust24.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'command',command,id,approved:true,requestId:randomUUID(),initData:signed()})}));return r.json();}
route.stop_gate=true;assert.equal((await call()).ok,false);route.stop_gate=false;
route.auto_enabled=true;assert.equal((await call()).ok,false);route.auto_enabled=false;
raw.execution_status='RUNNING';assert.equal((await call()).ok,false);raw.execution_status='FINISHED';
busySibling=true;assert.equal((await call()).ok,false);busySibling=false;
approval.valid_until=new Date(Date.now()-1000).toISOString();assert.equal((await call()).ok,false);approval.valid_until=new Date(Date.now()+3600000).toISOString();
assert.equal((await call('test')).ok,false);assert.equal(writes,0);
let res=await call();assert.equal(res.ok,true,JSON.stringify(res));assert.equal(writes,1);
for(const row of journal.values())row.phase='VERIFIED';
assert.equal((await call()).ok,false);assert.equal(writes,1);
raw.sandbox_status='PAUSED';res=await call('resume');assert.equal(res.ok,true,JSON.stringify(res));assert.equal(writes,2);
for(const row of journal.values())row.phase='VERIFIED';
raw.sandbox_status='READY';approval.id='44444444-4444-4444-8444-444444444444';networkFail=true;
assert.equal((await call()).ok,false);assert.equal(writes,3);assert.ok([...journal.values()].some(x=>x.phase==='UNCERTAIN'));
assert.equal((await call()).ok,false);assert.equal(writes,3);
const create=async (confirmed)=>{const r=await handler(new Request('https://test.supabase.co/functions/v1/openhands-control-center',{method:'POST',headers:{Origin:'https://tctrust24.github.io','Content-Type':'application/json'},body:JSON.stringify({action:'approve_instruction',command:'test',id,approved:confirmed,instruction:'Run only existing authorized tests; no new resources.',initData:signed()})}));return r.json();};
assert.equal((await create(false)).ok,false);
route.stop_gate=true;assert.equal((await create(true)).ok,false);route.stop_gate=false;
let saved=await create(true);assert.equal(saved.ok,true,JSON.stringify(saved));assert.equal(local.length,1);assert.equal(local[0].owner_id,'123');assert.equal(local[0].command,'test');assert.equal(writes,3); 
const queueRequest=async(action,approved)=>{const r=await handler(new Request('https://test.supabase.co/functions/v1/openhands-control-center',{method:'POST',headers:{Origin:'https://tctrust24.github.io','Content-Type':'application/json'},body:JSON.stringify({action,approved,initData:signed()})}));return r.json();};
const queue=await queueRequest('queue',false);assert.equal(queue.ok,true);assert.equal(queue.queue.length,1);assert.equal(queue.queue[0].mode,'MANUAL');assert.equal(await queueRequest('run_next',false).then(x=>x.ok),false);assert.equal(await queueRequest('run_next',true).then(x=>x.ok),true);assert.equal(writes,3);
console.log('PASS explicit owner approval, no implicit approval, STOP-GATE respected, queue and confirmation gates');
console.log('PASS mock dispatch/resume, expired approval, STOP-GATE, AUTO, RUNNING, sibling, command scope, duplicate, uncertainty; no real developer mutation');
