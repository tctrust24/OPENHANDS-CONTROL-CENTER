import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32),head='b'.repeat(40),stopId='11111111-2222-4333-8444-555555555555';
const now=new Date().toISOString(),earlier=new Date(Date.now()-10000).toISOString();
const repo='tctrust24/Test';
const task={id:taskId,selected_repository:repo,selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED'};
const notice={id:stopId,task_id:taskId,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED',detected_at:now,is_test:false,delivery:'CLAIMED'};
const plan={schema:'ohcc.plan.v1',criteria:[{id:'F1',stage:'one',kind:'function'},{id:'Q1',stage:'qa',kind:'independent'},{id:'R1',stage:'release',kind:'release'}]};
const proof='proof from isolated QA';
let report={schema:'ohcc.report.v1',tested_commit:head,stage:'one',summary:'Отчёт разработчика',results:plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}))};
const artifact=(s)=>({type:'file',encoding:'base64',size:Buffer.byteLength(s),content:Buffer.from(s).toString('base64')});
const hash=s=>createHash('sha256').update(s).digest('hex');
let handler, checkpoint=null, stored=new Map(), queued=[], reports=[], reviews=[], approvals=[], progress=[], sent=[], poison=false, cloudDown=false, observationAdded=false, claimCalls=0, writes=[];
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'true'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
const response=x=>Response.json(x);
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET',body=opts.body?JSON.parse(opts.body):null;
 if(u.hostname==='app.all-hands.dev'&&method==='GET'){
  if(u.pathname.endsWith('/app-conversations/search'))return response({items:[task]});
  if(u.pathname.endsWith('/app-conversations'))return response([task]);
  if(u.pathname.endsWith('/events/search')){
   if(cloudDown)return Response.json({}, {status:503});
   if(u.searchParams.has('page_id'))return response({items:[{id:'e2',kind:'MessageEvent',source:'agent',timestamp:earlier,message:{content:'Ответ разработчика'}}]});
   return response({items:[{id:'e1',kind:'MessageEvent',source:'agent',timestamp:earlier,message:{content:'Результат тестирования; token: synthetic-secret'}}],next_page_id:'second'});
  }
 }
 if(u.hostname==='api.github.com'&&method==='GET'){
  if(u.pathname.includes('/branches/'))return response({commit:{sha:head}});
  if(u.pathname.endsWith('/contents/.ohcc/plan.json'))return response(artifact(JSON.stringify(plan)));
  if(u.pathname.endsWith('/contents/.ohcc/report.json'))return response(artifact(JSON.stringify(report)));
  if(u.pathname.endsWith('/contents/qa.txt'))return response(artifact(proof));
  if(u.pathname.endsWith('/contents/package.json'))return response(artifact(JSON.stringify({version:'7.0.0'})));
  if(/\/commits\/[0-9a-f]{40}$/.test(u.pathname))return response({sha:u.pathname.split('/').pop()});
  if(u.pathname.includes('/compare/'))return response({status:'ahead',total_commits:1,files:[{filename:'.ohcc/report.json'}]});
  return Response.json({}, {status:404});
 }
 if(u.hostname==='api.telegram.org'&&method==='POST'&&u.pathname.endsWith('/sendMessage')){
  sent.push(body);if(poison)throw Error('synthetic timeout');return response({ok:true,result:{message_id:sent.length}});
 }
 if(u.origin===target&&u.pathname.startsWith('/rest/v1/')){
  const table=u.pathname.slice('/rest/v1/'.length);
  if(method!=='GET')writes.push(table);
  switch(table){
   case 'ohcc_monitor_config':return response([{last_scan:now,scanned:1}]);
   case 'ohcc_preferences':case 'ohcc_catalog':case 'ohcc_direct_policy':case 'ohcc_operations':return response([]);
   case 'rpc/ohcc_v7_observe_states':
    if(observationAdded)return response([]);
    observationAdded=true;queued.push({notice,task_id:notice.task_id,stop_event_id:notice.id});return response([notice]);
   case 'rpc/ohcc_v7_defer_stop':return response(null); // simulated next eligible monitor tick
   case 'rpc/ohcc_v7_pending_stops':return response(queued.filter(q=>!reports.some(r=>r.stop_event_id===q.notice.id&&r.delivery!=='PENDING')));
   case 'ohcc_v7_event_cursors':return response(checkpoint?[{checkpoint}]:[]);
   case 'rpc/ohcc_v7_persist_page':
    assert.equal(body.p_old,checkpoint);
    for(const e of body.p_events){assert.equal(e.taskId,taskId);stored.set(e.id,e);}
    checkpoint=body.p_next;return response(null);
   case 'ohcc_v7_stop_reports':
    if(method==='POST'&&!reports.some(r=>r.stop_event_id===body.stop_event_id))reports.push({...body,delivery:'PENDING',created_at:now});
    return response(u.searchParams.has("stop_event_id")?reports.filter(r=>"eq."+r.stop_event_id===u.searchParams.get("stop_event_id")):reports);
   case 'rpc/ohcc_v7_claim_report':{
    claimCalls++;const r=reports.find(r=>r.stop_event_id===body.p_stop&&r.delivery==='PENDING');if(!r)return response([]);r.delivery='SENDING';return response([r]);}
   case 'rpc/ohcc_v7_finish_report':{
    const r=reports.find(r=>r.stop_event_id===body.p_stop&&r.delivery==='SENDING');if(!r)return response(false);r.delivery=body.p_state;queued=queued.filter(q=>q.notice.id!==body.p_stop);return response(true);}
   case 'ohcc_v7_stop_queue':return response(queued.map(q=>({stop_event_id:q.notice.id,created_at:now})));
   case 'ohcc_v7_events':return response([...stored.values()].map(e=>({event_id:e.id,occurred_at:e.at,payload:e})));
   case 'ohcc_v7_approved_plans':
    if(method==='POST')approvals.push(body);
    return response(approvals);
   case 'ohcc_v7_evidence_reviews':
    if(method==='POST')reviews.unshift({...body,review_id:String(reviews.length),reviewed_at:now});
    return response(reviews);
   case 'ohcc_v7_progress':
    if(method==='POST')progress.unshift({...body,recorded_at:now});
    return response(progress);
  }
 }
 throw Error('Unmocked upstream: '+method+' '+u.hostname+u.pathname);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
async function request(action,data={}){
 const r=await handler(new Request(target+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(),action,id:taskId,...data})}));
 return {status:r.status,...await r.json()};
}
let count=0;async function check(name,fn){await fn();count++;console.log('PASS',name);}
await check('P03 P04 default flags deny API',async()=>{for(const a of ['v7_report_history','v7_event_history','v7_readiness','v7_review_evidence'])assert.equal((await request(a)).status,403);assert.equal(writes.length,0);});
env.OHCC_V7_REPORTS_ENABLED='true';
await check('failed cloud read retains durable notice without send',async()=>{cloudDown=true;const x=await request('monitor_scan',{approved:true});assert.equal(x.ok,true);assert.equal(x.v7ReportFailures,1);assert.equal(queued.length,1);assert.ok(writes.includes("rpc/ohcc_v7_defer_stop"));assert.equal(sent.length,0);cloudDown=false;});
await check('subsequent monitor restores both pages and sends report',async()=>{const x=await request('monitor_scan',{approved:true});assert.equal(x.ok,true);assert.equal(x.delivered,1);assert.equal(stored.size,2);assert.equal(reports[0].delivery,'SENT');assert.equal(queued.length,0);assert.equal(sent.length,1);assert.match(sent[0].text,/Снимок GitHub после остановки/);assert.doesNotMatch(JSON.stringify(reports),/synthetic-secret/);});
await check('repeat monitor does not send duplicate',async()=>{await request('monitor_scan',{approved:true});assert.equal(sent.length,1);assert.equal(claimCalls,1);});
await check('ambiguous Telegram send does not retry',async()=>{const second={...notice,id:'11111111-2222-4333-8444-555555555556'};queued.push({notice:second});poison=true;await request('monitor_scan',{approved:true});assert.equal(reports[1].delivery,'UNCERTAIN');await request('monitor_scan',{approved:true});assert.equal(sent.length,2);assert.equal(claimCalls,2);poison=false;});
await check('report and event API return durable history',async()=>{const h=await request('v7_report_history'),e=await request('v7_event_history');assert.equal(h.reports.length,2);assert.equal(e.events.length,2);assert.equal((await request('v7_report_history',{offset:-1})).status,400);});
env.OHCC_V7_READINESS_ENABLED='true';
await check('P04 developer PASS cannot authorize publication',async()=>{const x=await request('v7_readiness');assert.equal(x.ok,true);assert.equal(x.percent,null);assert.equal(x.passed,0);assert.equal(x.publicationReady,false);});
const planHash=hash(JSON.stringify(plan));
report.plan_hash=planHash;report.version='7.0.0';
await check('P04 rejects mismatched plan approval',async()=>{assert.equal((await request('v7_approve_plan',{approved:true,head,planHash:'0'.repeat(64)})).status,400);assert.equal(approvals.length,0);});
await check('P04 exact plan approved but no criteria accepted',async()=>{const x=await request('v7_approve_plan',{approved:true,head,planHash});assert.equal(x.percent,0);assert.equal(x.planApproved,true);assert.equal(x.passed,0);});
let preview;
await check('P04 evidence digest computed from exact artifact bytes',async()=>{preview=await request('v7_evidence_preview',{criterionId:'F1'});assert.equal(preview.ok,true);assert.equal(preview.digest,hash(proof));});
const decision={criterionId:'F1',status:'PASS',head,build:head,planHash,path:'qa.txt',digest:hash(proof),approved:true,independentAttested:true};
await check('P04 rejects fake digest and unconfirmed independent review',async()=>{for(const b of [{...decision,digest:'0'.repeat(64)},{...decision,independentAttested:false}])assert.equal((await request('v7_review_evidence',b)).status,400);assert.equal(reviews.length,0);});
await check('P04 one review accepted but publication locked',async()=>{const x=await request('v7_review_evidence',decision);assert.equal(x.passed,1);assert.equal(x.percent,33);assert.equal(x.releaseAuthorized,false);assert.equal(x.publicationReady,false);});
await check('P04 progress persists and regression reopens criterion',async()=>{await request('v7_record_progress',{approved:true,head,planHash});assert.equal(progress[0].snapshot.percent,33);report.results[0].status='FAIL';const x=await request('v7_readiness');assert.equal(x.passed,0);assert.equal(x.rows[0].state,'FAIL');assert.equal(x.delta,-33);});
await check('P04 review cannot accept developer FAIL',async()=>assert.equal((await request('v7_review_evidence',decision)).status,400));
report.results[0].status='PASS';
await check('P03 stop report verified through owner-attested QA',async()=>{const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));assert.equal(x.report.verification.qa.state,'PASSED');});
await check('P03 reviewed FAIL blocks verification',async()=>{reviews[0].status='FAIL';const x=await request('v7_stop_report');assert.equal(x.report.verification.qa.state,'FAILED');assert.equal(x.report.verification.state,'UNVERIFIED');reviews[0].status='PASS';});
await check('P03 contradictory reviews are rejected',async()=>{reviews.unshift({...reviews[0],review_id:'dup',status:'FAIL'});const x=await request('v7_stop_report');assert.equal(x.report.verification.qa.state,'CONTRADICTORY');reviews.shift();});
await check('P03 digest that does not match the file is rejected',async()=>{const saved=reviews[0].evidence_hash;reviews[0].evidence_hash='9'.repeat(64);const x=await request('v7_stop_report');assert.ok(x.report.verification.qa.reasons.some(r=>r.code==='QA_DIGEST_UNVERIFIED'),JSON.stringify(x.report.verification));reviews[0].evidence_hash=saved;});
await check('P03 review outside the stage is rejected',async()=>{reviews.unshift({...reviews[0],review_id:'out',criterion_id:'R1'});const x=await request('v7_stop_report');assert.ok(x.report.verification.qa.reasons.some(r=>r.code==='QA_CRITERION_MISMATCH'));reviews.shift();});
await check('P03 version must come from the tested commit bytes',async()=>{report.version='9.9.9';const x=await request('v7_stop_report');assert.ok(x.report.verification.identity.reasons.some(r=>r.code==='VERSION_UNVERIFIED'),JSON.stringify(x.report.verification));report.version='7.0.0';});
await check('P03 monitor report carries the QA state',async()=>{assert.ok(reports[0].report.verification.qa&&['PASSED','FAILED','MISSING','CONTRADICTORY','UNVERIFIED'].includes(reports[0].report.verification.qa.state));});
console.log(JSON.stringify({passed:count,scope:'actual handler; all upstreams and persistence simulated; no production writes'}));
