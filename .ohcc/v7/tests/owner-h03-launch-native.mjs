// Actual Deno webhook, real PostgreSQL/PostgREST, local-only recorder for external services.
import assert from 'node:assert/strict';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',local='http://127.0.0.1:8000';
const rest=Deno.env.get('OHCC_TEST_REST')||'http://127.0.0.1:3000';
assert.match(rest,/^http:\/\/127\.0\.0\.1:\d+$/);
const nativeFetch=globalThis.fetch.bind(globalThis);
const ids=['a','b','c'].map(x=>x.repeat(32)),names=['TestLaunch','TestRefuse','TestChanged'];
const tasks=ids.map((id,i)=>({id,selected_repository:'tctrust24/'+names[i],selected_branch:'cc7-owner-qa',status:'FINISHED',sandbox_status:'RUNNING',session_api_key:'synthetic-session',conversation_url:'https://fixture.all-hands.dev/api/conversations/'+id}));
const profile={name:'FreeFixture',model:'openhands/deepseek-v4.1-flash'};
const head='d'.repeat(40), routeName=profile.name+'-123456abcdef';
let currentHead=head, messages=[],events=[],switches=[],routerBad=false,unexpected=[],callbacks=[];
const json=v=>Response.json(v);
for(const [k,v] of Object.entries({SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:'synthetic-bot',TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_WRITE_DISABLED:'false'}))Deno.env.set(k,v);
globalThis.fetch=async(input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET';
 if(u.origin===local||u.origin===rest)return nativeFetch(input,opts);
 if(u.origin===target&&u.pathname.startsWith('/rest/v1/')){
  const h=new Headers(opts.headers);h.delete('authorization');h.delete('apikey');
  const r=await nativeFetch(rest+u.pathname.slice('/rest/v1'.length)+u.search,{...opts,headers:h});
  if(!r.ok)console.error('REST',method,u.pathname,r.status,await r.clone().text());
  return r;
 }
 if(u.hostname==='api.telegram.org'&&method==='POST'){
  const b=JSON.parse(opts.body);if(u.pathname.endsWith('/sendMessage'))messages.push(b);else if(u.pathname.endsWith('/answerCallbackQuery'))callbacks.push(b);else throw Error('unexpected telegram method');
  return json({ok:true,result:{message_id:messages.length||1}});
 }
 if(u.hostname==='api.github.com'&&method==='GET'&&u.pathname.includes('/branches/'))return json({commit:{sha:currentHead}});
 if(u.hostname==='app.all-hands.dev'){
  if(u.pathname.endsWith('/app-conversations/search')&&method==='GET')return json({items:tasks});
  if(u.pathname.endsWith('/app-conversations')&&method==='GET')return json(tasks.filter(t=>t.id===u.searchParams.get('ids')?.replaceAll('-','')));
  if(u.pathname.endsWith('/settings/profiles')&&method==='GET')return json({active_profile:profile.name,profiles:[profile]});
  if(u.pathname.endsWith('/switch_profile')&&method==='POST'){switches.push(JSON.parse(opts.body));return json({ok:true});}
 }
 if(u.hostname==='fixture.all-hands.dev'){
  assert.equal(new Headers(opts.headers).get('X-Session-API-Key'),'synthetic-session');
  if(u.pathname.endsWith('/model_router')&&method==='GET')return json({enabled:true,selection:{mode:'manual',manual_route_name:routeName},routes:[{name:routeName,model:routerBad?'unexpected/model':profile.model}]});
  if(u.pathname.endsWith('/events')&&method==='POST'){const id=u.pathname.split('/')[3];events.push({id,body:JSON.parse(opts.body)});tasks.find(t=>t.id===id).status='RUNNING';return json({accepted:true});}
  if(u.pathname.endsWith('/events/search')&&method==='GET')return json({items:[]});
 }
 unexpected.push(method+' '+u.hostname+u.pathname);throw Error('Forbidden upstream '+method+' '+u.hostname+u.pathname);
};
const serve=Deno.serve.bind(Deno);let server;Deno.serve=fn=>{server=serve({hostname:'127.0.0.1',port:8000},fn);return server};
await import('../../../supabase/functions/openhands-control-center/index.ts');
let next=100;
async function click(data,owner=123,secret='synthetic-webhook'){
 const id=++next;
 const r=await nativeFetch(local+'/functions/v1/openhands-control-center/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':secret},body:JSON.stringify({update_id:id,callback_query:{id:'cb'+id,from:{id:owner},message:{message_id:id,chat:{id:123,type:'private'}},data}})});
 return r.status;
}
const last=()=>messages.at(-1),button=()=>last()?.reply_markup?.inline_keyboard?.flat().find(b=>String(b.callback_data).startsWith('c:ln:'))?.callback_data;
async function ledger(id){const r=await nativeFetch(rest+'/ohcc_operations?task_id=eq.'+id+'&select=*');assert.equal(r.status,200);return await r.json();}
let checks=0;async function check(name,fn){await fn();console.log('PASS',name);checks++;}
try{
 let token;
 await check('H03 preview preserves exact branch/profile/model; no dispatch before confirm',async()=>{
  assert.equal(await click('a:ln:'+ids[0]),200);token=button();assert.match(token??'',/^c:ln:/);assert.match(last().text,/Ветка: cc7-owner-qa/);assert.ok(last().text.includes(profile.name)&&last().text.includes(profile.model));assert.equal(events.length,0);assert.equal((await ledger(ids[0])).length,0);
 });
 await check('H03 foreign owner and invalid webhook cannot confirm',async()=>{assert.equal(await click(token,124),200);assert.equal(await click(token,123,'wrong'),401);assert.equal(events.length,0);});
 await check('H03 confirm makes one actual handler POST to isolated runtime recorder and durable ACCEPTED',async()=>{
  assert.equal(await click(token),200);assert.equal(events.length,1,JSON.stringify(last()));assert.equal(events[0].id,ids[0]);assert.equal(events[0].body.run,true);assert.match(events[0].body.content[0].text,/RC18|STOP-GATE/);assert.ok(events[0].body.content[0].text.includes(head));const rows=await ledger(ids[0]);assert.equal(rows.length,1);assert.equal(rows[0].phase,'ACCEPTED');assert.equal(rows[0].http_status,200);assert.ok(rows[0].dispatch_started_at);assert.ok(events[0].body.content[0].text.includes(rows[0].request_id));assert.match(last().text,/Принято сервером/);
 });
 await check('H03 replay and RUNNING block duplicate event',async()=>{assert.equal(await click(token),200);assert.match(last().text,/устарело/);await click('a:ln:'+ids[0]);assert.match(last().text,/уже работает/);assert.equal(events.length,1);assert.equal((await ledger(ids[0])).length,1);});
 await check('H03 mismatched router rejects without runtime message',async()=>{routerBad=true;await click('a:ln:'+ids[1]);const t=button();assert.ok(t);await click(t);const rows=await ledger(ids[1]);assert.equal(rows.length,1);assert.equal(rows[0].phase,'REJECTED');assert.equal(rows[0].dispatch_started_at,null);assert.equal(events.length,1);assert.match(last().text,/MODEL_SWITCH_FAILED/);routerBad=false});
 await check('H03 changed GitHub HEAD invalidates pending confirmation',async()=>{await click('a:ln:'+ids[2]);const t=button();assert.ok(t);currentHead='e'.repeat(40);await click(t);assert.match(last().text,/изменились/);assert.equal((await ledger(ids[2])).length,0);assert.equal(events.length,1);});
 assert.equal(switches.length,2);assert.ok(switches.every(s=>s.profile_name===profile.name));assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({criterion:'H03',checks,recordedDispatches:events.length,externalWrites:0,scope:'native Deno webhook, disposable PostgreSQL + PostgREST, Telegram/GitHub/OpenHands runtime recorders'}));
}finally{await server.shutdown();}
