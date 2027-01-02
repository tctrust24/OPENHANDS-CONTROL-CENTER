import assert from 'node:assert/strict';
import {createHmac, createHash} from 'node:crypto';
import {mkdtemp, copyFile, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// Execute the exact TypeScript handler on Node 24, with a minimal Deno shim.
// All upstream requests are intercepted; never use real environment values.
const baseline = new URL('../baseline/RC18/index.ts', import.meta.url);
const candidate = new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url);
const target = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const token = 'synthetic-bot-token';
const env = {SUPABASE_URL:target, TELEGRAM_BOT_TOKEN:token, TELEGRAM_OWNER_ID:'123', TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook', OPENHANDS_API_KEY:'synthetic-openhands', SUPABASE_SERVICE_ROLE_KEY:'synthetic-db', OHCC_WRITE_DISABLED:'true'};
let handler, calls = [], prefs = [], githubOK = true, telegramCalls = [], duplicate = null;
const id = 'a'.repeat(32), second = 'b'.repeat(32);
const task = {id,selected_repository:'tctrust24/Test',selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED',created_by_user_id:'synthetic-developer'};
const task2 = {...task,id:second,status:'RUNNING',sandbox_status:'RUNNING'};
globalThis.Deno = {env:{get:k=>env[k]},serve:fn=>{handler=fn;}};
globalThis.fetch = async (input, options={})=>{
 const u=new URL(input), method=options.method??'GET';
 if(u.hostname!=='api.telegram.org')calls.push([method,u.hostname,u.pathname]);
 if(u.hostname==='app.all-hands.dev'&&method==='GET'){
  if(u.pathname.endsWith('/search'))return Response.json(duplicate?{items:[task,{...task,...duplicate}]}:u.searchParams.has('page_id')?{items:[task2]}:{items:[task],next_page_id:'next'});
  if(u.pathname.endsWith('/app-conversations'))return Response.json([u.searchParams.get('ids')===id?task:task2]);
 }
 if(u.hostname==='api.telegram.org'){telegramCalls.push({method:u.pathname.split('/').pop(),payload:options.body?JSON.parse(options.body):null});return Response.json({ok:true,result:{message_id:1}});}
 if(u.hostname==='api.github.com'&&method==='GET')return Response.json(githubOK?{commit:{sha:'c'.repeat(40)}}:{message:'unavailable'},{status:githubOK?200:404});
 if(u.origin===target&&u.pathname.endsWith('/ohcc_v7_project_preferences')){
  if(method==='GET')return Response.json(prefs);
  if(method==='POST'){prefs=[JSON.parse(options.body)];return Response.json(prefs);}
 }
 throw Error('Unexpected mocked upstream request: '+method+' '+u.hostname+u.pathname);
};
function signed(owner='123',date=Math.floor(Date.now()/1000)){
 const p=new URLSearchParams({auth_date:String(date),user:JSON.stringify({id:owner})});
 const check=[...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update(check).digest('hex'));
 return p.toString();
}
const reports=[];
async function check(name, run){await run();reports.push(name);console.log('PASS',name);}
const request=(data,init={})=>handler(new Request(target+'/functions/v1/openhands-control-center'+(init.path??''),{method:init.method??'POST',headers:init.headers,body:init.method==='GET'||init.method==='OPTIONS'?undefined:JSON.stringify(data)}));
const api=(action,body={})=>request({initData:signed(),action,...body});
async function core(prefix){
 await check(prefix+' health',async()=>{const r=await request(null,{method:'GET',path:'/health'});assert.equal(r.status,200);assert.equal((await r.json()).commands,25);});
 await check(prefix+' owner HMAC',async()=>{const r=await api('command',{command:'help'});assert.equal(r.status,200);assert.equal(Object.keys((await r.json()).commands).length,25);});
 await check(prefix+' missing auth',async()=>assert.equal((await request({action:'command',command:'help'})).status,401));
 await check(prefix+' foreign owner',async()=>assert.equal((await request({action:'command',command:'help',initData:signed('124')})).status,401));
 await check(prefix+' stale auth',async()=>assert.equal((await request({action:'command',command:'help',initData:signed('123',Math.floor(Date.now()/1000)-3601)})).status,401));
 await check(prefix+' tampered auth',async()=>assert.equal((await request({action:'command',command:'help',initData:signed().replace(/hash=./,'hash=z')})).status,401));
 await check(prefix+' duplicate auth fields',async()=>assert.equal((await request({action:'command',command:'help',initData:signed()+'&auth_date=1'})).status,401));
 await check(prefix+' foreign origin',async()=>assert.equal((await request({initData:signed(),action:'command',command:'help'},{headers:{Origin:'https://invalid.example'}})).status,403));
 await check(prefix+' rejected webhook',async()=>assert.equal((await request({},{path:'/webhook'})).status,401));
 await check(prefix+' create/stop forbidden',async()=>{for(const command of ['create','stop'])assert.equal((await api('command',{command})).status,400);});
 await check(prefix+' no upstream calls',async()=>assert.equal(calls.length,0));
}
await import(baseline.href);await core('RC18');
await import(candidate.href);await core('v7');
const webhook=(update,secret='synthetic-webhook')=>handler(new Request(target+'/functions/v1/openhands-control-center/webhook',{method:'POST',headers:{'X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify(update)}));
const ownerMessage=(text)=>({update_id:1,message:{message_id:1,from:{id:123},chat:{id:123,type:'private'},date:1,text}});
await check('v7 webhook sends the button menu to the owner',async()=>{
 telegramCalls.length=0;
 const r=await webhook(ownerMessage('/start'));
 assert.equal(r.status,200);
 assert.equal(telegramCalls.length,1);
 assert.equal(telegramCalls[0].method,'sendMessage');
 assert.deepEqual(telegramCalls[0].payload.reply_markup.inline_keyboard.flat().map(b=>b.callback_data),['m:projects','m:reports','m:status','m:help']);
});
await check('v7 webhook ignores a foreign chat without any call',async()=>{
 telegramCalls.length=0;
 const r=await webhook({update_id:2,message:{message_id:2,from:{id:999},chat:{id:999,type:'private'},date:1,text:'/start'}});
 assert.equal(r.status,200);
 assert.equal(telegramCalls.length,0);
});
await check('v7 webhook rejects a wrong secret',async()=>{
 telegramCalls.length=0;
 assert.equal((await webhook(ownerMessage('/start'),'wrong')).status,401);
 assert.equal(telegramCalls.length,0);
});
await check('v7 feature discovery is owner-only and leaves RC18 response shapes unchanged',async()=>{
 calls=[];assert.equal((await request({action:'v7_features'})).status,401);
 let r=await api('v7_features');assert.equal(r.status,200);let f=await r.json();assert.equal(f.readOnly,true);assert.equal(f.candidateVersion,'7.0.0');assert.equal(f.baselineVersion,'6.0-RC18');assert.equal(f.rc18StopGate,true);assert.equal(f.v7CatalogEnabled,false);assert.equal(calls.length,0);
});
await check('v7 feature flags default off',async()=>{for(const action of ['v7_catalog','v7_catalog_select','v7_stop_report','v7_report_history'])assert.equal((await api(action)).status,403);assert.equal(calls.length,0);});
env.OHCC_V7_CATALOG_ENABLED='true';
await check('v7 paginated catalog reads both sessions',async()=>{const r=await api('v7_catalog');assert.equal(r.status,200);const body=await r.json();assert.equal(body.projectCount,1);assert.equal(body.sessionCount,2);assert.equal(body.projects[0].primaryId,null);assert.deepEqual(body.projects[0].activeIds,[second]);});
await check('v7 rejects conflicting duplicate developer within a provider page',async()=>{duplicate={created_by_user_id:'different-developer'};try{const r=await api('v7_catalog');assert.equal(r.status,400);assert.match((await r.json()).error,/Противоречивые данные среды/);}finally{duplicate=null;}});
await check('v7 rejects conflicting duplicate sandbox identity',async()=>{duplicate={sandbox_id:'different-sandbox'};try{const r=await api('v7_catalog');assert.equal(r.status,400);assert.match((await r.json()).error,/Противоречивые данные среды/);}finally{duplicate=null;}});
await check('v7 catalog availability uses an exposed response header without changing legacy JSON',async()=>{
 const r=await api('list');assert.equal(r.status,200);assert.equal(r.headers.get('x-ohcc-v7-catalog'),'1');assert.match(r.headers.get('access-control-expose-headers'),/X-OHCC-V7-Catalog/i);assert.equal(r.headers.get('x-ohcc-candidate-version'),'7.0.0');const b=await r.json();assert.equal(Object.hasOwn(b,'v7CatalogEnabled'),false);assert.equal(Object.hasOwn(b,'v7Features'),false);
});
await check('v7 selection needs owner confirmation',async()=>assert.equal((await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5})).status,403));
await check('v7 selection fails without the selected provider developer',async()=>{delete task.created_by_user_id;const r=await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5,approved:true});assert.equal(r.status,400);assert.equal(prefs.length,0);task.created_by_user_id='synthetic-developer';});
await check('v7 selection fails without GitHub evidence',async()=>{githubOK=false;const before=calls.length;const r=await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5,approved:true});assert.equal(r.status,400);assert.equal(prefs.length,0);assert.ok(calls.slice(before).some(x=>x[1]==='api.github.com'),'must reach GitHub verification');githubOK=true;});
await check('v7 selection persists and is returned by API',async()=>{const r=await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5,approved:true});assert.equal(r.status,200);assert.equal(prefs[0].verified_head,'c'.repeat(40));const body=await (await api('v7_catalog')).json();assert.equal(body.projects[0].primaryId,id);assert.equal(body.projects[0].priority,5);});
await check('v7 archived session cannot remain primary or be selected',async()=>{task.archived=true;const c=await (await api('v7_catalog')).json();assert.equal(c.projects[0].primaryId,null);assert.equal(c.projects[0].sessions.find(s=>s.id===id).archived,true);assert.equal((await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5,approved:true})).status,400);task.archived=false;});
await check('v7 changed branch invalidates saved primary',async()=>{task.selected_branch='new';const c=await (await api('v7_catalog')).json();assert.equal(c.projects[0].primaryId,null);task.selected_branch='main';});
await check('v7 conflicting repo identity is unresolved',async()=>{task.repository='tctrust24/Other';const c=await (await api('v7_catalog')).json();assert.equal(c.unresolved[0].reason,'conflicting-session');assert.equal((await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority:5,approved:true})).status,400);delete task.repository;});
await check('v7 priority bounds reject zero and 101',async()=>{for(const priority of [0,101])assert.equal((await api('v7_catalog_select',{projectKey:'tctrust24/test',taskId:id,priority,approved:true})).status,400);});
await check('only synthetic preference write allowed',async()=>assert.deepEqual(calls.filter(x=>x[0]!=='GET'),[['POST',new URL(target).hostname,'/rest/v1/ohcc_v7_project_preferences']]));
const dir=await mkdtemp(join(tmpdir(),'ohcc-rollback-'));
try{
 await check('restore exact RC18 source and re-import handler',async()=>{
  const dest=join(dir,'index.ts');await writeFile(dest,'broken candidate');await copyFile(baseline,dest);
  const bytes=await readFile(dest);const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.equal(blob,'bc420c3ef84e94e7057ead99f6aae77c127f5082');await import(pathToFileURL(dest).href);
 });
 calls=[];await core('restored RC18');
 await check('restored RC18 does not expose v7 routes',async()=>{assert.equal((await api('v7_catalog')).status,400);assert.equal(calls.length,0);});
}finally{await rm(dir,{recursive:true,force:true});}
console.log(JSON.stringify({passed:reports.length,scope:'exact handler with synthetic Deno and upstreams; not production, Deno or PostgreSQL acceptance'}));
