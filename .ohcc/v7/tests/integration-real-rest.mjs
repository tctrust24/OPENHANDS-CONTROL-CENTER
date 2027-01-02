import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32),head='b'.repeat(40),head2='d'.repeat(40),stopId='11111111-2222-4333-8444-555555555555';
const now=new Date().toISOString(),earlier=new Date(Date.now()-10000).toISOString();
const repo='tctrust24/Test';
const task={id:taskId,selected_repository:repo,selected_branch:'main',created_by_user_id:'owner-777',status:'FINISHED',sandbox_status:'PAUSED'};
const notice={id:stopId,task_id:taskId,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED',detected_at:now,is_test:false,delivery:'CLAIMED'};
const plan={schema:'ohcc.plan.v1',criteria:[{id:'F1',stage:'one',kind:'function'},{id:'V1',stage:'qa',kind:'visual'},{id:'Q1',stage:'qa',kind:'independent'},{id:'R1',stage:'release',kind:'release'}]};
const proof='proof from isolated QA';
let report={schema:'ohcc.report.v1',tested_commit:head,stage:'one',summary:'Отчёт разработчика',plan_hash:'0'.repeat(64),version:'7.0.0',results:plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}))};
const artifact=(s)=>({type:'file',encoding:'base64',size:Buffer.byteLength(s),content:Buffer.from(s).toString('base64')});
const hash=s=>createHash('sha256').update(s).digest('hex');
const planHash=hash(JSON.stringify(plan));
let commitKnown=true,compareOk=false;
let cloudDown=false, poison=false, sent=[], writes=[];
const root='http://127.0.0.1:3000', local='http://127.0.0.1:8000';
const upstreamFetch=globalThis.fetch.bind(globalThis);
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'true'};
for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
const response=x=>Response.json(x);
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET',body=opts.body?JSON.parse(opts.body):null;
 if(u.origin===local)return upstreamFetch(input,opts);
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
  if(/\/commits\/[0-9a-f]{40}$/.test(u.pathname)){const sha=u.pathname.split('/').pop();if(commitKnown&&(sha===head||sha===head2))return response({sha});return Response.json({}, {status:404});}
  if(u.pathname.includes('/compare/'))return compareOk?response({status:'ahead',total_commits:1,files:[{filename:'.ohcc/report.json'}]}):Response.json({}, {status:404});
  return Response.json({}, {status:404});
 }
 if(u.hostname==='api.telegram.org'&&method==='POST'&&u.pathname.endsWith('/sendMessage')){
  sent.push(body);if(poison)throw Error('synthetic timeout');return response({ok:true,result:{message_id:sent.length}});
 }
 if(u.origin===target&&u.pathname.startsWith('/rest/v1/')){
  const table=u.pathname.slice('/rest/v1/'.length);
  if(method!=='GET')writes.push(table);
  if(table==='ohcc_monitor_config')return response([{last_scan:now,scanned:1}]);
  if(['ohcc_preferences','ohcc_catalog','ohcc_direct_policy','ohcc_operations'].includes(table))return response([]);
  if(table.startsWith('ohcc_v7_')||table.startsWith('rpc/ohcc_v7_')||table==='ohcc_notifications'){
   const headers=new Headers(opts.headers);headers.delete('authorization');headers.delete('apikey');
   const r=await upstreamFetch(root+'/'+table+u.search,{...opts,headers});
   if(!r.ok)console.error('REST',table,r.status,await r.clone().text());
   return r;
  }
 }
 throw Error('Forbidden upstream: '+method+' '+u.hostname+u.pathname);
};
const serve=Deno.serve.bind(Deno);
Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8000},fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
async function request(action,data={}){
 const r=await upstreamFetch(local+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(),action,id:taskId,...data})});
 return {status:r.status,...await r.json()};
}
async function records(path,method='GET',body){
 const r=await upstreamFetch(root+'/'+path,{method,headers:{'content-type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
 assert.ok(r.ok,await r.clone().text());return r.status===204?null:await r.json();
}
let count=0;async function check(name,fn){await fn();count++;console.log('PASS',name);}
try{
 await check('actual Deno HTTP health and auth',async()=>{assert.equal((await (await upstreamFetch(local+'/health')).json()).ok,true);assert.equal((await upstreamFetch(local+'/',{method:'POST',body:'{"action":"v7_catalog"}'})).status,401);});
 await check('feature flags default off',async()=>{for(const a of ['v7_catalog','v7_report_history','v7_event_history','v7_readiness'])assert.equal((await request(a)).status,403);assert.equal(writes.length,0);});
 Deno.env.set('OHCC_V7_CATALOG_ENABLED','true');
 await check('P02 REST persists verified preference and rejects update without consent',async()=>{
   const p={projectKey:repo.toLowerCase(),taskId,priority:100};
   assert.equal((await request('v7_catalog_select',p)).status,403);
   const selected=await request('v7_catalog_select',{...p,approved:true});assert.equal(selected.ok,true,JSON.stringify(selected));
   const rows=await records('ohcc_v7_project_preferences');assert.equal(rows.length,1);assert.equal(rows[0].verified_head,head);assert.equal(rows[0].priority,100);
   const x=await request('v7_catalog');assert.equal(x.projects[0].primaryId,taskId);assert.equal(x.projects[0].priority,100);
 });
 Deno.env.set('OHCC_V7_REPORTS_ENABLED','true');
 await check('P03 failed cloud read durably defers queue',async()=>{cloudDown=true;const x=await request('monitor_scan',{approved:true});assert.equal(x.ok,true,JSON.stringify(x));assert.equal(x.v7ReportFailures,1);const q=await records('ohcc_v7_stop_queue');assert.equal(q.length,1);assert.equal(q[0].attempts,1);assert.equal(sent.length,0);cloudDown=false;});
 await check('P03 real REST recovery and one simulated Telegram delivery',async()=>{await new Promise(r=>setTimeout(r,31000));const x=await request('monitor_scan',{approved:true});assert.equal(x.delivered,1,JSON.stringify(x));assert.equal((await records('ohcc_v7_events')).length,2);const reports=await records('ohcc_v7_stop_reports');assert.equal(reports[0].delivery,'SENT');assert.equal((await records('ohcc_v7_stop_queue')).length,0);assert.equal(sent.length,1);assert.doesNotMatch(JSON.stringify(reports),/synthetic-secret/);});
 await check('P03 duplicate scan and REST history',async()=>{await request('monitor_scan',{approved:true});assert.equal(sent.length,1);assert.equal((await request('v7_event_history')).events.length,2);assert.equal((await request('v7_report_history')).reports.length,1);assert.equal((await request('v7_report_history',{offset:-1})).status,400);});
 await check('P03 stored report stays visible but unverified before plan approval',async()=>{const h=await request('v7_report_history');const v=h.reports[0].report.verification;assert.equal(v.state,'UNVERIFIED');assert.ok(v.reasons.some(r=>r.code==='PLAN_NOT_APPROVED'),JSON.stringify(v));assert.doesNotMatch(JSON.stringify(h),/synthetic-secret/);});
 await check('P03 monitor report keeps its own plan hash (no substitution)',async()=>{const h=await request('v7_report_history');const r=h.reports[0].report;assert.equal(r.verification.state,'UNVERIFIED');assert.equal(r.planHash,'0'.repeat(64),'report hash must not be replaced by the approved one');const ids=r.verification.reasons.map(x=>x.code);assert.ok(ids.includes('PLAN_HASH_MISMATCH'),JSON.stringify(ids));assert.ok(ids.includes('QA_UNVERIFIED')||ids.includes('QA_MISSING'),JSON.stringify(ids));assert.equal(r.verification.qa.state,'MISSING');});
 report.plan_hash=planHash;
 Deno.env.set('OHCC_V7_READINESS_ENABLED','true');
 await check('P04 no unapproved denominator',async()=>{const x=await request('v7_readiness');assert.equal(x.percent,null);assert.equal(x.passed,0);assert.equal(x.publicationReady,false);assert.equal(x.publication.state,'DENIED');});
 await check('P04 reject wrong plan and persist real approval',async()=>{assert.equal((await request('v7_approve_plan',{approved:true,head,planHash:'0'.repeat(64)})).status,400);const x=await request('v7_approve_plan',{approved:true,head,planHash});assert.equal(x.percent,0);assert.equal((await records('ohcc_v7_approved_plans')).length,1);});
 const decision={criterionId:'F1',status:'PASS',head,build:head,planHash,path:'qa.txt',digest:hash(proof),approved:true,independentAttested:true};
 await check('P04 proof hash and independent review authorization',async()=>{const p=await request('v7_evidence_preview',{criterionId:'F1'});assert.equal(p.digest,hash(proof));for(const b of [{...decision,digest:'0'.repeat(64)},{...decision,independentAttested:false}])assert.equal((await request('v7_review_evidence',b)).status,400);assert.equal((await records('ohcc_v7_evidence_reviews')).length,0);const x=await request('v7_review_evidence',decision);assert.equal(x.passed,1);assert.equal(x.publicationReady,false);assert.equal((await records('ohcc_v7_evidence_reviews')).length,1);});
 await check('P04 concurrent exact owner review retries are idempotent over PostgreSQL',async()=>{const replies=await Promise.all(Array.from({length:5},()=>request('v7_review_evidence',decision)));assert.ok(replies.every(x=>x.ok&&x.passed===1),JSON.stringify(replies));assert.equal((await records('ohcc_v7_evidence_reviews')).length,1);});
 await check('P04 persistent progress and regression',async()=>{assert.equal((await request('v7_record_progress',{approved:true,head,planHash})).ok,true);const p=await records('ohcc_v7_progress');assert.equal(p[0].snapshot.percent,25);report.results[0].status='FAIL';const x=await request('v7_readiness');assert.equal(x.passed,0);assert.equal(x.delta,-25);const stop=await request('v7_stop_report');assert.equal(stop.report.verification.state,'UNVERIFIED');assert.ok(stop.report.verification.qa.reasons.some(r=>r.code==='QA_REPORT_CONFLICT'));report.results[0].status='PASS';});
 await check('P03 verified binding and panel/text parity over real REST',async()=>{const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));assert.ok(Array.isArray(x.panel)&&x.panel.length>=15);assert.equal(x.text,['Отчёт разработчика',...x.panel.map(p=>p.label+': '+p.value)].join('\n'));assert.ok(x.text.includes('привязка подтверждена, QA подтверждена'),x.text.split('\n').find(l=>l.startsWith('Проверка привязки')));assert.doesNotMatch(x.text,/synthetic-secret/);assert.equal(x.report.independentlyVerified,false);});
 await check('P03 missing report hash is never substituted over REST',async()=>{const saved=report.plan_hash;delete report.plan_hash;const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'UNVERIFIED');assert.ok(x.report.verification.reasons.some(r=>r.code==='PLAN_HASH_MISSING'),JSON.stringify(x.report.verification));report.plan_hash=saved;});
 await check('P03 wrong report hash is rejected over REST',async()=>{const saved=report.plan_hash;report.plan_hash='1'.repeat(64);const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'UNVERIFIED');assert.ok(x.report.verification.reasons.some(r=>r.code==='PLAN_HASH_MISMATCH'));report.plan_hash=saved;});
 await check('P03 fabricated commit is rejected over REST',async()=>{commitKnown=false;const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'UNVERIFIED');assert.ok(x.report.verification.identity.reasons.some(r=>r.code==='COMMIT_UNVERIFIED'),JSON.stringify(x.report.verification));commitKnown=true;});
 await check('P03 stale build is rejected over REST',async()=>{const saved=report.tested_commit;report.tested_commit=head2;compareOk=true;const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'UNVERIFIED');assert.notEqual(x.report.verification.qa.state,'PASSED');assert.equal(x.report.verification.identity.state,'VERIFIED',JSON.stringify(x.report.verification));report.tested_commit=saved;compareOk=false;});
 await check('P03 verified state is restored after the evidence is corrected',async()=>{const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));});
 await check('P03 version must match the build manifest at the tested commit',async()=>{const saved=report.version;report.version='9.9.9';const x=await request('v7_stop_report');assert.ok(x.report.verification.identity.reasons.some(r=>r.code==='VERSION_UNVERIFIED'),JSON.stringify(x.report.verification));assert.equal(x.report.verification.state,'UNVERIFIED');report.version=saved;});
 await check('P03 malformed plan stage criteria are rejected over REST',async()=>{const saved=plan.criteria;try{plan.criteria=[saved[0],{...saved[0]}];const dup=await request('v7_readiness');assert.equal(dup.ok,false,JSON.stringify(dup).slice(0,200));plan.criteria=[saved[0],{...saved[0],stage:''}];const empty=await request('v7_readiness');assert.equal(empty.ok,false,JSON.stringify(empty).slice(0,200));}finally{plan.criteria=saved;}});
 await check('P04 F05/F10 publication state and visual tracking over REST',async()=>{const x=await request('v7_readiness');assert.equal(x.visual.tracked,true);assert.deepEqual(x.visual.ids,['V1']);assert.deepEqual(x.visual.unverified,['V1']);assert.equal(x.publication.state,'BLOCKED');assert.ok(x.publication.reasons.some(r=>r.code==='VISUAL_EVIDENCE_UNVERIFIED'),JSON.stringify(x.publication));assert.ok(x.publication.reasons.some(r=>r.code==='CRITERIA_NOT_PASSED'));assert.equal(x.publicationReady,false);});
 await check('P03 verification is restored after the version is corrected',async()=>{const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));});
 // Reviews are append-only for the QA role; the negative rows stay and the state accumulates.
 const approved=(await records('ohcc_v7_approved_plans'))[0];
 const existing=(await records('ohcc_v7_evidence_reviews'))[0];
 const rk={project_key:approved.project_key,branch:approved.branch,plan_hash:approved.plan_hash,owner_id:existing.owner_id};
 await check('P03 review outside the stage is rejected over REST',async()=>{await records('ohcc_v7_evidence_reviews','POST',{...rk,build_sha:head,criterion_id:'F3',evidence_path:'qa.txt',evidence_hash:hash(proof),status:'PASS',independently_attested:true});const x=await request('v7_stop_report');assert.ok(x.report.verification.qa.reasons.some(r=>r.code==='QA_CRITERION_MISMATCH'),JSON.stringify(x.report.verification));assert.equal(x.report.verification.state,'UNVERIFIED');});
 await check('P03 digest that does not match the file is rejected over REST',async()=>{await records('ohcc_v7_evidence_reviews','POST',{...rk,build_sha:head,criterion_id:'F1',evidence_path:'qa.txt',evidence_hash:'9'.repeat(64),status:'PASS',independently_attested:true});const x=await request('v7_stop_report');assert.ok(x.report.verification.qa.reasons.some(r=>r.code==='QA_DIGEST_UNVERIFIED'),JSON.stringify(x.report.verification));});
 await check('P03 direct identical duplicate refused by actual uniqueness constraint',async()=>{const base=(await records('ohcc_v7_evidence_reviews')).find(r=>r.criterion_id==='F1'&&r.status==='PASS'&&r.evidence_hash===hash(proof));const before=(await records('ohcc_v7_evidence_reviews')).length;const res=await upstreamFetch(root+'/ohcc_v7_evidence_reviews',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({project_key:base.project_key,branch:base.branch,build_sha:base.build_sha,plan_hash:base.plan_hash,criterion_id:base.criterion_id,evidence_path:base.evidence_path,evidence_hash:base.evidence_hash,status:base.status,owner_id:base.owner_id,independently_attested:true})});assert.equal(res.status,409);assert.equal((await records('ohcc_v7_evidence_reviews')).length,before);});
 await check('P03 reviewed FAIL makes the QA state contradictory over REST',async()=>{await records('ohcc_v7_evidence_reviews','POST',{...rk,build_sha:head,criterion_id:'F1',evidence_path:'qa.txt',evidence_hash:hash(proof),status:'FAIL',independently_attested:true});const x=await request('v7_stop_report');assert.equal(x.report.verification.qa.state,'CONTRADICTORY',JSON.stringify(x.report.verification));assert.equal(x.report.verification.state,'UNVERIFIED');});
 await check('P03 legacy report stays visible and explicitly unverified',async()=>{await records('ohcc_v7_stop_reports','POST',{task_id:taskId,stop_event_id:'99999999-8888-4777-8666-555555555555',report:{summary:'Старый отчёт',raw:'Старый ответ',delivery:'SENT'},delivery:'SENT'});const h=await request('v7_report_history');const legacy=h.reports.find(r=>String(r.stop_event_id).startsWith('99999999'));assert.ok(legacy,'legacy row must stay visible');assert.equal(legacy.report.summary,'Старый отчёт');assert.equal(legacy.report.verification.state,'UNVERIFIED');assert.equal(legacy.report.verification.reasons[0].code,'LEGACY_REPORT');});
 report.results[0].status='FAIL';
 console.log('OHCC_REAL_REST_PASS '+count);
 const result=await new Deno.Command('node',{args:['.ohcc/v7/tests/integration-browser.test.mjs'],env:{OHCC_LOCAL_API:local},stdout:'inherit',stderr:'inherit'}).output();
 console.log('OHCC_BROWSER_EXIT='+result.code);Deno.exit(result.code);
}catch(e){console.error(e);Deno.exit(1);}
