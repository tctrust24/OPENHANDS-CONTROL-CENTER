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
const sourceHead='cf75c468f054cd28ba209baa0d456302f0bd8674';
const frontendPin='ce8d257283b602a18e34301f3397bff7e1d3d7bec48b367c71efa4130b6b5fca';
// GitHub verified that sourceHead's index.html blob is identical to S136.
assert.equal(sha(readFileSync(root+'../../index.html')),frontendPin,'frontend changed: fresh renders required');
const result=JSON.parse(execFileSync('python3',[root+'independent/verify-c06.py',root+'staging/C06-contract.candidate.json',root+'visual/manifest.json',root+'visual','--contract-sha256',contractPin,'--source-head',sourceHead],{encoding:'utf8'}));
assert.equal(result.integrityPass,true);
assert.equal(result.visualAcceptance,false);
const manifest=JSON.parse(readFileSync(root+'visual/manifest.json','utf8'));
const lines=readFileSync(root+'visual/SHA256SUMS','utf8').trim().split('\n');
const published=new Map(lines.map(l=>l.trim().split(/\s+/).reverse()));
assert.equal(lines.length,68);
assert.equal(published.size,68);
for(const f of manifest.files)assert.equal(published.get(f.file),f.sha256,'checksum pin '+f.file);
console.log(JSON.stringify({scope:'C06/C07 exact approved artifact integrity only',verified:result.verified,integrityPass:true,visualAcceptance:false,sourceHead,frontendPin}));
