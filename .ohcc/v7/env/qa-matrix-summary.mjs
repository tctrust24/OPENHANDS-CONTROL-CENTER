import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

// Only the evidence explicitly bound to the developer table can support this archive.
export function matrixEvidencePath(binding) {
  assert.match(binding?.stamp ?? '', /^\d{8}T\d{6}Z$/);
  const expected = '.ohcc/v7/evidence/env-qa-' + binding.stamp + '.json';
  assert.equal(binding.evidence, expected, 'matrix evidence path must match its stamp');
  return expected;
}
export function matrixSummary(matrix, binding) {
  matrixEvidencePath(binding);
  assert.equal(matrix.schema, 'ohcc.env.qa.v1');
  assert.match(matrix.commit ?? '', /^[a-f0-9]{40}$/);
  assert.equal(matrix.stamp, binding.stamp);
  assert.equal(matrix.commit, binding.commit);
  assert.equal(matrix.worktree_dirty, false);
  assert.equal(binding.worktreeDirty, false);
  assert.ok(Array.isArray(matrix.steps) && matrix.steps.length > 0);
  const ids = new Set();
  let assertions = 0, failed = 0, blocked = 0;
  for (const step of matrix.steps) {
    assert.ok(typeof step.id === 'string' && step.id.length && !ids.has(step.id), 'unique step identity required');
    ids.add(step.id);
    assert.ok(Number.isSafeInteger(step.assertions) && step.assertions >= 0);
    assert.ok(Number.isSafeInteger(step.exit_code) && step.exit_code >= 0);
    assertions += step.assertions;
    assert.ok(Number.isSafeInteger(assertions));
    // Exit 77 marks an external blocker (rejected credential). It is neither a pass nor a defect,
    // so it must be declared by the matrix and never hidden inside the failure count.
    if (step.exit_code === 77) blocked++;
    else if (step.exit_code !== 0) failed++;
  }
  assert.equal(matrix.failed_steps, failed);
  assert.equal(matrix.blocked_steps ?? 0, blocked, 'the matrix must declare its blocked steps');
  assert.equal(matrix.total_assertions, assertions);
  assert.equal(binding.steps, matrix.steps.length);
  assert.equal(binding.failedSteps, failed);
  assert.equal(binding.assertions, assertions);
  assert.equal(failed, 0, 'a failed matrix cannot produce a passing TEST archive');
  assert.ok(assertions > 0);
  assert.equal(matrix.result, 'PASS');
  assert.equal(binding.result, 'PASS');
  return {stamp: matrix.stamp, commit: matrix.commit, steps: matrix.steps.length, failed, blocked, assertions, result: matrix.result};
}

// Match worktree-state.py: test inputs, implementation, fixtures and runner.
// Require the full pin set, not just a developer-supplied subset.
const prefixes = ['supabase/functions/', 'supabase/ohcc-', '.ohcc/v7/staging/', '.ohcc/v7/tests/', '.ohcc/v7/env/', '.ohcc/v7/independent/', '.ohcc/v7/baseline/'];
export const isMatrixInput = name => ['index.html','.ohcc/version.json','.ohcc/v7/VERSION'].includes(name) || prefixes.some(p=>name.startsWith(p));
export function verifyMatrixPins(matrix, expectedPaths, blobAt, buildCommit) {
  const paths = expectedPaths.filter(isMatrixInput).sort();
  assert.ok(paths.length > 0);
  assert.deepEqual(Object.keys(matrix.tested_blobs??{}).sort(), paths, 'matrix must pin every test input');
  for (const name of paths) {
    const pin = matrix.tested_blobs[name];
    assert.match(pin, /^[a-f0-9]{40}$/);
    assert.equal(blobAt(matrix.commit,name), pin, 'matrix commit mismatch: '+name);
    assert.equal(blobAt(buildCommit,name), pin, 'matrix input drift: '+name);
  }
  const fingerprint = createHash('sha256').update(paths.map(name=>name+':'+matrix.tested_blobs[name]).join('\n')).digest('hex');
  assert.equal(matrix.worktree_fingerprint, fingerprint, 'matrix pin-set fingerprint mismatch');
  return paths.length;
}
