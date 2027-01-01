// Independent C06 contract: the count of PNGs is not proof of complete screen/state coverage.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../visual/',import.meta.url), manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8'));
const requiredViews=['home','detail','action-confirmation','reports','defects','builds','diagnostics','settings'];
const requiredStates=['loading','empty','error','unauthorized','running','finished'];
const sizes=[[390,844],[1280,900]],themes=['light','dark'];
const missing=[],bad=[],seen=new Set();let verified=0;
for(const f of manifest.files??[]){
 // The manifest uses viewport dimensions; actual screenshot height may be larger (fullPage).
 if(!f.file||!/^[a-zA-Z0-9._-]+\.png$/.test(f.file)||seen.has(f.file)){bad.push({file:f.file,reason:'invalid/duplicate filename'});continue;}
 seen.add(f.file);
 try{const b=readFileSync(new URL(f.file,root));assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(b.length,f.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),f.sha256);assert.equal(b.readUInt32BE(16),f.width);assert.ok(b.readUInt32BE(20)>=f.height);verified++;}catch(e){bad.push({file:f.file,reason:e.message});}
}
for(const [width,height] of sizes)for(const scheme of themes){
 const group=(manifest.files??[]).filter(f=>f.width===width&&f.height===height&&f.scheme===scheme);
 for(const view of requiredViews)if(!group.some(f=>f.view===view))missing.push({width,height,scheme,view});
 for(const state of requiredStates)if(!group.some(f=>f.state===state))missing.push({width,height,scheme,state});
}
const result={criterion:'C06',scope:'manifest coverage and PNG integrity; not visual approval or full functional QA',verified,missing,bad,status:missing.length||bad.length?'OPEN':'COVERAGE_PASS'};
console.log(JSON.stringify(result,null,2));if(result.status==='OPEN')process.exitCode=1;
