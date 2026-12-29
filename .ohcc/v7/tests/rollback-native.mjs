import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
const stage=Deno.args[0],root='http://127.0.0.1:3000',local='http://127.0.0.1:8000';
assert.ok(['candidate','restored'].includes(stage));
const deploy=Deno.env.get('OHCC_DEPLOY_DIR');
assert.ok(deploy?.startsWith('/tmp/ohcc-rollback.'));
const projectURL='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const taskId='a'.repeat(32),repo='tctrust24/Test',head='b'.repeat(40);
const task={id:taskId,selected_repository:repo,selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED'};
const event={id:'rollback-event',kind:'MessageEvent',source:'agent',timestamp:new Date(Date.now()-10000).toISOString(),message:{content:'Изолированный результат отката'}};
const plan={schema:'ohcc.plan.v1',criteria:[{id:'F1',stage:'one',kind:'function'}]};
const report={schema:'ohcc.report.v1',tested_commit:head,stage:'one',summary:'Изолированный тест',results:[{id:'F1',status:'PASS',evidence:'qa.txt'}]};
const artifact=s=>({type:'file',encoding:'base64',size:Buffer.byteLength(s),content:Buffer.from(s).toString('base64')});
const nativeFetch=globalThis.fetch.bind(globalThis);
const sent=[],writes=[],external=[];
const env={SUPABASE_URL:projectURL,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'true',OHCC_V7_REPORTS_ENABLED:'true'};
for(const [k,v] of Object.entries(env))Deno.env.set(k,v);
const response=x=>Response.json(x);
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET',body=opts.body?JSON.parse(opts.body):null;
 if(u.origin===local)return nativeFetch(input,opts);
 if(u.hostname==='app.all-hands.dev'&&method==='GET'){
  if(u.pathname.endsWith('/app-conversations/search'))return response({items:[task]});
  if(u.pathname.endsWith('/app-conversations'))return response([task]);
  if(u.pathname.endsWith('/events/search'))return response({items:[event]});
 }
 if(u.hostname==='api.github.com'&&method==='GET'){
  if(u.pathname.includes('/branches/'))return response({commit:{sha:head}});
  if(u.pathname.endsWith('/contents/.ohcc/plan.json'))return response(artifact(JSON.stringify(plan)));
  if(u.pathname.endsWith('/contents/.ohcc/report.json'))return response(artifact(JSON.stringify(report)));
  if(u.pathname.endsWith('/contents/qa.txt'))return response(artifact('synthetic proof'));
  return Response.json({}, {status:404});
 }
 if(u.hostname==='api.telegram.org'&&method==='POST'&&u.pathname.endsWith('/sendMessage')){
  sent.push(body);return response({ok:true,result:{message_id:sent.length+100}});
 }
 if(u.origin===projectURL&&u.pathname.startsWith('/rest/v1/')){
  const table=u.pathname.slice('/rest/v1/'.length);
  if(['ohcc_preferences','ohcc_catalog','ohcc_direct_policy','ohcc_operations'].includes(table))return response([]);
  if(table.startsWith('ohcc_v7_')||table.startsWith('rpc/ohcc_v7_')||['ohcc_notifications','ohcc_monitor_config','ohcc_monitor_state','rpc/ohcc_observe_states'].includes(table)){
   if(method!=='GET')writes.push(table);
   const headers=new Headers(opts.headers);headers.delete('authorization');headers.delete('apikey');
   const r=await nativeFetch(root+'/'+table+u.search,{...opts,headers});
   if(!r.ok)console.error('REST',table,r.status,await r.clone().text());
   return r;
  }
 }
 external.push(method+' '+u.hostname);throw Error('Forbidden upstream: '+method+' '+u.hostname+u.pathname);
};
const serve=Deno.serve.bind(Deno);
Deno.serve=fn=>serve({hostname:'127.0.0.1',port:8000},fn);
await import('file://'+deploy+'/index.ts');
function signed(){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
async function request(action,data={}){
 const r=await nativeFetch(local+'/functions/v1/openhands-control-center',{method:'POST',body:JSON.stringify({initData:signed(),action,id:taskId,...data})});
 return {status:r.status,...await r.json()};
}
async function rows(table){const r=await nativeFetch(root+'/'+table);assert.ok(r.ok,await r.clone().text());return await r.json();}
async function scan(){const r=await request('monitor_scan',{approved:true});assert.equal(r.ok,true,JSON.stringify(r));return r;}
function active(){task.status='RUNNING';task.sandbox_status='RUNNING';}
function ended(){task.status='FINISHED';task.sandbox_status='PAUSED';}
try{
 if(stage==='candidate'){
  active();assert.equal((await scan()).detected,0);ended();
  const stopped=await scan();assert.equal(stopped.detected,1,JSON.stringify(stopped));assert.equal(stopped.delivered,1,JSON.stringify(stopped));
  assert.equal((await rows('ohcc_v7_stop_queue')).length,0);
  assert.equal((await rows('ohcc_v7_stop_reports'))[0].delivery,'SENT');
  assert.equal((await rows('ohcc_notifications'))[0].delivery,'SENT');
  assert.equal(sent.length,1);console.log('PASS candidate wraps actual RC18 observation function; v7 queue drained');
 }else{
  const existing=await rows('ohcc_notifications');assert.equal(existing.length,1);assert.equal(existing[0].delivery,'SENT');
  const before=await rows('ohcc_v7_stop_reports');assert.equal(before.length,1);assert.equal((await rows('ohcc_v7_stop_queue')).length,0);
  assert.equal((await scan()).detected,0);assert.equal(sent.length,0);
  console.log('PASS restored RC18 does not duplicate pre-rollback terminal report');
  active();assert.equal((await scan()).detected,0);ended();const stopped=await scan();assert.equal(stopped.detected,1);assert.equal(stopped.delivered,1);assert.equal(sent.length,1);
  assert.equal((await rows('ohcc_notifications')).length,2);assert.deepEqual(await rows('ohcc_v7_stop_reports'),before);assert.equal((await rows('ohcc_v7_stop_queue')).length,0);
  console.log('PASS restored RC18 processes next lifecycle with additive v7 tables retained');
  assert.equal((await request('v7_catalog')).status,400);
  const h=await (await nativeFetch(local+'/health')).json();assert.equal(h.version,'6.0-RC18');assert.equal(h.commands,25);
  console.log('PASS restored native RC18 health and v7 routes absent');
  const res=await new Deno.Command('node',{args:['.ohcc/v7/tests/rollback-browser.test.mjs'],env:{OHCC_DEPLOY_DIR:deploy,OHCC_LOCAL_API:local},stdout:'inherit',stderr:'inherit'}).output();
  assert.equal(res.code,0);
 }
 assert.equal(external.length,0);console.log('OHCC_ROLLBACK_'+stage.toUpperCase()+'_PASS');Deno.exit(0);
}catch(e){console.error(e);Deno.exit(1);}
