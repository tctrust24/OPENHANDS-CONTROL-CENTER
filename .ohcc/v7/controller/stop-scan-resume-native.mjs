import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='c'.repeat(32),head='b'.repeat(40),head2='d'.repeat(40),stopId='11111111-2222-4333-8444-555555555555';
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
let developerAnswer='Начало '+'Ж'.repeat(22000)+' token: synthetic-tail-secret КОНЕЦ_ОТВЕТА';
let commitKnown=true,compareOk=false;
let cloudDown=false, poison=false, sent=[], writes=[], pageReads=[];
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
   const page=Number(u.searchParams.get('page_id')||0);pageReads.push(page);
   if(cloudDown&&page===10)return Response.json({}, {status:503});
   return response({items:Array.from({length:50},(_,j)=>{const i=page*50+j;return {id:'scan'+i,kind:'MessageEvent',source:'agent',timestamp:new Date(Date.parse(now)-1000*(i+1)).toISOString(),message:{content:i===0?'Последний ответ '+ 'Ж'.repeat(22000)+' token: synthetic-tail-secret КОНЕЦ_ОТВЕТА':'Ответ '+i}}}),...(page<59?{next_page_id:String(page+1)}:{})});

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
 Deno.env.set('OHCC_V7_REPORTS_ENABLED','true');
 Deno.env.set('OHCC_V7_RESUMABLE_SCAN_ENABLED','true');
 const queue=()=>records('ohcc_v7_stop_queue?task_id=eq.'+taskId);
 const scan=()=>request('monitor_scan',{approved:true});
 const storedCount=()=>records('rpc/ohcc_v7_count_observed','POST',{p_task:taskId,p_cutoff:now});
 await check('native REST commits first eight pages without delivering an incomplete report',async()=>{
   const x=await scan(),q=await queue();assert.equal(x.delivered,0,JSON.stringify(x));assert.equal(q[0].scan_revision,8);assert.equal(q[0].scan_state.next,'8');assert.equal(await storedCount(),400);assert.equal(sent.length,0);
 });
 await check('actual 503 leaves durable cursor after ten pages',async()=>{
  cloudDown=true;const x=await scan(),q=await queue();assert.equal(x.v7ReportFailures,1,JSON.stringify(x));assert.equal(q[0].scan_revision,10);assert.equal(q[0].scan_state.next,'10');assert.equal(await storedCount(),500);assert.equal(sent.length,0);cloudDown=false;
  await records('ohcc_v7_stop_queue?task_id=eq.'+taskId,'PATCH',{retry_after:earlier});
 });
 await check('real Deno and PostgREST resume 3000 events beyond previous cap',async()=>{
  for(let i=0;i<10;i++){const x=await scan();assert.equal(x.ok,true,JSON.stringify(x));if(x.delivered===1)break;}
  assert.equal(await storedCount(),3000);
  assert.equal((await queue()).length,0);
  const x=await request('v7_report_history');const r=x.reports[0].report;assert.equal(r.eventCount,3000);assert.ok(r.raw.includes('КОНЕЦ_ОТВЕТА'));assert.ok(r.raw.length>22000);assert.doesNotMatch(r.raw,/synthetic-tail-secret/);assert.equal(x.reports[0].delivery,'SENT');
  assert.equal(pageReads.filter(p=>p===0).length<=3,true,JSON.stringify(pageReads));
 });
 await check('no duplicate report after resumable recovery',async()=>{
   const n=sent.length;assert.ok(n>1);await scan();assert.equal(sent.length,n);
 });
 console.log('OHCC_STOP_SCAN_NATIVE_PASS '+count);Deno.exit(0);
}catch(e){console.error(e);Deno.exit(1);}
