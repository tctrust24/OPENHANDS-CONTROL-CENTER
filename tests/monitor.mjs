import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
let handler; const id='11111111111141118111111111111111', token='a'.repeat(64);
const env={TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'test-oh',SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-db'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>handler=f};
let observed=0,sent=0,marked=0,exec='RUNNING';
globalThis.fetch=async (u,o={})=>{const url=new URL(u),p=url.pathname,b=o.body?JSON.parse(o.body):null;
 if(p.endsWith('/ohcc_monitor_config'))return Response.json([{secret:token}]);
 if(p.endsWith('/eds_v6_routes'))return Response.json([{task_id:id,repository:'tctrust24/SOVA-TEST',branch:'main'}]);
 if(p.endsWith('/app-conversations/search'))return Response.json({items:[{id,execution_status:exec,sandbox_status:exec==='RUNNING'?'RUNNING':'PAUSED'}],next_page_id:null});
 if(p.endsWith('/ohcc_preferences'))return Response.json([]);
 if(p.endsWith('/rpc/ohcc_observe_states')){assert.equal(b.items[0].repository,'tctrust24/SOVA-TEST');observed++;return Response.json(observed===2?[{id:'00000000-0000-4000-8000-000000000001',task_id:id,repository:b.items[0].repository,branch:'main',execution:exec,sandbox:'PAUSED'}]:[]);}
 if(p.endsWith('/sendMessage')){sent++;assert.equal(b.chat_id,'123');assert.ok(b.text.includes('SOVA-TEST'));assert.ok(b.reply_markup.inline_keyboard[0][0].web_app.url.endsWith('?project='+id));return Response.json({ok:true,result:{message_id:1234}});}
 if(p.endsWith('/ohcc_notifications')&&o.method==='PATCH'){assert.equal(b.delivery,'SENT');marked++;return Response.json([]);}
 throw Error('unexpected '+p);
};
const ts=readFileSync(new URL('../supabase/functions/openhands-control-center/index.ts',import.meta.url),'utf8');await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(ts)).toString('base64'));
const call=(secret)=>handler(new Request(env.SUPABASE_URL+'/functions/v1/openhands-control-center/monitor',{method:'POST',headers:{'X-OHCC-Monitor-Secret':secret},body:'{}'}));
assert.equal((await call('invalid')).status,401);
assert.equal((await call('b'.repeat(64))).status,401);
assert.equal((await (await call(token)).json()).delivered,0);
exec='FINISHED';
assert.equal((await (await call(token)).json()).delivered,1);
assert.equal((await (await call(token)).json()).delivered,0);
assert.deepEqual([observed,sent,marked],[3,1,1]);
console.log('PASS authenticated monitor, route mapping, project-specific link, delivery log, no repeat; mocked upstreams');
