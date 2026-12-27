import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let handler;const id='11111111111141118111111111111111',repo='tctrust24/TEST',head='a'.repeat(40),model='openhands/deepseek-v4.1-flash';
const env={TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'test-oh',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-db'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>handler=f};
const raw={id,selected_repository:repo,selected_branch:'main',execution_status:'UNKNOWN',sandbox_status:'PAUSED'};
const route={task_id:id,restriction:'No paid resources',project_id:'T',repository:repo,branch:'main',auto_enabled:true,stop_gate:false,decision:'AUTO',model_name:model,cost_seen:'0.00',head_sha:head,generation:1};
const approval={id:'22222222-2222-4222-8222-222222222222',project_id:'T',repository:repo,branch:'main',generation:1,head_sha:head,model_name:model,body:'Approved existing instruction.',valid_until:new Date(Date.now()+3600000).toISOString()};
let state='NO_CURRENT_APPROVAL',approvedRows=[],wakes=0,directWrites=0,log=[],intents=[],reg='SOURCE_UNVERIFIED';
globalThis.fetch=async (u,o={})=>{const url=new URL(u),p=url.pathname,m=o.method??'GET',b=o.body?JSON.parse(o.body):null;
 if(p.endsWith('/app-conversations'))return Response.json([raw]);
 if(p.endsWith('/eds_v6_routes'))return Response.json([route]);
 if(p.endsWith('/eds_v6_approved'))return Response.json(approvedRows);
 if(p.endsWith('/ohcc_approvals'))return Response.json([]);
 if(p.endsWith('/ohcc_owner_intents')){if(m==='POST'){const v={...b,id:randomUUID()};intents.push(v);return Response.json([v]);}if(m==='PATCH'){Object.assign(intents.at(-1),b);return Response.json([]);}return Response.json(intents);}
 if(p.endsWith('/rpc/ohcc_register_eds_intent')){assert.equal(b.p_id,intents.at(-1).id);return Response.json({status:reg,...(reg==='REGISTERED'?{approval_id:approval.id}:{})});}
 if(p.endsWith('/rpc/eds_v6_panel_wake')){assert.equal(b.p_project,'T');if(b.p_check_only)return Response.json({status:state,...(state==='RECOVERY_ALREADY_ATTEMPTED'?{provider_http:403}:{})});wakes++;assert.equal(state,'ELIGIBLE_FOR_PREFLIGHT');return Response.json({status:'PREFLIGHT_REQUESTED',request_id:77});}
 if(p.endsWith('/ohcc_eds_requests')){if(m==='POST'){if(log.some(x=>x.approval_id===b.approval_id&&x.status!=='REJECTED'))return Response.json({}, {status:409});log.push(b);return Response.json([b]);}if(m==='PATCH'){Object.assign(log.at(-1),b);return Response.json([log.at(-1)]);}return Response.json(log);}
 if(m==='POST')directWrites++;
 throw Error('unexpected '+p);
};
const ts=readFileSync(new URL('../supabase/functions/openhands-control-center/index.ts',import.meta.url),'utf8');await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
function signed(){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();p.set('hash',createHmac('sha256',key).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();}
const call=async(body)=>await (await handler(new Request(env.SUPABASE_URL+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({...body,id,initData:signed()})}))).json();
const pre=()=>call({action:'preflight',command:'continue'});
const launch=(approved=true)=>call({action:'command',command:'continue',approvalId:approval.id,requestId:randomUUID(),approved});
let r=await pre();assert.equal(r.readiness.canApprove,true);assert.equal(r.readiness.currentApprovals,0);
const binding=r.readiness.approvalBinding;
const approve=(approved,locksAttested,b=binding)=>call({action:'approve_instruction',command:'continue',instruction:'Only exact approved residuals; preserve LOCKS.',approved,locksAttested,binding:b});
r=await approve(false,false);assert.equal(r.ok,false);assert.equal(intents.length,0);
route.stop_gate=true;r=await approve(true,false);assert.equal(r.ok,false);assert.equal(intents.length,0);route.stop_gate=false;
r=await approve(true,true,{...binding,restriction:'wrong'});assert.equal(r.ok,false);assert.equal(intents.length,0);
r=await approve(true,false);assert.equal(r.ok,true);assert.equal(r.registered,false);assert.equal(intents[0].locks_attested,false);assert.equal(intents[0].live_zero,false);
reg='REGISTERED';r=await approve(true,true);assert.equal(r.ok,true);assert.equal(r.registered,true);assert.equal(intents[1].locks_attested,true);
assert.equal(wakes,0);assert.equal(directWrites,0);
console.log('PASS explicit EDS approval form, STOP-GATE, binding, pending/registered distinction, no actual launch (mock)');
