import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const env={SUPABASE_URL:"https://ebhvdcncwxymbonwonzh.supabase.co",TELEGRAM_BOT_TOKEN:"test-only",TELEGRAM_OWNER_ID:"123",TELEGRAM_WEBHOOK_SECRET:"test-webhook",OPENHANDS_API_KEY:"test-openhands",SUPABASE_SERVICE_ROLE_KEY:"test-db",OHCC_WRITE_DISABLED:"true"};
let handler;globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
const src=await fs.readFile(new URL('./index.ts',import.meta.url),'utf8');
await fs.writeFile(new URL('./testable.ts',import.meta.url),src+'\nexport { authorize,normalizeId,safeRepo,safeBranch,safeState,executionState,summarize,evidenceReport,costRecord,costFacts,agentEventUrl,safeDocPath,approvalRequestId,deterministicUuid,writeCommand,previewQuick,quickLaunch,reportCurrent,lastDeveloperMessage }');
const m=await import('./testable.ts');
const origin="https://tctrust24.github.io",id="49793670d13b41e99135671ce604a3b1",sha="a".repeat(40);
const plan={schema:"ohcc.plan.v1",criteria:[{id:"A",stage:"1",kind:"browser"},{id:"B",stage:"1",kind:"audio"},{id:"C",stage:"2",kind:"ui"},{id:"D",stage:"2",kind:"ui",required:false}]};
const rep={schema:"ohcc.report.v1",tested_commit:sha,results:[{id:"A",status:"PASS",evidence:"artifacts/a.json"},{id:"B",status:"FAIL",detail:"failed"},{id:"C",status:"PASS"}]};
const raw={id,selected_repository:"tctrust24/SOVA-GOOD-WORLD",selected_branch:"gw-development",execution_status:"RUNNING",sandbox_status:"RUNNING"};
function check(name,fn){test(name,fn);}
check("health",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center/health"));assert.equal(r.status,200);assert.equal((await r.json()).version,"6.0-RC1")});
check("unauthorized action",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center",{method:"POST",headers:{Origin:origin},body:JSON.stringify({action:"quick_launch",approved:true})}));assert.equal(r.status,401)});
check("forbidden origin",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center",{method:"POST",headers:{Origin:"https://evil.example"},body:"{}"}));assert.equal(r.status,403)});
check("CORS valid",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center",{method:"OPTIONS",headers:{Origin:origin}}));assert.equal(r.status,204)});
check("invalid JSON",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center",{method:"POST",headers:{Origin:origin},body:"{"}));assert.equal(r.status,400)});
check("invalid webhook",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center/webhook",{method:"POST",body:"{}"}));assert.equal(r.status,401)});
check("invalid monitor",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center/monitor",{method:"POST",body:"{}"}));assert.equal(r.status,401)});
const enc=new TextEncoder();async function hmac(k,v){const key=await crypto.subtle.importKey("raw",k,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(v)));}
async function init(uid=123,when=Math.floor(Date.now()/1000)){let p=new URLSearchParams({auth_date:String(when),user:JSON.stringify({id:uid})});const data=[...p.entries()].sort().map(x=>x.join("=")).join("\n");const h=await hmac(await hmac(enc.encode("WebAppData"),env.TELEGRAM_BOT_TOKEN),data);p.set("hash",Buffer.from(h).toString("hex"));return p.toString()}
check("valid owner auth",async()=>assert.equal(await m.authorize(await init()),true));
check("foreign account",async()=>assert.equal(await m.authorize(await init(222)),false));
check("old auth",async()=>assert.equal(await m.authorize(await init(123,1)),false));
check("auth mutation",async()=>assert.equal(await m.authorize((await init())+"&auth_date=0"),false));
check("no plan yields no progress",()=>assert.equal(m.evidenceReport(null,null,sha,false).percent,null));
check("no report yields no progress",()=>assert.equal(m.evidenceReport(plan,null,sha,false).percent,null));
check("stale report no percentage",()=>assert.equal(m.evidenceReport(plan,rep,sha,false).percent,null));
check("current report uses denominator",()=>{const r=m.evidenceReport(plan,rep,sha,true);assert.equal(r.percent,33);assert.equal(r.total,3);assert.equal(r.pass,1);assert.equal(r.fail,1);assert.equal(r.open,1);assert.equal(r.independentlyVerified,false)});
check("PASS without evidence isn't PASS",()=>assert.equal(m.evidenceReport(plan,{...rep,results:[{id:"C",status:"PASS"}]},sha,true).pass,0));
check("all required PASS still reported",()=>{const r=m.evidenceReport(plan,{...rep,results:["A","B","C"].map(id=>({id,status:"PASS",evidence:"proof"}))},sha,true);assert.equal(r.percent,100);assert.equal(r.independentlyVerified,false)});
check("unknown criterion rejected",()=>assert.throws(()=>m.evidenceReport(plan,{...rep,results:[{id:"Z",status:"PASS",evidence:"x"}]},sha,true)));
check("duplicate criterion rejected",()=>assert.throws(()=>m.evidenceReport({...plan,criteria:[plan.criteria[0],plan.criteria[0]]},rep,sha,true)));
check("duplicate results rejected",()=>assert.throws(()=>m.evidenceReport(plan,{...rep,results:[rep.results[0],rep.results[0]]},sha,true)));
check("zero denom rejected",()=>assert.throws(()=>m.evidenceReport({...plan,criteria:[plan.criteria[3]]},rep,sha,true)));
check("unknown status rejected",()=>assert.throws(()=>m.evidenceReport(plan,{...rep,results:[{id:"A",status:"OK"}]},sha,true)));
for(const [x,expected] of [[null,null],[{},null],[{accumulated_cost:0},true],[{accumulated_cost:0,cost_by_currency:{}},true],[{accumulated_cost:"0.000",cost_by_currency:{USD:"0.00"}},true],[{accumulated_cost:1},false],[{accumulated_cost:0,cost_by_currency:{EUR:1}},false],[{accumulated_cost:0,cost_by_currency:{USD:1}},false],[{accumulated_cost:-1},false]])check("cost "+JSON.stringify(x),()=>assert.equal(m.costRecord(x),expected));
for(const [x,result] of [["AGENTS.md",true],[".ohcc/plan.json",true],["../secret",false],["/etc/file",false],["foo/../bar",false],["a?b",false],["API_KEY.json",false]])check("path "+x,()=>assert.equal(m.safeDocPath(x),result));
check("repository allowlist",()=>assert.equal(m.safeRepo("other/demo"),null));check("valid repository",()=>assert.equal(m.safeRepo("tctrust24/SOVA-GOOD-WORLD"),"tctrust24/SOVA-GOOD-WORLD"));
check("bad id",()=>assert.throws(()=>m.normalizeId("no")));check("uuid normalize",()=>assert.equal(m.normalizeId("49793670-d13b-41e9-9135-671ce604a3b1"),id));
check("runtime allowlisted",()=>assert.match(m.agentEventUrl({conversation_url:"https://runtime.all-hands.dev/api/conversations/"+id},id),/\/events$/));
for(const url of ["https://evil.example/api/conversations/"+id,"http://runtime.all-hands.dev/api/conversations/"+id,"https://runtime.all-hands.dev/api/conversations/"+id+"?a=b","https://runtime.all-hands.dev/api/conversations/"+"a".repeat(32)])check("runtime reject "+url,()=>assert.throws(()=>m.agentEventUrl({conversation_url:url},id)));
check("stable operation ID",async()=>assert.equal(await m.approvalRequestId(id,"abc","continue"),await m.approvalRequestId(id,"abc","continue")));
check("resume vs dispatch distinct",async()=>assert.notEqual(await m.approvalRequestId(id,"abc","resume"),await m.approvalRequestId(id,"abc","continue")));
check("submission without owner confirmation",async()=>assert.rejects(m.writeCommand("continue",id,false,crypto.randomUUID())));
check("active worker preview makes no dispatch",async()=>{const old=globalThis.fetch;let calls=0;try{globalThis.fetch=async(url,opt)=>{calls++;assert.ok(!opt.method||opt.method==="GET");return Response.json([raw])};const d=await m.previewQuick(id,"continue");assert.equal(d.alreadyRunning,true);assert.equal(calls,1);}finally{globalThis.fetch=old}});
check("paused write disabled completely before dispatch",async()=>{const old=globalThis.fetch;try{globalThis.fetch=async()=>Response.json([{...raw,execution_status:"UNKNOWN",sandbox_status:"PAUSED"}]);await assert.rejects(m.previewQuick(id,"continue"),/OHCC_WRITE_DISABLED/)}finally{globalThis.fetch=old}});
check("owner authorized but unknown action rejected",async()=>{const r=await handler(new Request(env.SUPABASE_URL+"/functions/v1/openhands-control-center",{method:"POST",headers:{Origin:origin},body:JSON.stringify({initData:await init(),action:"does-not-exist"})}));assert.equal(r.status,400)});
check("developer message filters non-agent and redacts",()=>{const r=m.lastDeveloperMessage([{kind:"MessageEvent",source:"user",message:{content:"not the developer"}},{kind:"MessageEvent",source:"agent",timestamp:"2026-01-01",message:{content:[{type:"text",text:"Result token=secretvalue"}]}}]);assert.match(r.text,/Result/);assert.doesNotMatch(r.text,/secretvalue/);});
function testGateway({paused=false,sibling=false,sendStatus=200}={}){
 const approvals=[],ops=[],requests=[];
 const worker={...raw,execution_status:paused?"UNKNOWN":"FINISHED",sandbox_status:paused?"PAUSED":"READY",sandbox_id:"sandbox-test",model_name:"openhands/deepseek-v4.1-flash",metrics:{accumulated_cost:0,cost_by_currency:{USD:0}},session_api_key:"mock-runtime-key",conversation_url:"https://runtime.all-hands.dev/api/conversations/"+id};
 const policy={task_id:id,repository:raw.selected_repository,branch:raw.selected_branch,checked_sha:sha,restriction:"preserve approved scope",stop_gate:false,exclusive_control:true,external_restriction:"OHCC_INDEPENDENT_OWNER_V1",generation:1};
 function matches(x,q){for(const [k,v] of q){if(["select","limit","order","on_conflict"].includes(k))continue;if(v.startsWith("eq.")&&String(x[k])!==v.slice(3))return false;if(v.startsWith("in.(")&&!v.slice(4,-1).split(",").includes(String(x[k])))return false;if(v==="is.null"&&x[k]!=null)return false;if(v==="not.is.null"&&x[k]==null)return false;if(v.startsWith("gt.")&&String(x[k])<=v.slice(3))return false;}return true;}
 const fetch=async(input,opt={})=>{
   const u=new URL(String(input)),method=opt.method||"GET",body=opt.body?JSON.parse(opt.body):null;requests.push({path:u.pathname,method});
   if(u.hostname==="api.github.com")return Response.json({commit:{sha}});
   if(u.hostname==="app.all-hands.dev"){
     if(u.pathname.endsWith("/search"))return Response.json({items:sibling?[worker,{...worker,id:"b".repeat(32),execution_status:"RUNNING",sandbox_status:"RUNNING"}]:[worker],next_page_id:null});
     if(u.pathname.endsWith("/resume")){worker.sandbox_status="READY";worker.execution_status="FINISHED";return new Response("",{status:sendStatus});}
     if(u.pathname.endsWith("/app-conversations"))return Response.json([worker]);
   }
   if(u.hostname==="runtime.all-hands.dev"&&u.pathname.endsWith("/events")&&method==="POST"){worker.execution_status="RUNNING";return new Response("",{status:sendStatus});}
   if(u.hostname==="ebhvdcncwxymbonwonzh.supabase.co"){
    let data=u.pathname.endsWith("ohcc_direct_policy")?[policy]:u.pathname.endsWith("ohcc_approvals")?approvals:u.pathname.endsWith("ohcc_operations")?ops:[];
    if(method==="GET")return Response.json(data.filter(x=>matches(x,u.searchParams)));
    if(method==="POST"){const arr=Array.isArray(body)?body:[body];for(const x of arr){if(data===approvals){if(data.some(y=>y.id===x.id))continue;data.push({...x,enabled:true,created_at:new Date().toISOString()})}else if(data===ops){if(data.some(y=>y.request_id===x.request_id))return new Response("",{status:409});data.push({...x,created_at:new Date().toISOString(),dispatch_started_at:null});}else data.push(x)}return Response.json(arr);}
    if(method==="PATCH"){const rows=data.filter(x=>matches(x,u.searchParams));rows.forEach(x=>Object.assign(x,body));return Response.json(rows);}
   }
   throw Error("Unexpected mock route "+method+" "+u.pathname);
 };
 return {fetch,requests,ops,approvals,worker};
}
for(const opt of [{},{paused:true},{sendStatus:502}])check("mock actual launch "+JSON.stringify(opt),async()=>{
 const old=globalThis.fetch,write=env.OHCC_WRITE_DISABLED;env.OHCC_WRITE_DISABLED="false";const g=testGateway(opt);globalThis.fetch=g.fetch;try{
 const preview=await m.previewQuick(id,"continue");assert.equal(preview.binding.first,opt.paused?"resume":"continue");
 const req={id,command:"continue",binding:preview.binding,requestId:preview.requestId,approved:true};
 const launched=await m.quickLaunch(req);assert.equal(launched.ok,opt.sendStatus!==502);
 const mutations=g.requests.filter(x=>x.method==="POST"&&(x.path.endsWith("/resume")||x.path.includes("/api/conversations/")));assert.equal(mutations.length,1);
 const repeat=await m.quickLaunch(req);assert.equal(repeat.duplicate,true);
 assert.equal(g.requests.filter(x=>x.method==="POST"&&(x.path.endsWith("/resume")||x.path.includes("/api/conversations/"))).length,1);
 assert.equal(g.ops[0].phase,opt.sendStatus===502?"UNCERTAIN":"ACCEPTED");
 if(opt.paused)assert.equal(g.approvals.length,2);
 }finally{globalThis.fetch=old;env.OHCC_WRITE_DISABLED=write}
});
check("mock duplicate sibling blocked before mutation",async()=>{const old=globalThis.fetch,write=env.OHCC_WRITE_DISABLED;env.OHCC_WRITE_DISABLED="false";const g=testGateway({sibling:true});globalThis.fetch=g.fetch;try{await assert.rejects(m.previewQuick(id,"continue"),/работающая/);assert.equal(g.requests.filter(x=>x.method==="POST").length,0);}finally{globalThis.fetch=old;env.OHCC_WRITE_DISABLED=write}});
