import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {buildEntry,crc32} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
// Actual ZIP bytes and real Git commit/blob/ancestry created in a disposable local
// repository. Exact application Request/Response handler, synthetic signed owner,
// PostgREST/GitHub/Telegram HTTP doubles. No external service calls or deployment.
const dir=mkdtempSync(join(tmpdir(),'ohcc-build-delivery-'));
const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
const write=(name,body)=>{const path=join(dir,name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,body)};
const repo='tctrust24/OPENHANDS-CONTROL-CENTER',target='https://ebhvdcncwxymbonwonzh.supabase.co',token='test-bot-token';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let handler,calls=[],telegram=[],mode='ok',row,source,artifact,zip,entry,registry=[],writes=0;
const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_V7_REPORTS_ENABLED:'true',OHCC_WRITE_DISABLED:'true'};
try{
 git('init','-q');
 write('index.html','<!doctype html><title>Fixture</title>');write('supabase/functions/openhands-control-center/index.ts','export {};');write('.ohcc/v7/VERSION','7.0.0\n');
 git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','source');
 source=git('rev-parse','HEAD');
 write('QA-REPORT.md','# Fixture QA\nCommit '+source+'\nVersion 7.0.0\n');
 mkdirSync(join(dir,'dist'));
 execFileSync('python3',['-c','import zipfile; names=["index.html","supabase/functions/openhands-control-center/index.ts",".ohcc/v7/VERSION","QA-REPORT.md"]; z=zipfile.ZipFile("dist/ohcc-test.zip","w",zipfile.ZIP_DEFLATED); [z.write(n,n) for n in names]; z.close()'],{cwd:dir});
 zip=new Uint8Array(readFileSync(join(dir,'dist/ohcc-test.zip')));
 entry=await buildEntry({channel:'TEST',bytes:zip,version:'7.0.0',testedCommit:source,head:source,qaReport:'QA-REPORT.md'});
 write('dist/manifest.json',JSON.stringify(entry));git('add','dist');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','artifact');
 artifact=git('rev-parse','HEAD');
 row={channel:'TEST',version:entry.version,tested_commit:source,source_sha256:entry.sourceSha256,artifact_sha256:entry.sha256,crc32:entry.crc32,files:entry.files,file_hashes:entry.fileHashes,payload:{...entry,repository:repo,artifactCommit:artifact}};registry=[row];
 globalThis.Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
 globalThis.fetch=async (input,opts={})=>{
  const u=new URL(input),method=opts.method??'GET';calls.push([u.hostname,u.pathname,method]);
  if(u.origin===target&&u.pathname.endsWith('/ohcc_v7_builds')){
   if(method==='POST'){
    writes++;const input=JSON.parse(opts.body);
    assert.equal(input.channel,'TEST');assert.equal(input.payload.repository,repo);assert.equal(input.payload.artifactCommit,artifact);assert.deepEqual(input.file_hashes,entry.fileHashes);
    if(registry.length)return Response.json({message:'already exists'},{status:409});
    registry=[input];
    if(mode==='registry-uncertain')throw new TypeError('Fixture transport error after commit');
    return new Response(null,{status:201});
   }
   assert.equal(method,'GET');if(u.searchParams.has('artifact_sha256'))assert.equal(u.searchParams.get('artifact_sha256'),'eq.'+entry.sha256);
   if(!registry.length)return Response.json([]);const current=registry[0],p={...current.payload};
   if(mode==='missing-pin')delete p.artifactCommit;
   if(mode==='partial')p.canonicalFullMatrix=false;
   if(mode==='wrong-size')p.size++;
   return Response.json(mode==='duplicate'?[current,current]:[{...current,payload:p}]);
  }
  if(u.origin==='https://api.github.com'){
   assert.equal(method,'GET');assert.ok(u.pathname.startsWith('/repos/'+repo+'/'));
   const path=u.pathname.slice(('/repos/'+repo).length);
   if(path.startsWith('/compare/')){
    const [a,b]=path.split('/').pop().split('...');
    if(mode==='bad-ancestry')return Response.json({status:'diverged',base_commit:{sha:a},merge_base_commit:{sha:b},behind_by:1,ahead_by:1});
    const merge=git('merge-base',a,b),ahead=Number(git('rev-list','--count',a+'..'+b)),behind=Number(git('rev-list','--count',b+'..'+a));
    return Response.json({status:a===b?'identical':'ahead',base_commit:{sha:a},merge_base_commit:{sha:merge},ahead_by:ahead,behind_by:behind});
   }
   if(path.startsWith('/git/trees/')){
    const sha=path.split('/').pop();assert.ok([source,artifact].includes(sha));
    const tree=git('ls-tree','-r','-l',sha).split('\n').map(line=>{const [meta,name]=line.split('\t');const [mode,type,sha,size]=meta.trim().split(/\s+/);return {mode,type,sha,size:Number(size),path:name};});
    if(mode==='source-drift'&&sha===source)tree.find(x=>x.path==='index.html').sha='d'.repeat(40);
    return Response.json({tree,truncated:false});
   }
   if(path.startsWith('/git/blobs/')){
    const sha=path.split('/').pop(),bytes=execFileSync('git',['cat-file','blob',sha],{cwd:dir});
    if(mode==='zip-corrupt'&&bytes.length===zip.length)bytes[30]^=1;
    return Response.json({sha,size:bytes.length,encoding:'base64',content:bytes.toString('base64')});
   }
  }
  if(u.origin==='https://api.telegram.org'){
   assert.equal(method,'POST');assert.match(u.pathname,/\/sendDocument$/);telegram.push(opts.body);
   if(mode==='telegram-error')return Response.json({ok:false},{status:502});
   return Response.json({ok:true,result:{message_id:7}});
  }
  throw Error('Unexpected mocked request '+u.origin+u.pathname);
 };
 await import('../../../supabase/functions/openhands-control-center/index.ts');
 const signed=(id=123)=>{const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id})});const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(data).digest('hex'));return p.toString()};
 const req=(action='v7_build_file',over={})=>handler(new Request(target+'/functions/v1/openhands-control-center',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,channel:'TEST',version:entry.version,sha256:entry.sha256,initData:signed(),...over})}));
 let n=0;async function test(name,fn){mode='ok';calls=[];telegram=[];writes=0;await fn();n++;console.log('PASS '+name)}
 await test('owner listing advertises only an eligible registered artifact, no internal payload',async()=>{const r=await req('v7_builds');const b=await r.json();assert.equal(b.builds[0].downloadAvailable,true);assert.equal(b.builds[0].sha256,entry.sha256);assert.doesNotMatch(JSON.stringify(b),/artifactCommit|payload|download":/);});
 await test('authenticated binary download returns exact real verified ZIP',async()=>{const r=await req();assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/zip');const body=new Uint8Array(await r.arrayBuffer());assert.equal(hash(body),entry.sha256);assert.equal(crc32(body),entry.crc32);assert.deepEqual(body,zip);assert.equal(telegram.length,0);assert.ok(calls.every(c=>c[2]==='GET'));});
 await test('unauthorized and STORE requests cannot read or send files',async()=>{assert.equal((await req('v7_build_file',{initData:signed(999)})).status,401);assert.equal((await req('v7_build_file',{channel:'STORE'})).status,400);assert.equal(calls.length,0);});
 await test('duplicate or incomplete registry, partial QA and changed size all fail closed',async()=>{for(const m of ['duplicate','missing-pin','partial','wrong-size']){mode=m;const r=await req();assert.ok(r.status>=400,m);assert.notEqual(r.headers.get('content-type'),'application/zip');}assert.equal(telegram.length,0);});
 await test('false ancestry, changed source tree and corrupt GitHub ZIP are refused',async()=>{for(const m of ['bad-ancestry','source-drift','zip-corrupt']){mode=m;const r=await req();assert.ok(r.status>=400,m);assert.notEqual(r.headers.get('content-type'),'application/zip');}assert.equal(telegram.length,0);});
 await test('Telegram delivery requires explicit confirmation without side effects',async()=>{assert.equal((await req('v7_build_send')).status,403);assert.equal(calls.length,0);});
 await test('explicit delivery sends verified ZIP only to configured owner',async()=>{const r=await req('v7_build_send',{approved:true,chatId:'999'});assert.equal(r.status,200);assert.equal((await r.json()).delivered,true);assert.equal(telegram.length,1);const form=telegram[0];assert.equal(form.get('chat_id'),'123');const f=form.get('document');assert.equal(f.name,'ohcc-test.zip');assert.equal(hash(new Uint8Array(await f.arrayBuffer())),entry.sha256);assert.match(form.get('caption'),/не STORE/);});
 await test('Telegram error never reports delivery',async()=>{mode='telegram-error';const r=await req('v7_build_send',{approved:true});assert.ok(r.status>=400);assert.notEqual((await r.json()).delivered,true);assert.equal(telegram.length,1);});
 await test('registration fails closed unless writes, feature and owner confirmation are enabled',async()=>{const details={repository:repo,artifactCommit:artifact,testedCommit:source,approved:true};assert.equal((await req('v7_build_register',details)).status,403);env.OHCC_WRITE_DISABLED='false';assert.equal((await req('v7_build_register',{...details,approved:false})).status,403);assert.equal((await req('v7_build_register',{...details,channel:'STORE'})).status,400);assert.equal(calls.length,0);assert.equal(writes,0);});
 await test('registers genuine TEST manifest, reads back exact row, replays without duplicate',async()=>{const details={repository:repo,artifactCommit:artifact,testedCommit:source,approved:true};registry=[];const first=await req('v7_build_register',details);assert.equal(first.status,200);assert.equal((await first.json()).registered,true);assert.equal(writes,1);const next=await req('v7_build_register',details);assert.equal(next.status,200);assert.equal((await next.json()).replay,true);assert.equal(writes,1);assert.equal(registry.length,1);assert.equal((await req()).status,200);});
 await test('ambiguous successful insertion is reconciled without a retry',async()=>{registry=[];mode='registry-uncertain';const r=await req('v7_build_register',{repository:repo,artifactCommit:artifact,testedCommit:source,approved:true});assert.equal(r.status,200);assert.equal((await r.json()).registered,true);assert.equal(writes,1);});
 await test('conflicting registered identity is not overwritten',async()=>{registry=[{...row,payload:{...row.payload,artifactCommit:'a'.repeat(40)}}];const r=await req('v7_build_register',{repository:repo,artifactCommit:artifact,testedCommit:source,approved:true});assert.equal(r.status,409);assert.equal(writes,0);registry=[row];env.OHCC_WRITE_DISABLED='true';});
 await test('disabled flag refuses download before upstream access',async()=>{env.OHCC_V7_REPORTS_ENABLED='false';assert.equal((await req()).status,403);assert.equal(calls.length,0);});
 console.log(JSON.stringify({cases:n,scope:'actual handler, ZIP and local Git objects; synthetic upstream HTTP transports; no live Telegram/Deno/PostgreSQL'}));
}finally{rmSync(dir,{recursive:true,force:true});}
