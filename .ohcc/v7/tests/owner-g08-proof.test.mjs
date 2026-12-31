import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyDefectQA} from '../../../supabase/functions/openhands-control-center/v7/defect-qa.mjs';
import {qaRequest,qaContent} from './fixtures/defect-qa-fixture.mjs';
const repository='owner/project',fix='b'.repeat(40),commit='c'.repeat(40),number='0001';
const defect={repository,number,fixCommit:fix,state:'FIXED',qaAttempts:[]};
const req=qaRequest(repository,number,fix,'PASS','run-1',commit);
function read(path,ref,mode){assert.equal(ref,commit);const a=qaContent(repository,path,mode);if(!a)return null;const bytes=Buffer.from(a.content,'base64');return {bytes,hash:createHash('sha256').update(bytes).digest('hex')};}
const base={defect,repository,result:'PASS',claim:req.qaProof,reviewer:'123',safePath:p=>typeof p==='string'&&p.startsWith('.ohcc/qa/')&&!p.includes('..'),ancestor:async(a,b)=>a===fix&&b===commit,readArtifact:async(p,r)=>read(p,r)};
let n=0;async function reject(name,over){await assert.rejects(verifyDefectQA({...base,...over}),/G08:/);console.log('PASS',name);n++;}
const proof=await verifyDefectQA(base);assert.equal(proof.testedCommit,fix);assert.equal(proof.reportSha256,req.qaProof.sha256);assert.equal(proof.reviewer,'123');console.log('PASS bound report and log');n++;
await reject('missing proof',{claim:undefined});
await reject('unapproved',{claim:{...req.qaProof,approved:false}});
await reject('unrelated evidence commit',{ancestor:async()=>false});
await reject('wrong report digest',{claim:{...req.qaProof,sha256:'0'.repeat(64)}});
await reject('wrong defect',{defect:{...defect,number:'0002'}});
await reject('wrong source',{defect:{...defect,fixCommit:'d'.repeat(40)},ancestor:async()=>true});
await reject('contradictory status',{result:'FAIL'});
await reject('duplicate run',{defect:{...defect,qaAttempts:[{proof}]}});
await reject('missing report',{readArtifact:async()=>null});
await reject('modified journal',{readArtifact:async(p,r)=>read(p,r,'qa_bad_log')});
await reject('path traversal',{claim:{...req.qaProof,path:'../evidence.json'}});
const failed=qaRequest(repository,number,fix,'FAIL','run-2',commit);const f=await verifyDefectQA({...base,result:'FAIL',claim:failed.qaProof});assert.equal(f.result,'FAIL');console.log('PASS bound failed QA');n++;
console.log(JSON.stringify({criterion:'G08',checks:n}));
