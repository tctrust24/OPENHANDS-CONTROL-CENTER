import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
const target='https://ebhvdcncwxymbonwonzh.supabase.co',token='synthetic-bot';
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_V7_REPORTS_ENABLED:'true',OHCC_WRITE_DISABLED:'true'};
let handler,calls=[],tampered=false,malformed=false;
const row={channel:'TEST',version:'7.0.0',tested_commit:'a'.repeat(40),source_sha256:'b'.repeat(64),artifact_sha256:'c'.repeat(64),crc32:123,files:50,created_at:'2027-01-02T00:00:00Z'};
row.payload={channel:row.channel,version:row.version,testedCommit:row.tested_commit,sourceSha256:row.source_sha256,sha256:row.artifact_sha256,crc32:row.crc32,files:50,size:456,ancestry:'SAME_COMMIT',builtAt:row.created_at,internal:'SECRET_SENTINEL',download:'https://untrusted.invalid/token'};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input);calls.push({url:u.href,method:opts.method??'GET'});
 assert.equal(u.origin,target);assert.equal(u.pathname,'/rest/v1/ohcc_v7_builds');assert.equal(opts.method??'GET','GET');
 assert.notEqual(u.searchParams.get('select'),'*');
 if(malformed)return Response.json({});
 return Response.json([{...row,payload:{...row.payload,sha256:tampered?'d'.repeat(64):row.payload.sha256}}]);
};
await import('../../../supabase/functions/openhands-control-center/index.ts');
function signed(owner){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:owner})});
 const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',secret).update(data).digest('hex'));return p.toString();
}
async function request(initData){calls=[];let r=await handler(new Request(target+'/functions/v1/openhands-control-center',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'v7_builds',initData})}));return {status:r.status,body:await r.json()};}
let r=await request(undefined);assert.equal(r.status,401);assert.equal(calls.length,0);console.log('PASS missing authorization rejected');
r=await request(signed(999));assert.equal(r.status,401);assert.equal(calls.length,0);console.log('PASS foreign identity rejected');
r=await request(signed(123));assert.equal(r.status,200);assert.equal(calls.length,1);assert.equal(r.body.readOnly,true);assert.equal(r.body.builds[0].sha256,row.artifact_sha256);assert.equal(r.body.builds[0].testedCommit,row.tested_commit);assert.equal(r.body.builds[0].size,456);assert.doesNotMatch(JSON.stringify(r.body),/SECRET_SENTINEL|untrusted\.invalid|payload/);console.log('PASS signed owner reads projected SQL record with writes disabled and no arbitrary payload');
tampered=true;r=await request(signed(123));assert.equal(r.status,502);assert.ok(!r.body.builds);tampered=false;console.log('PASS inconsistent artifact identity fails closed');
malformed=true;r=await request(signed(123));assert.equal(r.status,502);malformed=false;console.log('PASS malformed DB response fails closed');
env.OHCC_V7_REPORTS_ENABLED='false';r=await request(signed(123));assert.equal(r.status,403);assert.equal(calls.length,0);console.log('PASS feature disabled by default');
console.log(JSON.stringify({cases:6,scope:'actual Request/Response handler, Deno shim, synthetic PostgREST'}));
