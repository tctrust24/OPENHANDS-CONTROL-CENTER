import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot',id='a'.repeat(32),foreign='b'.repeat(32);
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_V7_REPORTS_ENABLED:'true',OHCC_WRITE_DISABLED:'true'};
let handler,calls=[],cross=false,wrongProject=false;
const now=new Date().toISOString();
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
const task={id,selected_repository:'tctrust24/Test',selected_branch:'main',status:'FINISHED',sandbox_status:'PAUSED'};
const row={task_id:id,event_id:'event-1',occurred_at:now,payload:{kind:'ErrorEvent',source:'github',error:'invalid api key sk-live-abcdefghijklmnopqrstuvwx',status:401,stage:'token: synthetic-hidden-stage',unrecognized:{secret:'NESTED_SECRET_SENTINEL'},token:'RAW_SECRET_SENTINEL'}};
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input),method=opts.method??'GET';calls.push({url:u.href,method});
 assert.equal(method,'GET','read-only route must not dispatch or write');
 if(u.hostname==='app.all-hands.dev'&&u.pathname.endsWith('/app-conversations'))return Response.json([{...task,id:wrongProject?foreign:id}]);
 if(u.origin===target&&u.pathname.endsWith('/ohcc_v7_events')){
  assert.equal(u.searchParams.get('task_id'),'eq.'+id);
  assert.match(u.searchParams.get('select'),/task_id/);
  return Response.json([{...row,task_id:cross?foreign:id},{task_id:id,event_id:'event-2',occurred_at:now,payload:{kind:'MessageEvent',text:'ordinary message'}},{...row,event_id:'event-3'}].slice(0,Number(u.searchParams.get('limit'))));
 }
 throw Error('Unexpected mocked route '+u.pathname);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(owner){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:owner})});
 const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update(data).digest('hex'));return p.toString();
}
async function request(data){calls=[];const r=await handler(new Request(target+'/functions/v1/openhands-control-center',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'v7_journal',id,...data})}));return {status:r.status,body:await r.json()};}
let r=await request({ownerTelegramId:'123'});assert.equal(r.status,401);assert.equal(calls.length,0);console.log('PASS unsigned owner ID refused before IO');
r=await request({initData:signed(999),ownerTelegramId:'123'});assert.equal(r.status,401);assert.equal(calls.length,0);console.log('PASS foreign signed identity refused');
r=await request({initData:signed(123),limit:2});assert.equal(r.status,200);assert.equal(r.body.entries.length,1);assert.equal(r.body.entries[0].journalEntry.code,'GITHUB');assert.equal(r.body.next,2);
assert.doesNotMatch(JSON.stringify(r.body),/RAW_SECRET_SENTINEL|NESTED_SECRET_SENTINEL|synthetic-hidden-stage|sk-live-abcdefghijklmnopqrstuvwx|ordinary message/);assert.equal(calls.length,2);console.log('PASS actual signed owner route, classified allowlisted journal, pagination and no writes');
r=await request({initData:signed(123),limit:1.5});assert.equal(r.status,400);assert.equal(calls.length,0);console.log('PASS fractional limit rejected before IO');
r=await request({initData:signed(123),limit:51});assert.equal(r.status,400);assert.equal(calls.length,0);console.log('PASS oversized limit rejected');
r=await request({initData:signed(123),offset:-1});assert.equal(r.status,400);assert.equal(calls.length,0);console.log('PASS invalid offset rejected');
cross=true;r=await request({initData:signed(123)});assert.equal(r.status,502);assert.ok(!r.body.entries);cross=false;console.log('PASS cross-project storage row rejected');
wrongProject=true;r=await request({initData:signed(123)});assert.notEqual(r.status,200);assert.equal(calls.length,1);wrongProject=false;console.log('PASS mismatched provider identity refused before DB');
env.OHCC_V7_REPORTS_ENABLED='false';r=await request({initData:signed(123)});assert.equal(r.status,403);assert.equal(calls.length,0);console.log('PASS reports stop flag honored');
console.log(JSON.stringify({passed:9,transport:'actual Request/Response handler, mocked provider and PostgREST',persistence:'NOT_VERIFIED'}));
