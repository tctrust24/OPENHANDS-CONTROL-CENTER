// Verify the frozen 68-image owner contract, not the obsolete 32-image subset.
// This is artifact integrity only: no fresh Chromium behavior or visual approval.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const contractPin='780e0125dd78ef787c3a5c3c49d5d919a2f74619339d6a5c2a0a71f4db6a4335';
const sourceHead='a1fbafa7344490a9dc109280ad8579b978ed31b4';
const frontendPin='b1a744057bb8251c6b1483ad51c64014330bbed5e87741ff7aa019a0b6de5e8b';
const frontendBlob='36d7a9bf2e8cf3a497924edad2df3b6161a95faa';
// The pinned sourceHead and blob were independently retrieved from GitHub before fresh rendering.
assert.equal(sha(readFileSync(root+'../../index.html')),frontendPin,'frontend changed: fresh renders required');
const result=JSON.parse(execFileSync('python3',[root+'independent/verify-c06.py',root+'staging/C06-contract.candidate.json',root+'visual/manifest.json',root+'visual','--contract-sha256',contractPin,'--source-head',sourceHead],{encoding:'utf8'}));
assert.equal(result.integrityPass,true);
assert.equal(result.visualAcceptance,false);
const manifest=JSON.parse(readFileSync(root+'visual/manifest.json','utf8'));
assert.equal(manifest.frontendSha256,frontendPin);
assert.equal(manifest.frontendBlob,frontendBlob);
const frontend=readFileSync(root+'../../index.html');
assert.equal(createHash('sha1').update('blob '+frontend.length+'\0').update(frontend).digest('hex'),frontendBlob);
const lines=readFileSync(root+'visual/SHA256SUMS','utf8').trim().split('\n');
const published=new Map(lines.map(l=>l.trim().split(/\s+/).reverse()));
assert.equal(lines.length,68);
assert.equal(published.size,68);
for(const f of manifest.files)assert.equal(published.get(f.file),f.sha256,'checksum pin '+f.file);
console.log(JSON.stringify({scope:'C06/C07 exact approved artifact integrity only',verified:result.verified,integrityPass:true,visualAcceptance:false,sourceHead,frontendPin}));
