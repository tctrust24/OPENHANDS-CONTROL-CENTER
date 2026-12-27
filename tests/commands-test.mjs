import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let handle;let sends=0;let preference=4;const id='11111111111141118111111111111111';
const env={TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'test-oh',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-db',TELEGRAM_WEBHOOK_SECRET:'test-hook'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>handle=f};
const project={id,selected_repository:'tctrust24/TEST',selected_branch:'main',execution_status:'RUNNING',sandbox_status:'RUNNING'};
const route={project_id:'T',repository:'tctrust24/TEST',branch:'main',auto_enabled:false,stop_gate:true,priority:5,decision:'AUTO_OFF',restriction:'APPROVED_ONLY',pass_count:1,total_count:2};
let agentWrites=0;
globalThis.fetch=async (url,opts={})=>{
 url=new URL(url);const method=opts.method??'GET';
 if(url.hostname==='api.telegram.org'){
  if(url.pathname.endsWith('/getWebhookInfo'))return Response.json({ok:true,result:{url:env.SUPABASE_URL+'/functions/v1/openhands-control-center/webhook',pending_update_count:0}});
  if(url.pathname.endsWith('/sendMessage')){sends++;assert.ok(JSON.parse(opts.body).text);return Response.json({ok:true,result:{}});}
 }
 if(url.pathname.endsWith('/app-conversations/search'))return Response.json({items:[project]});
 if(url.pathname.endsWith('/app-conversations'))return Response.json([project]);
 if(url.pathname.endsWith('/events/search'))return Response.json({items:[{kind:'MessageEvent',source:'user',timestamp:'2026-12-27T00:00:00Z',message:{secret:'DO_NOT_RETURN'}}]});
 if(url.pathname.endsWith('/ohcc_operations'))return Response.json([]);
 if(url.pathname.endsWith('/eds_v6_routes'))return Response.json([route]);
 if(url.pathname.endsWith('/eds_v6_approved')||url.pathname.endsWith('/ohcc_approvals'))return Response.json([]);
 if(url.pathname.endsWith('/ohcc_preferences')){if(method==='POST')preference=JSON.parse(opts.body).priority;return Response.json([{task_id:id,priority:preference}]);}
 if(method!=='GET')agentWrites++;
 throw Error('unexpected URL '+url.pathname);
};
const ts=readFileSync(new URL('../supabase/functions/openhands-control-center/index.ts',import.meta.url),'utf8');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
function signed(){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});const key=createHmac('sha256','WebAppData').update(env.TELEGRAM_BOT_TOKEN).digest();p.set('hash',createHmac('sha256',key).update([...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString()}
const endpoint='https://test.supabase.co/functions/v1/openhands-control-center';
async function req(body,path='',headers={}){return handle(new Request(endpoint+path,{method:'POST',headers:{Origin:'https://tctrust24.github.io','Content-Type':'application/json',...headers},body:JSON.stringify(body)}))}
const cmds=['start','projects','status','continue','diagnose','fix','test','browser','ui','security','audit','locks','report','resume','stop','create','history','build','auto','manual','priority','sync','github','settings','help'];
const blocked=new Set(['continue','fix','test','browser','ui','security','audit','resume','stop','create','build']);
for(const command of cmds){const r=await req({action:'command',command,id,approved:command!=="auto",initData:signed()});const j=await r.json();assert.equal(j.ok,!blocked.has(command),command);assert.ok(!JSON.stringify(j).includes('DO_NOT_RETURN'));if(j.ok)assert.equal(typeof j.text,'string',command);}
for(const command of cmds){const r=await req({message:{from:{id:123},chat:{id:123,type:'private'},text:'/'+command+' '+id}},'/webhook',{'X-Telegram-Bot-Api-Secret-Token':'test-hook'});assert.equal(r.status,200,command);}
assert.equal(sends,25);
let r=await req({action:'preflight',command:'continue',id,initData:signed()});let j=await r.json();assert.equal(j.readiness.allowed,false);assert.equal(j.readiness.stopGate,true);
r=await req({action:'command',command:'priority',id,priority:7,approved:true,initData:signed()});assert.equal((await r.json()).priority,7);assert.equal(preference,7);
r=await req({action:'command',command:'priority',id,priority:0,approved:true,initData:signed()});assert.equal((await r.json()).ok,false);
assert.equal(agentWrites,0);
console.log('PASS 25 Mini App commands + 25 bot routes + preflight + priority validation; no agent mutations; mock upstreams');
