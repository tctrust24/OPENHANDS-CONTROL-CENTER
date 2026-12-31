// CC7.0 offline preflight: no network or production writes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import assert from 'node:assert/strict';
const ids=Object.entries({A:8,B:7,C:10,D:8,E:8,F:10,G:10,H:8,I:10,J:14,K:8,L:8}).flatMap(([k,n])=>Array.from({length:n},(_,i)=>k+String(i+1).padStart(2,'0')));
const phases=['I00','I01','I02','I03','I04','I05'];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const hex=(s,n)=>typeof s==='string' && s.length===n && /^[a-f0-9]+$/.test(s);
export function verify(m,root){
  const errors=[];
  const fail=s=>errors.push(s);
  if (!m || typeof m!=='object') return {ready:false,errors:['missing manifest']};
  if(m.schema!=='cc7.implementation.preflight.v1')fail('wrong schema');
  if(!hex(m.candidate?.commit,40)||!hex(m.candidate?.tree,40)||!hex(m.candidate?.codeSha256,64))fail('invalid candidate identity');
  if(m.stopGate!=='RC18'||m.cost!=='ZERO COST')fail('missing locks');
  const base=fs.realpathSync(root);
  function proof(p,label){
    try{
      if(!p||typeof p.path!=='string'||path.isAbsolute(p.path)||!hex(p.sha256,64))throw Error('invalid path/hash');
      const f=fs.realpathSync(path.resolve(base,p.path));
      if(!f.startsWith(base+path.sep)||!fs.statSync(f).isFile())throw Error('outside evidence directory/not a file');
      const bytes=fs.readFileSync(f);
      if(!bytes.length||hash(bytes)!==p.sha256)throw Error('empty or SHA256 mismatch');
    }catch(e){fail(label+': '+e.message);}
  }
  function checkRows(rows,expected,kind){
    if(!Array.isArray(rows)){fail(kind+' missing');return;}
    const seen=new Set();
    for(const r of rows){
      if(!r||!expected.includes(r.id)||seen.has(r.id)){fail(kind+' unexpected/duplicate ID '+r?.id);continue;}
      seen.add(r.id);
      if(r.status!=='PASS'||r.rc!==0||r.codeSha256!==m.candidate?.codeSha256||r.tree!==m.candidate?.tree)fail(kind+' '+r.id+' not PASS on candidate');
      if(typeof r.command!=='string'||!r.command.trim()||typeof r.reviewer!=='string'||!r.reviewer.trim()||!Number.isFinite(Date.parse(r.finishedAt)))fail(kind+' '+r.id+' missing provenance');
      if(kind==='criteria'&&r.origin!=='independent')fail(kind+' '+r.id+' not independent');
      if(!Array.isArray(r.evidence)||!r.evidence.length)fail(kind+' '+r.id+' missing evidence');
      else for(const p of r.evidence)proof(p,kind+' '+r.id);
    }
    for(const id of expected)if(!seen.has(id))fail(kind+' missing '+id);
  }
  checkRows(m.criteria,ids,'criteria');
  checkRows(m.phases,phases,'phases');
  for(const name of ['sourceManifest','artifactManifest','backupManifest','rollbackLog','regressionLog','productionInventory'])proof(m[name],name);
  if(!hex(m.publishedOwnerQAHead,40))fail('invalid published owner QA HEAD');
  return {ready:errors.length===0,errors,requiredCriteria:ids.length,requiredPhases:phases.length,meaning:'structural preflight only; RC18 owner approval and live acceptance still required'};
}
function selftest(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cc7-gate-'));
  try{
    fs.writeFileSync(path.join(dir,'evidence.log'),'SYNTHETIC TEST FIXTURE ONLY\n');
    const proof={path:'evidence.log',sha256:hash(fs.readFileSync(path.join(dir,'evidence.log')))};
    const candidate={commit:'a'.repeat(40),tree:'b'.repeat(40),codeSha256:'c'.repeat(64)};
    const row=id=>({id,status:'PASS',rc:0,tree:candidate.tree,codeSha256:candidate.codeSha256,origin:'independent',command:'synthetic test',reviewer:'test fixture',finishedAt:'2026-12-31T12:00:00Z',evidence:[proof]});
    const make=()=>structuredClone({schema:'cc7.implementation.preflight.v1',candidate,stopGate:'RC18',cost:'ZERO COST',criteria:ids.map(row),phases:phases.map(row),publishedOwnerQAHead:'d'.repeat(40),sourceManifest:proof,artifactManifest:proof,backupManifest:proof,rollbackLog:proof,regressionLog:proof,productionInventory:proof});
    assert.equal(ids.length,109);assert.equal(verify(make(),dir).ready,true);
    const cases=[
      m=>m.criteria.pop(),m=>m.criteria.push(m.criteria[0]),m=>m.criteria[0].status='OPEN',m=>m.criteria[0].rc=1,
      m=>m.criteria[0].tree='f'.repeat(40),m=>m.criteria[0].codeSha256='f'.repeat(64),m=>m.criteria[0].origin='developer',
      m=>m.criteria[0].evidence=[{path:'missing',sha256:proof.sha256}],m=>m.criteria[0].evidence=[{path:'evidence.log',sha256:'f'.repeat(64)}],
      m=>m.criteria[0].evidence=[{path:'../outside',sha256:proof.sha256}],m=>m.phases.pop(),m=>delete m.rollbackLog,
      m=>m.stopGate='NONE',m=>m.cost='PAID',m=>delete m.publishedOwnerQAHead,m=>delete m.criteria[0].command
    ];
    for(const mutate of cases){const m=make();mutate(m);assert.equal(verify(m,dir).ready,false);}
    console.log(JSON.stringify({syntheticSelftests:cases.length+1,failed:0,productAcceptanceChanged:false}));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv[2]==='--selftest')selftest();
    else{
      if(!process.argv[2])throw Error('Usage: node implementation-gate.mjs <manifest.json> [evidence-root] or --selftest');
      const file=path.resolve(process.argv[2]);
      const result=verify(JSON.parse(fs.readFileSync(file,'utf8')),process.argv[3]||path.dirname(file));
      console.log(JSON.stringify(result,null,2));if(!result.ready)process.exitCode=1;
    }
  }catch(e){console.error(e.message);process.exitCode=1;}
}
