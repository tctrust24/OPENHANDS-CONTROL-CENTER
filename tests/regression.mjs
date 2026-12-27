import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let handle; const env={TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_OWNER_ID:'123456789',OPENHANDS_API_KEY:'test-oh',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-db',TELEGRAM_WEBHOOK_SECRET:'test-hook'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>handle=f};
const id='11111111111141118111111111111111';
const project={id,selected_repository:'tctrust24/TEST',selected_branch:'main',execution_status:'RUNNING',sandbox_status:'RUNNING'};
let readTimeouts=0,readAttempts=0;let mutations=0; let webhook=""; let installations=0;
globalThis.fetch=async (url,opts={})=>{
 url=new URL(url);
 if(url.hostname==="api.telegram.org"){
  if(url.pathname.endsWith("/getWebhookInfo"))return Response.json({ok:true,result:{url:webhook,pending_update_count:0}});
  if(url.pathname.endsWith("/setWebhook")){const b=JSON.parse(opts.body);assert.equal(b.secret_token,"test-hook");assert.equal(b.drop_pending_updates,false);webhook=b.url;installations++;return Response.json({ok:true,result:true});}
 }
 if(opts.method&&opts.method!=='GET') {mutations++;throw Error('unexpected write')}
 if(url.pathname.endsWith('/app-conversations/search')){readAttempts++;if(readTimeouts>0){readTimeouts--;throw new DOMException('Signal timed out.','TimeoutError');}}
 if(url.pathname.endsWith('/app-conversations/search'))return Response.json({items:[project,{id:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}]});
 if(url.pathname.endsWith('/app-conversations'))return Response.json([project]);
 if(url.pathname.endsWith('/ohcc_operations'))return Response.json([]);
 if(url.pathname.endsWith('/eds_v6_routes'))return Response.json([]);
 throw Error('unexpected URL '+url.pathname);
};
const ts=readFileSync(new URL('../supabase/functions/openhands-control-center/index.ts',import.meta.url),'utf8');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
function signed(owner='123456789',age=0){
 const data=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)-age),user:JSON.stringify({id:Number(owner)})});
 const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();
 const check=[...data].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 data.set('hash',createHmac('sha256',key).update(check).digest('hex'));
 return data.toString();
}
const endpoint='https://test.supabase.co/functions/v1/openhands-control-center';
const request=(body,origin='https://tctrust24.github.io')=>handle(new Request(endpoint,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
let r=await handle(new Request(endpoint));assert.equal(r.status,302);
r=await handle(new Request(endpoint,{method:'OPTIONS',headers:{Origin:'https://tctrust24.github.io'}}));assert.equal(r.status,204);
r=await request({action:'list'});assert.equal(r.status,401);
r=await request({action:'list',initData:signed('1')});assert.equal(r.status,401);
r=await request({action:'list',initData:signed(undefined,4000)});assert.equal(r.status,401);
r=await request({action:'list',initData:signed()},'https://evil.example');assert.equal(r.status,403);
r=await request({action:'list',initData:signed()});assert.equal(r.status,200);assert.equal((await r.json()).projects.length,2);
r=await request({action:'command',command:'status',id,initData:signed()});assert.equal((await r.json()).project.execution,'RUNNING');
r=await request({action:'command',command:'continue',id,approved:true,initData:signed()});assert.equal((await r.json()).ok,false);
r=await request({action:'command',command:'create',id,approved:true,initData:signed()});assert.equal((await r.json()).ok,false);
r=await request({action:'command',command:'history',id,initData:signed()});assert.deepEqual((await r.json()).operations,[]);
assert.equal(mutations,0);
console.log('PASS 11 HTTP scenarios; zero external writes');

let w=await request({action:"webhook_setup",approved:true});assert.equal(w.status,401);assert.equal(installations,0);
w=await request({action:"webhook_setup",initData:signed(),approved:false});assert.equal(w.status,403);assert.equal(installations,0);
webhook="https://existing.example/webhook";w=await request({action:"webhook_setup",initData:signed(),approved:true});assert.equal(w.status,409);assert.equal(installations,0);
webhook="";w=await request({action:"webhook_setup",initData:signed(),approved:true});assert.equal(w.status,200);assert.equal((await w.json()).webhookRegistered,true);assert.equal(installations,1);
w=await request({action:"webhook_status",initData:signed()});assert.equal((await w.json()).webhookRegistered,true);
console.log("PASS 5 webhook scenarios; mocked Telegram only");

readTimeouts=1;let initial=readAttempts;
r=await request({action:'list',initData:signed()});assert.equal(r.status,200);assert.equal(readAttempts-initial,2);
readTimeouts=2;initial=readAttempts;
r=await request({action:'list',initData:signed()});assert.equal(r.status,400);const timeout=await r.json();assert.match(timeout.error,/READ_TIMEOUT: OpenHands/);assert.equal(readAttempts-initial,2);
assert.equal(mutations,0);
console.log('PASS timeout retry read twice, explicit Russian failure, no mutation');
