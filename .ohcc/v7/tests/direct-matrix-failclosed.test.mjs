#!/usr/bin/env node
// Negative coverage for make-direct-matrix.mjs: a PASS line must never count
// unless the run exited 0, the log bytes match, the tree matches and the
// command matches.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const repo = process.cwd();
const script = join(repo, '.ohcc/v7/env/make-direct-matrix.mjs');
const sha = (s) => createHash('sha256').update(s).digest('hex');
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) console.log(`PASS ${name}`);
  else { console.log(`FAIL ${name} ${detail ?? ''}`); failed += 1; }
};

function makeRoot({ suiteRc = 0, printPass = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ohcc-matrix-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x'], { cwd: root });
  mkdirSync(join(root, '.ohcc/v7/evidence'), { recursive: true });
  writeFileSync(join(root, 'fake.test.mjs'), `console.log('${printPass ? 'PASS X01 synthetic criterion holds' : 'not ok'}'); process.exit(${suiteRc});\n`);
  writeFileSync(join(root, '.ohcc/v7/evidence/developer-verification.json'), JSON.stringify({
    criteria: [{ id: 'X01', requirement: 'synthetic', verdict: 'VERIFIED_LOCALLY', commands: ['node fake.test.mjs'] }],
  }));
  return root;
}
const run = (root, args = []) => {
  const r = spawnSync('node', [script, join(root, 'out'), ...args], { cwd: root, encoding: 'utf8' });
  const out = join(root, 'out', 'S30-DIRECT-MATRIX.json');
  let json = null;
  try { json = JSON.parse(readFileSync(out, 'utf8')); } catch { /* no summary written */ }
  return { rc: r.status, json, stdout: r.stdout, stderr: r.stderr };
};

// 1. honest run: counted
{
  const root = makeRoot();
  const r = run(root);
  check('direct-matrix honest run counts the line', r.rc === 0 && r.json?.withDirectPass === 1, `rc=${r.rc}`);
  check('direct-matrix honest run records rc 0 and tree', r.json?.rows[0].hits[0]?.rc === 0 && r.json?.rows[0].hits[0]?.tree?.length === 40);
}

// 2. suite exits 1: the printed PASS line must be ignored
{
  const root = makeRoot({ suiteRc: 1 });
  const r = run(root);
  check('direct-matrix ignores PASS from a suite that exited 1', r.rc === 1 && r.json?.withDirectPass === 0, `rc=${r.rc}`);
  check('direct-matrix lists the failing suite as invalid', r.json?.invalid?.[0]?.reason?.includes('exited 1') === true, JSON.stringify(r.json?.invalid));
}

// 3. no PASS line at all
{
  const root = makeRoot({ printPass: false });
  const r = run(root);
  check('direct-matrix reports a missing criterion', r.rc === 1 && r.json?.missing?.[0] === 'X01');
}

// 4. forged meta claims rc 0 while the log says otherwise (log tampered)
{
  const root = makeRoot();
  const out = join(root, 'out');
  mkdirSync(out, { recursive: true });
  const log = 'PASS X01 synthetic criterion holds\n';
  writeFileSync(join(out, 'fake.log'), log);
  writeFileSync(join(out, 'fake.meta.json'), JSON.stringify({
    command: 'node fake.test.mjs', rc: 0, tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim(), logSha256: sha(log),
  }));
  writeFileSync(join(out, 'fake.log'), `${log}extra bytes appended after the run\n`);
  const r = run(root, ['--from-logs']);
  check('direct-matrix rejects a log whose bytes changed', r.rc === 1 && r.json?.withDirectPass === 0, `rc=${r.rc}`);
  check('direct-matrix names the sha mismatch', r.json?.invalid?.[0]?.reason?.includes('log sha256 mismatch') === true);
}

// 5. meta says rc 1
{
  const root = makeRoot();
  const out = join(root, 'out');
  mkdirSync(out, { recursive: true });
  const log = 'PASS X01 synthetic criterion holds\n';
  writeFileSync(join(out, 'fake.log'), log);
  writeFileSync(join(out, 'fake.meta.json'), JSON.stringify({
    command: 'node fake.test.mjs', rc: 1, tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim(), logSha256: sha(log),
  }));
  const r = run(root, ['--from-logs']);
  check('direct-matrix rejects meta with rc 1', r.rc === 1 && r.json?.withDirectPass === 0);
}

// 6. tree mismatch
{
  const root = makeRoot();
  const out = join(root, 'out');
  mkdirSync(out, { recursive: true });
  const log = 'PASS X01 synthetic criterion holds\n';
  writeFileSync(join(out, 'fake.log'), log);
  writeFileSync(join(out, 'fake.meta.json'), JSON.stringify({
    command: 'node fake.test.mjs', rc: 0, tree: '0'.repeat(40), logSha256: sha(log),
  }));
  const r = run(root, ['--from-logs']);
  check('direct-matrix rejects a foreign tree', r.rc === 1 && r.json?.invalid?.[0]?.reason?.includes('tested tree') === true);
}

// 7. command mismatch and missing meta
{
  const root = makeRoot();
  const out = join(root, 'out');
  mkdirSync(out, { recursive: true });
  const log = 'PASS X01 synthetic criterion holds\n';
  writeFileSync(join(out, 'fake.log'), log);
  writeFileSync(join(out, 'fake.meta.json'), JSON.stringify({
    command: 'node other.test.mjs', rc: 0, tree: execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim(), logSha256: sha(log),
  }));
  const r = run(root, ['--from-logs']);
  check('direct-matrix rejects a swapped command', r.rc === 1 && r.json?.invalid?.[0]?.reason?.includes('command mismatch') === true);
}
{
  const root = makeRoot();
  mkdirSync(join(root, 'out'), { recursive: true });
  writeFileSync(join(root, 'out', 'fake.log'), 'PASS X01 synthetic criterion holds\n');
  const r = run(root, ['--from-logs']);
  check('direct-matrix rejects logs without meta', r.rc === 1 && r.json?.invalid?.[0]?.reason === 'missing log or meta');
}

console.log(JSON.stringify({ cases: 11, failed }));
process.exit(failed === 0 ? 0 : 1);
