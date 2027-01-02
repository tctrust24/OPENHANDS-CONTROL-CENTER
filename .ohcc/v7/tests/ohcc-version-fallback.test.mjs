import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHmac,createHash,randomUUID} from 'node:crypto';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32),head='b'.repeat(40),stopId='11111111-2222-4333-8444-555555555555';
const now=new Date().toISOString(),earlier=new Date(Date.now()-10000).toISOString();
const repo='tctrust24/OPENHANDS-CONTROL-CENTER';
let packageAvailable=true, packageVersion='7.0.0', manifest={schema:'ohcc.version.v1',project:repo,version:'7.0.0',buildPolicy:'testedCommit'}, manifestAvailable=true;
const task={id:taskId,selected_repository:'tctrust24/Test',selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED'};
const notice={id:stopId,task_id:taskId,repository:'tctrust24/Test',branch:'main',execution:'FINISHED',sandbox:'PAUSED',detected_at:now,is_test:false,delivery:'CLAIMED'};
let plan={schema:'ohcc.plan.v1',criteria:[{id:'F1',stage:'one',kind:'function'},{id:'Q1',stage:'qa',kind:'independent'},{id:'R1',stage:'release',kind:'release'}]};
const proof='proof from isolated QA';
let developerAnswer='Результат тестирования; token: synthetic-secret',answerId='e1';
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
   return response({items:[{id:answerId,kind:'MessageEvent',source:'agent',timestamp:earlier,message:{content:developerAnswer}}],next_page_id:'second'});
  }
 }
 if(u.hostname==='api.github.com'&&method==='GET'){
  if(u.pathname.includes('/branches/'))return response({commit:{sha:head}});
  if(u.pathname.endsWith('/contents/.ohcc/plan.json'))return response(artifact(JSON.stringify(plan)));
  if(u.pathname.endsWith('/contents/.ohcc/report.json'))return response(artifact(JSON.stringify(report)));
  if(u.pathname.endsWith('/contents/qa.txt'))return response(artifact(proof));
  if(u.pathname.endsWith('/contents/package.json'))return packageAvailable?response(artifact(JSON.stringify({version:packageVersion}))):Response.json({},{status:404});
  if(u.pathname.endsWith('/contents/.ohcc/version.json'))return manifestAvailable?response(artifact(JSON.stringify(manifest))):Response.json({},{status:404});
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
    for(const e of body.p_events){assert.equal(e.taskId,taskId);if(stored.has(e.id))assert.deepEqual(e,stored.get(e.id),'durable event conflict on replay');stored.set(e.id,e);}
    checkpoint=body.p_next;return response(null);
   case 'ohcc_v7_stop_reports':
    if(method==='POST'&&!reports.some(r=>r.stop_event_id===body.stop_event_id))reports.push({...body,delivery:'PENDING',created_at:now});
    return response(u.searchParams.has("stop_event_id")?reports.filter(r=>"eq."+r.stop_event_id===u.searchParams.get("stop_event_id")):reports);
   case 'rpc/ohcc_v7_claim_report':{
    claimCalls++;const r=reports.find(r=>r.stop_event_id===body.p_stop&&r.delivery==='PENDING');if(!r)return response([]);
    r.delivery='SENDING';r.attempt_id=randomUUID();r.claimed_at=now;r.claim_count=(r.claim_count??0)+1;return response([r]);}
   case 'rpc/ohcc_v7_finish_report':{
    // Compare-and-set on the attempt id: a stale worker cannot close the reservation.
    const r=reports.find(r=>r.stop_event_id===body.p_stop&&r.delivery==='SENDING'&&r.attempt_id===body.p_attempt);
    if(!r)return response(false);r.delivery=body.p_state;r.attempt_id=null;r.claimed_at=null;r.delivery_error=body.p_error??null;
    queued=queued.filter(q=>q.notice.id!==body.p_stop);return response(true);}
   case 'rpc/ohcc_v7_reconcile_sending':{
    const r=reports.find(r=>r.stop_event_id===body.p_stop);
    if(!r)return response({ok:false,state:'MISSING'});
    if(r.delivery!=='SENDING')return response({ok:false,state:r.delivery});
    if(body.p_attempt!==r.attempt_id)return Response.json({message:'stale attempt'},{status:400});
    if(body.p_decision==='RETRY'&&body.p_absent!==true)return Response.json({message:'absence required'},{status:400});
    if(body.p_decision==='RETRY'&&Date.parse(r.claimed_at??'')>Date.now()-900000)return Response.json({message:'lease active'},{status:400});
    r.delivery=body.p_decision==='CONFIRM_SENT'?'SENT':body.p_decision==='ABANDON'?'UNCERTAIN':'PENDING';r.attempt_id=null;r.claimed_at=null;
    if(r.delivery!=='PENDING')queued=queued.filter(q=>q.notice.id!==body.p_stop);
    return response({ok:true,state:r.delivery});}
   case 'ohcc_v7_stop_queue':return response(queued.map(q=>({stop_event_id:q.notice.id,created_at:now})));
   case 'ohcc_v7_events':return response([...stored.values()].map(e=>({event_id:e.id,occurred_at:e.at,payload:e})));
   case 'ohcc_v7_approved_plans':
    if(method==='POST')approvals.push(body);
    return response(approvals);
   case 'ohcc_v7_evidence_reviews':
    if(method==='POST'&&!reviews.some(r=>['project_key','branch','build_sha','plan_hash','criterion_id','evidence_path','evidence_hash','status','owner_id'].every(k=>r[k]===body[k])))reviews.unshift({...body,review_id:String(reviews.length),reviewed_at:now});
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
let planHash=hash(JSON.stringify(plan));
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
await check('P03 unknown criterion review is rejected',async()=>{reviews.unshift({...reviews[0],review_id:'out',criterion_id:'UNKNOWN'});const x=await request('v7_stop_report');assert.ok(x.report.verification.qa.reasons.some(r=>r.code==='QA_CRITERION_MISMATCH'));reviews.shift();});
await check('P03 version must come from the tested commit bytes',async()=>{report.version='9.9.9';const x=await request('v7_stop_report');assert.ok(x.report.verification.identity.reasons.some(r=>r.code==='VERSION_UNVERIFIED'),JSON.stringify(x.report.verification));report.version='7.0.0';});
await check('P03 monitor report carries the QA state',async()=>{assert.ok(reports[0].report.verification.qa&&['PASSED','FAILED','MISSING','CONTRADICTORY','UNVERIFIED'].includes(reports[0].report.verification.qa.state));});
console.log(JSON.stringify({passed:count,scope:'actual handler; all upstreams and persistence simulated; no production writes'}));

// Independent controller cases on the actual candidate handler, not a copied implementation.
let controllerFailures=0,controllerPasses=0;
async function controllerCase(name,fn){try{await fn();controllerPasses++;console.log('CONTROLLER PASS',name);}catch(e){controllerFailures++;console.log('CONTROLLER FAIL',name,String(e.message));}}
await controllerCase('E07 long answer preserves tail and redacts credentials',async()=>{
 answerId='e3';developerAnswer='Начало '+ 'Ж'.repeat(22000)+' token: synthetic-tail-secret '+ 'КОНЕЦ_ОТВЕТА';
 const x=await request('v7_stop_report');
 assert.equal(x.status,200);assert.ok(x.report.raw.includes('КОНЕЦ_ОТВЕТА'));assert.ok(x.report.raw.length>22000);assert.doesNotMatch(x.report.raw,/synthetic-tail-secret/);
 assert.equal(x.report.sourceTruncated,false);assert.equal(x.report.rawSha256,hash(x.report.raw));
 assert.ok(x.report.redactions.some(r=>r.name==='assignment'));
});
await controllerCase('E07 monitor stores and sends full redacted answer with panel parity',async()=>{
 const third={...notice,id:'11111111-2222-4333-8444-555555555557'};queued.push({notice:third});
 const previous=structuredClone(stored.get('e1'));const start=sent.length;await request('monitor_scan',{approved:true});assert.deepEqual(stored.get('e1'),previous);
 const latest=reports.find(r=>r.stop_event_id===third.id);
 assert.ok(latest?.report.raw.includes('КОНЕЦ_ОТВЕТА'));assert.equal(latest.report.rawSha256,hash(latest.report.raw));
 assert.ok(latest.report.redactions.some(r=>r.name==='assignment'));
 const text=sent.slice(start).map(x=>x.text.replace(/^Отчёт \d+\/\d+\n/, '')).join('');
 assert.ok(text.includes('КОНЕЦ_ОТВЕТА'));assert.doesNotMatch(text,/synthetic-tail-secret/);
 const history=await request('v7_report_history');assert.ok(history.reports.some(r=>r.report.raw===latest.report.raw));
});
await controllerCase('E07 explicit cap and safe tail marker',async()=>{
 answerId='e4';developerAnswer='Я'.repeat(200100)+' token: synthetic-tail-secret';
 const x=await request('v7_stop_report');
 // Two contracts at once: the stored answer is complete, the bounded view is the 200k one.
 assert.ok(x.report.raw.length>200000,'the stored answer keeps all received characters, not the 200k view');
 assert.equal(x.report.raw.slice(0,199000),'Я'.repeat(199000),'the stored answer is not cut anywhere before the secret');
 assert.equal(x.report.sourceTruncated,false,'the source itself was not truncated');
 assert.equal(x.report.rawBounded.truncated,true);
 assert.ok(x.report.rawBounded.text.length<=200000,'the bounded view honours the 200k limit');
 assert.match(x.report.rawBounded.text,/сжатое представление/);
 assert.equal(x.report.rawBounded.sha256,hash(x.report.rawBounded.text));
 assert.ok(x.panel.some(p=>p.key==='rawBounded'&&p.value===x.report.rawBounded.text),'the panel shows the same bounded view');
 assert.doesNotMatch(x.report.raw,/synthetic-tail-secret/);
 assert.doesNotMatch(x.report.rawBounded.text,/synthetic-tail-secret/);
});
await controllerCase('F08 conflicting PASS/FAIL cannot be counted as accepted',async()=>{
 reviews.push({...reviews[0],review_id:'old-fail',status:'FAIL'});
 try{const x=await request('v7_readiness');assert.equal(x.passed,0);assert.notEqual(x.rows[0].state,'PASS');}
 finally{reviews.pop();}
});
await controllerCase('D08 independently reviewed other valid stage does not invalidate current stage',async()=>{
 reviews.push({...reviews[0],review_id:'other-stage',criterion_id:'Q1'});
 try{const x=await request('v7_stop_report');assert.equal(x.report.verification.qa.state,'PASSED');}
 finally{reviews.pop();}
});
await controllerCase('D08 complete 109-criterion stage verifies without hidden 50-row cutoff',async()=>{
 const oldCriteria=plan.criteria,oldResults=report.results,oldHash=planHash,oldReviews=[...reviews],oldApprovals=[...approvals];
 try{
 plan.criteria=Array.from({length:109},(_,i)=>({id:'F'+(i+1),stage:'one',kind:'function'}));
 planHash=hash(JSON.stringify(plan));report.plan_hash=planHash;report.results=plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}));
 approvals.splice(0,approvals.length,{plan_hash:planHash});
 reviews.splice(0,reviews.length,...plan.criteria.map((c,i)=>({...oldReviews[0],criterion_id:c.id,review_id:'r'+i,status:'PASS'})));
 const x=await request('v7_stop_report');
 assert.equal(x.report.verification.qa.reviewed,109);assert.equal(x.report.verification.state,'VERIFIED');
 }finally{plan.criteria=oldCriteria;report.results=oldResults;planHash=oldHash;report.plan_hash=oldHash;reviews.splice(0,reviews.length,...oldReviews);approvals.splice(0,approvals.length,...oldApprovals);}
});
await controllerCase('F08 server row ceiling never gives a false PASS',async()=>{
 const original=[...reviews];
 try{
 reviews.splice(0,reviews.length,...Array.from({length:1000},(_,i)=>({...original[0],review_id:'cap'+i,status:'PASS'})));
 const x=await request('v7_readiness');assert.ok(x.status===400||x.passed===0);
 const y=await request('v7_stop_report');assert.notEqual(y.report.verification.state,'VERIFIED');
 }finally{reviews.splice(0,reviews.length,...original);}
});
console.log(JSON.stringify({controllerPasses,controllerFailures,scope:'actual handler via Node shim, upstreams simulated'}));
if(controllerFailures)process.exitCode=1;

// Owner reconciliation over the actual handler API.
let fencePasses=0,fenceFailures=0;
async function fence(name,fn){try{await fn();fencePasses++;console.log('FENCE PASS',name);}catch(e){fenceFailures++;console.log('FENCE FAIL',name,String(e.message));}}
await fence('queue list exposes taskId attemptId and lease state',async()=>{
 const x=await request('v7_reconcile_queue');
 assert.equal(x.ok,true);assert.equal(x.requiresOwnerDecision,false);assert.deepEqual(x.sending,[]);
});
// A crashed worker leaves a reserved row behind; it is seeded directly.
const liveReservation={task_id:taskId,stop_event_id:'11111111-2222-4333-8444-555555555558',report:{schema:'ohcc.report.v1'},delivery:'SENDING',attempt_id:randomUUID(),claimed_at:now,claim_count:1};
reports.push(liveReservation);
await fence('fresh SENDING cannot be retried from the API',async()=>{
 const second={id:liveReservation.stop_event_id};
 const live=reports.find(r=>r.stop_event_id===second.id&&r.delivery==='SENDING');
 assert.ok(live?.attempt_id,'no live reservation');
 const list=await request('v7_reconcile_queue');
 const row=list.sending.find(x=>x.stopEventId===second.id);
 assert.equal(row.taskId,taskId);assert.equal(row.attemptId,live.attempt_id);assert.equal(row.leaseActive,true);
 const blind=await request('v7_reconcile_queue',{stopEventId:second.id,decision:'RETRY',attemptId:live.attempt_id,absentFromChat:true,workerDead:true,ownerAttested:true});
 assert.equal(blind.status,400);
 assert.equal(reports.find(r=>r.stop_event_id===second.id).delivery,'SENDING');
});
await fence('stale attempt id is refused by the API',async()=>{
 const row=reports.find(r=>r.delivery==='SENDING');
 const x=await request('v7_reconcile_queue',{stopEventId:row.stop_event_id,decision:'CONFIRM_SENT',attemptId:randomUUID(),ownerAttested:true});
 assert.equal(x.status,400);
});
await fence('owner confirm closes the reservation and reports ok',async()=>{
 const row=reports.find(r=>r.delivery==='SENDING');
 const x=await request('v7_reconcile_queue',{stopEventId:row.stop_event_id,decision:'CONFIRM_SENT',attemptId:row.attempt_id,ownerAttested:true});
 assert.equal(x.ok,true);assert.equal(x.result.state,'SENT');assert.match(x.message,/подтверждена/);
 assert.equal(reports.find(r=>r.stop_event_id===row.stop_event_id).delivery,'SENT');
});
await fence('decision on a closed report returns ok false',async()=>{
 const row=reports.find(r=>r.delivery==='SENT');
 const x=await request('v7_reconcile_queue',{stopEventId:row.stop_event_id,decision:'CONFIRM_SENT',attemptId:randomUUID(),ownerAttested:true});
 assert.equal(x.ok,false);assert.equal(x.result.state,'SENT');assert.match(x.message,/не применено/);
});
await fence('missing stop id and missing attestation are refused',async()=>{
 assert.equal((await request('v7_reconcile_queue',{decision:'CONFIRM_SENT'})).status,400);
 const row=reports.find(r=>r.delivery==='SENT');
 assert.equal((await request('v7_reconcile_queue',{stopEventId:row.stop_event_id,decision:'CONFIRM_SENT',attemptId:randomUUID()})).status,400);
});
console.log(JSON.stringify({fencePasses,fenceFailures}));if(fenceFailures)process.exitCode=1;

let manifestPass=0,manifestFail=0;
async function manifestCase(name,fn){try{await fn();manifestPass++;console.log('MANIFEST PASS',name)}catch(e){manifestFail++;console.log('MANIFEST FAIL',name,e.message)}}
async function identityVersion(expected){const x=await request('v7_stop_report');assert.equal(x.status,200);assert.equal(x.report.verification.identity.reasons.some(r=>['VERSION_UNVERIFIED','VERSION_MISSING'].includes(r.code)),!expected,JSON.stringify(x.report.verification.identity));}
task.selected_repository=repo;notice.repository=repo;
plan=JSON.parse(await readFile(new URL('../../plan.json',import.meta.url),'utf8'));
planHash=hash(JSON.stringify(plan));report.plan_hash=planHash;report.results=plan.criteria.map(c=>({id:c.id,status:'OPEN',evidence:'qa.txt'}));report.stage='P01';
await manifestCase('CC7 readiness retains full approved denominator',async()=>{const x=await request('v7_readiness');assert.equal(x.status,200);assert.equal(x.total,109);assert.equal(x.rows[0].requirement,plan.criteria[0].requirement);assert.equal(x.passed,0);assert.equal(x.publicationReady,false);});
await manifestCase('CC7 short plan cannot be approved by owner',async()=>{const old=plan.criteria;try{plan.criteria=old.slice(0,3);const count=approvals.length;const x=await request('v7_approve_plan',{approved:true,head,planHash:hash(JSON.stringify(plan))});assert.equal(x.status,400);assert.equal(approvals.length,count);}finally{plan.criteria=old;}});
await manifestCase('CC7 readiness refuses mismatched build version and foreign stage',async()=>{const old=report.version;try{report.version='99.0.0';assert.equal((await request('v7_readiness')).state,'NO_CURRENT_REPORT');report.version=old;report.stage='FAKE';assert.equal((await request('v7_readiness')).state,'NO_CURRENT_REPORT');}finally{report.version=old;report.stage='P01';}});
await manifestCase('CC7 publication requires P09 and full integration evidence',async()=>{
 const savedReviews=reviews.slice(),savedApprovals=approvals.slice(),savedResults=report.results;
 try{
  approvals.splice(0,approvals.length,{plan_hash:planHash});
  report.results=plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}));
  reviews.splice(0,reviews.length,...plan.criteria.map((c,i)=>({criterion_id:c.id,evidence_path:'qa.txt',evidence_hash:hash(proof),status:'PASS',owner_id:'123',independently_attested:true,review_id:String(i)})));
  let x=await request('v7_readiness');assert.equal(x.passed,109);assert.equal(x.publicationReady,false);assert.ok(x.publication.reasons.some(r=>r.code==='CC7_FINAL_INTEGRATION_MISSING'));
  report.stage='P09';x=await request('v7_readiness');assert.equal(x.passed,109);assert.equal(x.publicationReady,true);assert.equal(x.releaseAuthorized,false);
  const stop=await request('v7_stop_report');assert.equal(stop.report.verification.qa.state,'PASSED',JSON.stringify(stop.report.verification));assert.equal(stop.report.verification.qa.reviewed,109);
  reviews.pop();x=await request('v7_readiness');assert.equal(x.passed,108);assert.equal(x.publicationReady,false);
  assert.notEqual((await request('v7_stop_report')).report.verification.qa.state,'PASSED');
 }finally{reviews.splice(0,reviews.length,...savedReviews);approvals.splice(0,approvals.length,...savedApprovals);report.results=savedResults;report.stage='P01';}
});
packageAvailable=false;
await manifestCase('OHCC dedicated manifest at exact tested commit verifies',()=>identityVersion(true));
manifest.project='owner/foreign';
await manifestCase('wrong project cannot verify',()=>identityVersion(false));
manifest.project=repo;manifest.version='7.0.1';
await manifestCase('wrong declared version cannot verify',()=>identityVersion(false));
manifest.version='7.0.0';manifestAvailable=false;
await manifestCase('missing manifest cannot verify',()=>identityVersion(false));
manifestAvailable=true;packageAvailable=true;packageVersion='7.0.1';
await manifestCase('existing mismatched package version cannot fall back',()=>identityVersion(false));
packageVersion='7.0.0';manifest.version='9.0.0';
await manifestCase('existing package version remains authoritative',()=>identityVersion(true));
console.log(JSON.stringify({manifestPass,manifestFail}));if(manifestFail)process.exitCode=1;
