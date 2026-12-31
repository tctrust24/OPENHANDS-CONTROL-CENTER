import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32),head='b'.repeat(40),head2='d'.repeat(40),stopId='11111111-2222-4333-8444-555555555555';
const now=new Date().toISOString(),earlier=new Date(Date.now()-10000).toISOString();
const repo='tctrust24/Test';
const task={id:taskId,selected_repository:repo,selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED'};
const notice={id:stopId,task_id:taskId,repository:repo,branch:'main',execution:'FINISHED',sandbox:'PAUSED',detected_at:now,is_test:false,delivery:'CLAIMED'};
const plan={schema:'ohcc.plan.v1',criteria:[{id:'F1',stage:'one',kind:'function'},{id:'V1',stage:'qa',kind:'visual'},{id:'Q1',stage:'qa',kind:'independent'},{id:'R1',stage:'release',kind:'release'}]};
const proof='proof from isolated QA';
let report={schema:'ohcc.report.v1',tested_commit:head,stage:'one',summary:'Отчёт разработчика',plan_hash:'0'.repeat(64),version:'7.0.0',results:plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}))};
const artifact=(s)=>({type:'file',encoding:'base64',size:Buffer.byteLength(s),content:Buffer.from(s).toString('base64')});
const hash=s=>createHash('sha256').update(s).digest('hex');
let planHash=hash(JSON.stringify(plan));
let developerAnswer='Начало '+'Ж'.repeat(330000)+' token: synthetic-tail-secret КОНЕЦ_ОТВЕТА';
let commitKnown=true,compareOk=false;
let cloudDown=false, poison=false, sent=[], writes=[];
const root='http://127.0.0.1:3000', local='http://127.0.0.1:8000';
const upstreamFetch=globalThis.fetch.bind(globalThis);
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'true'};
for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
const response=x=>Response.json(x);
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET',body=opts.body&&typeof opts.body==='string'?JSON.parse(opts.body):null;
 if(u.origin===local)return upstreamFetch(input,opts);
 if(u.hostname==='app.all-hands.dev'&&method==='GET'){
  if(u.pathname.endsWith('/app-conversations/search'))return response({items:[task]});
  if(u.pathname.endsWith('/app-conversations'))return response([task]);
  if(u.pathname.endsWith('/events/search')){
   if(cloudDown)return Response.json({}, {status:503});
   if(u.searchParams.has('page_id'))return response({items:[{id:'e2',kind:'MessageEvent',source:'agent',timestamp:earlier,message:{content:'Ответ разработчика'}}]});
   return response({items:[{id:'e3',kind:'MessageEvent',source:'agent',timestamp:new Date(Date.parse(now)-1000).toISOString(),message:{content:developerAnswer}},{id:'e1',kind:'MessageEvent',source:'agent',timestamp:earlier,message:{content:'Результат тестирования; token: synthetic-secret'}}],next_page_id:'second'});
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
 if(u.hostname==='api.telegram.org'&&method==='POST'&&u.pathname.endsWith('/sendDocument')){
  assert.ok(opts.body instanceof FormData);assert.equal(opts.body.get('chat_id'),'123');
  const doc=opts.body.get('document');assert.ok(doc instanceof Blob);assert.ok(doc.size>0);
  sent.push({text:await doc.text(),document:true});if(poison)throw Error('synthetic timeout');
  return response({ok:true,result:{message_id:sent.length,document:{file_id:'synthetic-report-file'}}});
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
 Deno.env.set('OHCC_V7_CATALOG_ENABLED','true');
 Deno.env.set('OHCC_V7_REPORTS_ENABLED','true');
 Deno.env.set('OHCC_V7_READINESS_ENABLED','true');
 const selection=await request('v7_catalog_select',{projectKey:repo.toLowerCase(),taskId,priority:100,approved:true});assert.equal(selection.ok,true,JSON.stringify(selection));
 const legacy={taskId,id:'e1',at:earlier,kind:'MessageEvent',source:'agent',text:'Результат тестирования; [секрет скрыт]',error:null,exitCode:null};
 await records('ohcc_v7_events','POST',{task_id:taskId,event_id:'e1',occurred_at:earlier,payload:legacy});
 await check('E07 native Deno long report + existing event replay through exact PostgreSQL RPC',async()=>{
   const x=await request('monitor_scan',{approved:true});
   assert.equal(x.delivered,1,JSON.stringify(x));
   const h=await request('v7_report_history'),r=h.reports[0].report;
   assert.ok(r.raw.includes('КОНЕЦ_ОТВЕТА'));assert.ok(r.raw.length>330000);assert.equal(r.rawSha256,hash(r.raw));
   assert.ok(r.redactions.some(e=>e.name==='assignment'));assert.doesNotMatch(r.raw,/synthetic-tail-secret/);
   assert.deepEqual((await records('ohcc_v7_events?event_id=eq.e1'))[0].payload,legacy);
   assert.equal((await records('ohcc_v7_stop_queue')).length,0);
   assert.equal(h.reports[0].delivery,'SENT');
   const text=sent.map(x=>x.text.replace(/^Отчёт \d+\/\d+\n/,'')).join('');
   assert.ok(text.includes('КОНЕЦ_ОТВЕТА'));assert.doesNotMatch(text,/synthetic-tail-secret/);
   assert.equal(sent.length,1);assert.equal(sent[0].document,true);const before=sent.length;await request('monitor_scan',{approved:true});assert.equal(sent.length,before);
   assert.equal(r.analysis.mode,'OFFLINE');assert.equal(r.analysis.limited,true);assert.ok(r.analysis.analysedChars<=12000);
   assert.ok(text.includes(r.analysis.text));assert.deepEqual((await records('ohcc_v7_stop_reports'))[0].report.analysis,r.analysis);
   console.log('PASS I10 offline analysis persisted in real PostgreSQL and same text delivered through actual report handler');
 });
 await check('E07 native Deno direct panel has full answer and exact parity',async()=>{
  const x=await request('v7_stop_report');assert.ok(x.report.raw.includes('КОНЕЦ_ОТВЕТА'));assert.equal(x.report.sourceTruncated,false);
  assert.equal(x.text,['Отчёт разработчика',...x.panel.map(p=>p.label+': '+p.value)].join('\n'));
 });
 await check('E07 source cap explicit in actual HTTP',async()=>{
  developerAnswer='Я'.repeat(4000100)+' token: synthetic-tail-secret';
  const x=await request('v7_stop_report');assert.equal(x.report.sourceTruncated,true);assert.match(x.report.raw,/обрезано/);assert.ok(x.report.raw.length<=4000000);assert.doesNotMatch(x.text,/synthetic-tail-secret/);
  developerAnswer='Начало '+'Ж'.repeat(330000)+' token: synthetic-tail-secret КОНЕЦ_ОТВЕТА';
 });
 await check('I10 native Deno analysis runs without external AI and never changes readiness',async()=>{
   const before=await request('v7_stop_report');
   Deno.env.set('OHCC_AI_KIND','openai-compatible');
   Deno.env.set('OHCC_AI_URL','https://invalid-provider.example');
   Deno.env.delete('OHCC_AI_KEY');
   developerAnswer='Всё готово на 100%. Сборка готова. Сборка не готова. Блокер: GitHub отклонил публикацию. token: synthetic-tail-secret';
   const x=await request('v7_stop_report');
   assert.equal(x.status,200);assert.equal(x.report.analysis.mode,'OFFLINE');assert.equal(x.report.analysis.state,'REVIEW');
   assert.ok(x.report.analysis.counts.unsupported>0);assert.ok(x.report.analysis.counts.contradictions>0);assert.ok(x.report.analysis.counts.blockers>0);
   assert.ok(x.report.analysis.text.includes('Приёмка не изменена'));assert.doesNotMatch(JSON.stringify(x.report.analysis),/synthetic-tail-secret/);
   assert.equal(x.report.progress,before.report.progress);assert.equal(x.report.independentlyVerified,false);assert.deepEqual(x.report.verification,before.report.verification);
   assert.equal(x.panel.find(p=>p.key==='analysis').value,x.report.analysis.text);assert.ok(x.text.includes(x.report.analysis.text));
   const structured=await request('structured_report');assert.equal(structured.report.analysis.mode,'OFFLINE');assert.ok(structured.report.analysis.counts.contradictions>0);
   Deno.env.delete('OHCC_AI_KIND');Deno.env.delete('OHCC_AI_URL');
   developerAnswer='Начало '+'Ж'.repeat(330000)+' token: synthetic-tail-secret КОНЕЦ_ОТВЕТА';
 });
 report.plan_hash=planHash;
 const approve=async()=>{const x=await request('v7_approve_plan',{approved:true,head,planHash});assert.equal(x.planApproved,true,JSON.stringify(x));};
 const review=(id,status='PASS')=>({project_key:repo.toLowerCase(),branch:'main',build_sha:head,plan_hash:planHash,criterion_id:id,evidence_path:'qa.txt',evidence_hash:hash(proof),status,owner_id:'123',independently_attested:true});
 await approve();
 await check('D08 real reviews valid other stage do not invalidate current stage',async()=>{
  await records('ohcc_v7_evidence_reviews','POST',[review('F1'),review('Q1')]);
  const x=await request('v7_stop_report');assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));
 });
 await check('F08 real contradictory reviews do not become PASS',async()=>{
  await records('ohcc_v7_evidence_reviews','POST',review('F1','FAIL'));
  await records('ohcc_v7_evidence_reviews','POST',review('F1'));
  const x=await request('v7_readiness');assert.equal(x.rows.find(r=>r.id==='F1').state,'FAIL');assert.equal(x.publicationReady,false);
  const y=await request('v7_stop_report');assert.equal(y.report.verification.qa.state,'CONTRADICTORY');
 });
 plan.criteria=Array.from({length:109},(_,i)=>({id:'F'+(i+1),stage:'one',kind:'function'}));
 planHash=hash(JSON.stringify(plan));report.plan_hash=planHash;report.results=plan.criteria.map(c=>({id:c.id,status:'PASS',evidence:'qa.txt'}));
 await approve();
 await check('D08 real PostgREST 109 independent review rows',async()=>{
  await records('ohcc_v7_evidence_reviews','POST',plan.criteria.map(c=>review(c.id)));
  const x=await request('v7_stop_report');assert.equal(x.report.verification.qa.reviewed,109);assert.equal(x.report.verification.state,'VERIFIED',JSON.stringify(x.report.verification));
 });
 await check('F08 real PostgREST ceiling fails closed',async()=>{
  await records('ohcc_v7_evidence_reviews','POST',Array.from({length:891},()=>review('F1')));
  const x=await request('v7_readiness');assert.ok(x.status===400||x.passed===0,JSON.stringify(x));
  const y=await request('v7_stop_report');assert.notEqual(y.report.verification.state,'VERIFIED');
 });
 console.log('OHCC_CONTROLLER_REAL_REST_PASS '+count);
 const result=await new Deno.Command('node',{args:['.ohcc/v7/controller/controller-browser.mjs'],env:{OHCC_LOCAL_API:local},stdout:'inherit',stderr:'inherit'}).output();
 console.log('OHCC_CONTROLLER_BROWSER_EXIT='+result.code);Deno.exit(result.code);
}catch(e){console.error(e);Deno.exit(1);}
