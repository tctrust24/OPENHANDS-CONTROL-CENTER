// Independent G09/K03 integration: exact server handler in a Node TS runtime, actual
// HTTP loopback, persistent SQLite test adapter, actual published ZIP and immutable
// GitHub tree/compare captures. Upstream GitHub/OpenHands are replayed from pins.
// NOT a substitute for native Deno/PostgREST/PostgreSQL acceptance. No external writes.
import assert from 'node:assert/strict';
import {qaRequest,qaContent} from './fixtures/defect-qa-fixture.mjs';
import {createServer} from 'node:http';
import {createHmac,createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
const dirArg=process.argv.find(x=>x.startsWith('--archive-dir='))?.slice(14)??(existsSync('dist/ohcc-test.zip')?'dist':'published-dist');
const fixture=JSON.parse(readFileSync(new URL('./fixtures/cc7-published-build-pins.json',import.meta.url)));
function pinned(path){
 const pin=fixture.artifactTree.tree.find(x=>x.path==='dist/'+path);
 const sha=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 let bytes;try{bytes=readFileSync(join(dirArg,path))}catch{}
 if(!bytes||sha(bytes)!==pin.sha)bytes=execFileSync('git',['show',fixture.artifact+':dist/'+path],{maxBuffer:10*1024*1024});
 assert.equal(sha(bytes),pin.sha,'actual GitHub blob pin '+path);return bytes;
}
const manifestBytes=pinned('manifest.json'),manifest=JSON.parse(manifestBytes),zip=pinned('ohcc-test.zip');
const repository=fixture.repository,token='synthetic-integration-token',task='ab'.repeat(16),target='https://ebhvdcncwxymbonwonzh.supabase.co';
const handlerPath=new URL('../../../supabase/functions/openhands-control-center/index.ts',import.meta.url);
const copy=o=>structuredClone(o);
const blobMap=new Map([[fixture.artifactTree.tree.find(x=>x.path==='dist/manifest.json').sha,manifestBytes],[fixture.artifactTree.tree.find(x=>x.path==='dist/ohcc-test.zip').sha,zip]]);
function sign(owner='123'){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:owner})});
 const check=[...p].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(token).digest()).update(check).digest('hex'));return p.toString();
}
const worker=process.argv.includes('--worker');
if(worker){
 const db=new DatabaseSync(process.argv[process.argv.indexOf('--worker')+1]);
 db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS defects(project_id TEXT NOT NULL,number TEXT NOT NULL,state TEXT NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(project_id,number),CHECK(json_extract(payload,'$.state') IS state)); CREATE TABLE IF NOT EXISTS defect_counters(project_id TEXT PRIMARY KEY,last INTEGER NOT NULL);`);
 let mode='normal',handler,base;
 const nativeFetch=globalThis.fetch.bind(globalThis);
 const env={SUPABASE_URL:target,TELEGRAM_BOT_TOKEN:token,TELEGRAM_OWNER_ID:'123',TELEGRAM_WEBHOOK_SECRET:'synthetic-webhook',OPENHANDS_API_KEY:'synthetic-oh',SUPABASE_SERVICE_ROLE_KEY:'synthetic-db',OHCC_V7_DEFECTS_ENABLED:'true',OHCC_WRITE_DISABLED:'false'};
 globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn}};
 globalThis.fetch=async (input,options={})=>{
  const u=new URL(input);let path;
  if(u.hostname==='api.github.com'&&(options.method??'GET')==='GET')path='/__github'+u.pathname+u.search;
  else if(u.hostname==='app.all-hands.dev'&&(options.method??'GET')==='GET')path='/__oh'+u.pathname+u.search;
  else if(u.origin===target&&(u.pathname.startsWith('/rest/v1/ohcc_v7_defects')||u.pathname==='/rest/v1/rpc/ohcc_v7_next_defect_number'))path='/__db'+u.pathname+u.search;
  else throw Error('Forbidden upstream in integration QA: '+u.hostname+u.pathname);
  return nativeFetch(base+path,{...options,redirect:'error'});
 };
 await import(handlerPath.href);
 function row(r){return {...r,payload:JSON.parse(r.payload)}}
 async function reply(req){
  const u=new URL(req.url,base),body=Buffer.concat(await Array.fromAsync(req));
  const j=v=>Response.json(v);
  if(u.pathname==='/__control'&&req.method==='POST'){mode=JSON.parse(body).mode;return j({mode})}
  if(u.pathname.startsWith('/__github/')){
   const path=u.pathname.replace('/__github/repos/'+repository,'');
   if(path.startsWith('/contents/')){const a=u.searchParams.get('ref')===fixture.artifact?qaContent(repository,decodeURIComponent(path.slice('/contents/'.length)),mode):null;return a?j(a):new Response('missing',{status:404});}
   if(path.startsWith('/branches/'))return j({commit:{sha:mode==='stale'?fixture.stale:fixture.artifact}});
   if(path.startsWith('/git/trees/')){
    const sha=path.split('/').pop();let t=copy(sha===fixture.source?fixture.sourceTree:sha===fixture.artifact?fixture.artifactTree:sha===fixture.stale?fixture.staleTree:null);
    if(!t)return j({truncated:true,tree:[]});
    if(mode==='missing_manifest'&&sha===fixture.artifact)t.tree=t.tree.filter(x=>x.path!=='dist/manifest.json');
    if(mode==='source_pin_changed'&&sha===fixture.source)t.tree.find(x=>x.path==='index.html').sha='0'.repeat(40);
    if(mode==='source_tree_truncated'&&sha===fixture.source)t.truncated=true;
    return j(t);
   }
   if(path.startsWith('/git/blobs/')){
    const sha=path.split('/').pop(),orig=blobMap.get(sha);if(!orig)return new Response('missing',{status:404});let bytes=Buffer.from(orig);
    if(mode==='zip_corruption'&&bytes.length===zip.length)bytes[30]^=1;
    return j({sha,size:bytes.length,encoding:'base64',content:bytes.toString('base64')});
   }
   if(path.startsWith('/compare/')){
    const [a,b]=path.split('/').pop().split('...');
    if(mode==='bad_ancestry')return j({status:'diverged',base_commit:{sha:a},merge_base_commit:{sha:'0'.repeat(40)},behind_by:1,ahead_by:1});
    const c=a===fixture.source&&b===fixture.artifact?fixture.sourceArtifact:a===fixture.source&&b===fixture.source?fixture.sourceSame:a===fixture.source&&b===fixture.stale?fixture.sourceStale:null;
    return c?j(c):new Response('not captured',{status:404});
   }
   return new Response('unknown GitHub',{status:404});
  }
  if(u.pathname.startsWith('/__oh/')){
   if(u.pathname.endsWith('/app-conversations'))return j([{id:task,selected_repository:repository,selected_branch:'ohcc-v7-development',status:'FINISHED',sandbox_status:'PAUSED'}]);
   return new Response('unknown upstream',{status:404});
  }
  if(u.pathname==='/__db/rest/v1/rpc/ohcc_v7_next_defect_number'){const p=JSON.parse(body).p_project;if(mode==='counter_unavailable')return new Response('unavailable',{status:503});const row=db.prepare('INSERT INTO defect_counters VALUES (?,1) ON CONFLICT(project_id) DO UPDATE SET last=last+1 RETURNING last').get(p);return j(String(row.last).padStart(4,'0'));}
  if(u.pathname.startsWith('/__db/')){
   const get=k=>u.searchParams.get(k)?.replace(/^eq\./,'');
   const project=get('project_id'),number=get('number'),state=get('state'),updated=get('updated_at');
   if(req.method==='GET')return j(db.prepare('SELECT * FROM defects WHERE project_id=? ORDER BY number DESC LIMIT 200').all(project).map(row));
   const data=JSON.parse(body);
   if(req.method==='POST'){
    try{db.prepare('INSERT INTO defects VALUES (?,?,?,?,?)').run(data.project_id,data.number,data.state,JSON.stringify(data.payload),new Date().toISOString());return new Response(null,{status:201})}catch{return new Response('conflict',{status:409})}
   }
   if(req.method==='PATCH'){
    if(mode==='cas_zero')return j([]);
    const result=db.prepare('UPDATE defects SET state=?,payload=?,updated_at=? WHERE project_id=? AND number=? AND state=? AND updated_at=?').run(data.state,JSON.stringify(data.payload),data.updated_at,project,number,state,updated);
    return j(result.changes===1?[row(db.prepare('SELECT * FROM defects WHERE project_id=? AND number=?').get(project,number))]:[]);
   }
   return new Response('method',{status:405});
  }
  return handler(new Request(base+req.url,{method:req.method,headers:req.headers,body:body.length?body:undefined}));
 }
 const server=createServer(async(req,res)=>{try{const r=await reply(req);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch(e){res.writeHead(500);res.end(String(e))}});
 server.listen(0,'127.0.0.1',()=>{base='http://127.0.0.1:'+server.address().port;console.log('READY '+base)});
 process.on('SIGTERM',()=>server.close(()=>{db.close();process.exit(0)}));
}else{
 const dir=mkdtempSync(join(tmpdir(),'cc7-owner-db-')),dbPath=join(dir,'defects.sqlite');let child,base,passed=0;
 async function start(){child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--worker',dbPath,'--archive-dir='+resolve(dirArg)],{stdio:['ignore','pipe','inherit']});base=await new Promise((ok,fail)=>{let buf='';let timer=setTimeout(()=>fail(Error('worker startup timeout')),15000);child.stdout.on('data',d=>{buf+=d.toString();let m=buf.match(/READY (http:\/\/127\.0\.0\.1:\d+)/);if(m){clearTimeout(timer);ok(m[1])}});child.once('exit',c=>{clearTimeout(timer);fail(Error('worker exited '+c))})});}
 async function stop(){if(!child||child.exitCode!==null)return;const done=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await done;child=null;}
 const check=async(id,fn)=>{await fn();console.log('PASS',id);passed++};
 async function request(op,extra={},owner='123'){const r=await fetch(base+'/functions/v1/openhands-control-center',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:sign(owner),action:'v7_defects',projectKey:repository,op,...extra})});return {status:r.status,...await r.json()}}
 const mode=async m=>{await fetch(base+'/__control',{method:'POST',body:JSON.stringify({mode:m})})};
 const read=async n=>(await request('list')).defects.find(d=>d.number===n);
 const set={number:'0001',buildSha:fixture.source,artifactCommit:fixture.artifact,artifactSha256:manifest.sha256,version:manifest.version};
 async function deny(label,values={},m='normal',code=400,pattern=null){await mode(m);await check(label,async()=>{const r=await request('build',{...set,...values});assert.equal(r.status,code,JSON.stringify(r));if(pattern)assert.match(r.message??r.error??JSON.stringify(r),pattern);assert.equal((await read('0001')).state,'VERIFIED')});await mode('normal')}
 try{
  await start();
  await check('G01/G02 creates defect from panel without caller reporter; authenticated owner persisted',async()=>{const r=await request('create',{title:'Crash on export',description:'Reproduce on test',severity:'MAJOR',kind:'TEXT',reporter:'forged-owner'});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.defect.reporter,'123');assert.equal(r.defect.number,'0001');assert.equal((await read('0001')).state,'OPEN')});
  await check('G03 counter unavailable fails closed without allocating a row',async()=>{await mode('counter_unavailable');const r=await request('create',{title:'Counter refused',severity:'MAJOR',kind:'TEXT'});assert.equal(r.ok,false);await mode('normal');assert.deepEqual((await request('list')).defects.map(x=>x.number),['0001']);});
  await check('G09 cannot include OPEN or unauthorized owner',async()=>{assert.equal((await request('build',set)).status,400);assert.equal((await request('list',{},'124')).status,401);assert.equal((await read('0001')).state,'OPEN')});
  await check('G08 durable assigned/fixed/verified transitions',async()=>{for(const [op,data,state] of [['assign',{developer:task},'ASSIGNED'],['fix',{commit:fixture.source},'FIXED'],['verify',qaRequest(repository,'0001',fixture.source,'PASS','first-pass',fixture.artifact),'VERIFIED']]){const r=await request(op,{number:'0001',...data});assert.equal(r.status,200,JSON.stringify(r));assert.equal((await read('0001')).state,state)}});
  await check('G08 failed QA evidence survives restart and later successful re-QA',async()=>{
    const created=await request('create',{title:'Repeat QA failure',severity:'MAJOR',kind:'TEXT'});assert.equal(created.status,200);
    const number=created.defect.number;const failProof=qaRequest(repository,number,fixture.source,'FAIL','first-fail',fixture.artifact),passProof=qaRequest(repository,number,fixture.source,'PASS','second-pass',fixture.artifact);
    assert.equal((await request('fix',{number,commit:fixture.source})).status,400);
    assert.equal((await request('assign',{number,developer:task})).status,200);
    assert.equal((await request('fix',{number,commit:'not-a-sha'})).status,400);
    assert.equal((await request('fix',{number,commit:fixture.source})).status,200);
    assert.equal((await request('verify',{number,result:'FAIL',evidence:'   '})).status,400);
    assert.equal((await request('verify',{number,...failProof})).status,200);
    let d=await read(number);assert.equal(d.state,'REOPENED');assert.equal(d.qaFailedEvidence,failProof.qaProof.path);assert.equal(d.qaResult,'FAIL');
    assert.equal(d.qaAttempts[0].fixCommit,fixture.source);assert.equal(d.qaAttempts[0].evidence,failProof.qaProof.path);
    assert.equal((await request('close',{number,reason:'early'})).status,400);
    await stop();await start();d=await read(number);assert.equal(d.qaAttempts[0].evidence,failProof.qaProof.path);
    assert.equal((await request('assign',{number,developer:task})).status,200);
    assert.equal((await request('fix',{number,commit:fixture.source})).status,200);
    assert.equal((await request('verify',{number,...passProof})).status,200);
    d=await read(number);assert.equal(d.state,'VERIFIED');assert.equal(d.qaEvidence,passProof.qaProof.path);assert.equal(d.qaResult,'PASS');assert.equal(d.qaProof.reportSha256,passProof.qaProof.sha256);assert.equal(d.qaAttempts[0].proof.reportSha256,failProof.qaProof.sha256);
    assert.deepEqual(d.qaAttempts.map(x=>[x.result,x.evidence]),[['FAIL',failProof.qaProof.path],['PASS',passProof.qaProof.path]]);
    assert.equal((await request('verify',{number,result:'PASS',evidence:'overwrite'})).status,400);
    assert.equal((await read(number)).qaAttempts.length,2);
  });
  await check('K03 actual published bytes and source pins preview via real handler HTTP',async()=>{const r=await request('build_preview',{number:'0001',taskId:task});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.build.testedCommit,fixture.source);assert.equal(r.build.artifactCommit,fixture.artifact);assert.equal(r.build.artifactSha256,manifest.sha256);assert.equal(r.build.crc32,manifest.crc32);assert.equal(r.build.files,manifest.files);assert.equal((await read('0001')).state,'VERIFIED')});
  await deny('G09 no separate artifact commit',{artifactCommit:''});
  await deny('K03 wrong source SHA',{buildSha:'c'.repeat(40)});
  await deny('K03 wrong version',{version:'9.0.0'});
  await deny('K03 wrong artifact SHA',{artifactSha256:'c'.repeat(64)});
  await deny('K03 missing manifest',{},'missing_manifest');
  await deny('K03 corrupted actual ZIP',{},'zip_corruption');
  await deny('K03 forged source blob pin',{},'source_pin_changed');
  await deny('K03 truncated source tree',{},'source_tree_truncated');
  await deny('G09 ancestry refusal',{},'bad_ancestry');
  await deny('K03 real stale published artifact at eef37e1 refused',{artifactCommit:fixture.stale},'normal',400,/PUBLISHED_SOURCE_DRIFT/);
  await deny('G09 no false success on zero-row compare-and-swap',{},'cas_zero',409);
  await check('G09 actual ZIP inclusion persists complete identities through HTTP and SQL',async()=>{const r=await request('build',{...set,taskId:task});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.defect.state,'IN_BUILD');const d=await read('0001');assert.equal(d.state,'IN_BUILD');assert.equal(d.build.testedCommit,fixture.source);assert.equal(d.build.artifactCommit,fixture.artifact);assert.equal(d.build.artifactSha256,manifest.sha256);assert.equal(d.build.sourceSha256,manifest.sourceSha256);assert.equal(d.build.crc32,manifest.crc32);assert.equal(d.history.at(-1).state,'IN_BUILD')});
  await stop();await start();
  await check('G09 IN_BUILD survives handler+database restart',async()=>{const d=await read('0001');assert.equal(d.state,'IN_BUILD');assert.equal(d.build.artifactSha256,manifest.sha256);assert.equal(d.build.artifactCommit,fixture.artifact)});
  await check('G10 close and reopen preserve history, clear build binding',async()=>{assert.equal((await request('close',{number:'0001'})).status,400);assert.equal((await request('close',{number:'0001',reason:'Owner accepted'})).status,200);assert.equal((await read('0001')).state,'CLOSED');assert.equal((await request('reopen',{number:'0001'})).status,400);assert.equal((await request('reopen',{number:'0001',reason:'Regression reproduced'})).status,200);const d=await read('0001');assert.equal(d.state,'REOPENED');assert.equal(d.build,null);assert.deepEqual(d.history.map(x=>x.state),['OPEN','ASSIGNED','FIXED','VERIFIED','IN_BUILD','CLOSED','REOPENED'])});
  console.log(JSON.stringify({passed,scope:'actual handler via loopback HTTP; durable SQLite across process restart; actual ZIP and live GitHub tree/compare captures; upstream replay; not native Deno/PostgREST/PostgreSQL or final owner PASS'}));
 }finally{await stop();rmSync(dir,{recursive:true,force:true})}
}
