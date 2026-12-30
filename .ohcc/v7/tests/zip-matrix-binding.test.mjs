import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {matrixSummary, matrixEvidencePath, verifyMatrixPins} from '../env/qa-matrix-summary.mjs';
const stamp = '20261229T213811Z', commit = 'a'.repeat(40);
const binding = {stamp, commit, evidence: '.ohcc/v7/evidence/env-qa-'+stamp+'.json',worktreeDirty:false,steps:2,failedSteps:0,assertions:5,result:'PASS'};
const matrix = {schema:'ohcc.env.qa.v1',stamp,commit,worktree_dirty:false,steps:[{id:'one',assertions:2,exit_code:0},{id:'two',assertions:3,exit_code:0}],failed_steps:0,blocked_steps:0,total_assertions:5,result:'PASS'};
assert.deepEqual(matrixSummary(matrix,binding),{stamp,commit,steps:2,failed:0,blocked:0,assertions:5,result:'PASS'});
// An external blocker is declared and counted apart: it never hides in the failure count.
const blockedMatrix = {...matrix,steps:[matrix.steps[0],{id:'two',assertions:3,exit_code:77}],blocked_steps:1};
assert.equal(matrixSummary(blockedMatrix,binding).blocked,1);
assert.equal(matrixSummary(blockedMatrix,binding).failed,0);
assert.throws(()=>matrixSummary({...blockedMatrix,blocked_steps:0},binding),'a hidden blocked step is refused');
assert.throws(()=>matrixSummary({...matrix,steps:[matrix.steps[0],{id:'two',assertions:3,exit_code:77}]},binding),'an undeclared blocked step is refused');
for (const key of ['steps','failedSteps','assertions','commit','stamp','worktreeDirty','result','evidence']) {
  assert.throws(()=>matrixSummary(matrix,{...binding,[key]:'bad'}), key);
}
assert.throws(()=>matrixSummary({...matrix,steps:[matrix.steps[0],matrix.steps[0]]},binding));
assert.throws(()=>matrixSummary({...matrix,steps:[{...matrix.steps[0],exit_code:1},matrix.steps[1]]},binding));
assert.throws(()=>matrixSummary({...matrix,total_assertions:6},binding));
assert.throws(()=>matrixSummary({...matrix,worktree_dirty:true},binding));
assert.throws(()=>matrixEvidencePath({...binding,evidence:'../../different.json'}));
const paths=['index.html','.ohcc/v7/tests/t.mjs','not-an-input.md'], pin='b'.repeat(40);
const pinned={...matrix,tested_blobs:{'index.html':pin,'.ohcc/v7/tests/t.mjs':pin}};
pinned.worktree_fingerprint=createHash('sha256').update('.ohcc/v7/tests/t.mjs:'+pin+'\nindex.html:'+pin).digest('hex');
const build='c'.repeat(40);
assert.equal(verifyMatrixPins(pinned,paths,()=>pin,build),2);
assert.throws(()=>verifyMatrixPins(pinned,paths,(c)=>c===build?'d'.repeat(40):pin,build));
assert.throws(()=>verifyMatrixPins({...pinned,tested_blobs:{'index.html':pin}},paths,()=>pin,build));
assert.throws(()=>verifyMatrixPins({...pinned,worktree_fingerprint:'bad'},paths,()=>pin,build));
console.log('22 PASS');
if (process.argv[2] && process.argv[3]) {
  const actual = JSON.parse(readFileSync(process.argv[2],'utf8'));
  const table = JSON.parse(readFileSync(process.argv[3],'utf8'));
  console.log('ACTUAL_PUBLISHED_MATRIX', JSON.stringify(matrixSummary(actual,table.matrix)));
}
