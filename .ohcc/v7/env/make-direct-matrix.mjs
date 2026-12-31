#!/usr/bin/env node
// Maps each VERIFIED_LOCALLY criterion to a PASS line that a suite really printed.
// Fail-closed: a line counts only when the suite exited 0, the log bytes match the
// recorded SHA256, the tested tree matches the current tree and the command matches.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.OHCC_MATRIX_ROOT || process.cwd();
const tablePath = process.env.OHCC_MATRIX_TABLE || join(root, '.ohcc/v7/evidence/developer-verification.json');
const outDir = process.argv[2] && !process.argv[2].startsWith('--')
  ? process.argv[2]
  : join(root, '.ohcc/v7/evidence/s30-direct-matrix');
const fromLogs = process.argv.includes('--from-logs');

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const suiteName = (cmd) => basename(cmd.split(' ').pop()).replace(/\.test\.mjs$/, '');

const table = JSON.parse(readFileSync(tablePath, 'utf8'));
const verified = table.criteria.filter((c) => c.verdict === 'VERIFIED_LOCALLY');
const suites = [...new Set(verified.flatMap((c) => c.commands || []))].sort();
const head = git('rev-parse', 'HEAD');
const tree = git('rev-parse', 'HEAD^{tree}');
const scriptDir = fileURLToPath(new URL('.', import.meta.url));
const treeOf = (script, commit, key) => execFileSync('bash', [join(scriptDir, script), commit], { cwd: root, encoding: 'utf8' }).trim().split(key + '=')[1].split(' ')[0];
const codeTreeOf = (commit) => treeOf('code-tree.sh', commit, 'code_tree');
const sourceTreeOf = (commit) => treeOf('source-tree.sh', commit, 'source_tree');
const codeTree = codeTreeOf(head);
const sourceTree = sourceTreeOf(head);
mkdirSync(outDir, { recursive: true });

const runs = new Map();
const invalid = [];
for (const cmd of suites) {
  const name = suiteName(cmd);
  const logFile = join(outDir, `${name}.log`);
  const metaFile = join(outDir, `${name}.meta.json`);
  let body;
  let meta;
  if (fromLogs) {
    if (!existsSync(logFile) || !existsSync(metaFile)) {
      invalid.push({ suite: name, reason: 'missing log or meta' });
      continue;
    }
    body = readFileSync(logFile, 'utf8');
    meta = JSON.parse(readFileSync(metaFile, 'utf8'));
  } else {
    const started = new Date().toISOString();
    const proc = spawnSync('bash', ['-c', cmd], { cwd: root, encoding: 'utf8', timeout: 600000 });
    body = `${proc.stdout || ''}${proc.stderr || ''}`;
    meta = {
      schema: 'ohcc.suite-run.v1',
      command: cmd,
      rc: proc.status === null ? 124 : proc.status,
      startedAt: started,
      finishedAt: new Date().toISOString(),
      head,
      tree,
      codeTree,
      sourceTree: sourceTreeOf(head),
      log: `${name}.log`,
      logSha256: sha256(body),
    };
    writeFileSync(logFile, body);
    writeFileSync(metaFile, `${JSON.stringify(meta, null, 1)}\n`);
  }
  const problems = [];
  if (meta.command !== cmd) problems.push(`command mismatch: ${meta.command}`);
  if (meta.rc !== 0) problems.push(`suite exited ${meta.rc}`);
  if (meta.logSha256 !== sha256(body)) problems.push('log sha256 mismatch');
  try {
    if (!/^[0-9a-f]{40}$/.test(meta.head ?? '') || !/^[0-9a-f]{40}$/.test(meta.tree ?? '')) throw Error('missing or invalid commit/tree');
    if (git('rev-parse', `${meta.head}^{tree}`) !== meta.tree) throw Error('recorded commit does not bind the supplied tree');
    if (codeTreeOf(meta.head) !== meta.codeTree) throw Error('recorded commit does not bind the supplied code tree');
    if (sourceTreeOf(meta.head) !== meta.sourceTree) throw Error('recorded commit does not bind the supplied source tree');
  } catch (e) { problems.push(`tested tree ${meta.tree} cannot be independently bound to its commit: ${e.message}`); }
  if (meta.codeTree !== codeTree) problems.push(`tested code tree ${meta.codeTree} is not ${codeTree}`);
  if (meta.sourceTree !== sourceTree) problems.push(`tested source tree ${meta.sourceTree} is not ${sourceTree}`);
  if (problems.length) invalid.push({ suite: name, reason: problems.join('; ') });
  runs.set(name, { body, meta, valid: problems.length === 0, log: logFile, metaFile });
}

const rows = [];
for (const c of verified) {
  const hits = [];
  const rejected = [];
  for (const cmd of c.commands || []) {
    const run = runs.get(suiteName(cmd));
    if (!run) { rejected.push({ suite: suiteName(cmd), reason: 'suite did not run' }); continue; }
    const lines = run.body.split('\n').filter((l) => new RegExp(`^PASS\\s+${c.id}(?!\\d)`).test(l));
    if (!lines.length) continue;
    if (!run.valid) { rejected.push({ suite: suiteName(cmd), reason: 'unproven run: PASS line ignored' }); continue; }
    for (const line of lines) {
      hits.push({ suite: suiteName(cmd), line: line.trim(), rc: run.meta.rc, log: run.log, logSha256: run.meta.logSha256, tree: run.meta.tree, codeTree: run.meta.codeTree, sourceTree: run.meta.sourceTree });
    }
  }
  rows.push({ id: c.id, requirement: c.requirement, direct: hits.length, hits, rejected });
}

const missing = rows.filter((r) => r.direct === 0).map((r) => r.id);
const summary = {
  schema: 'ohcc.direct-matrix.v2',
  generatedAt: new Date().toISOString(),
  mode: fromLogs ? 'from-logs' : 'execute',
  head, tree, codeTree, sourceTree, suites: suites.length, criteria: rows.length,
  withDirectPass: rows.filter((r) => r.direct > 0).length,
  invalid, missing, rows,
};
writeFileSync(join(outDir, 'S33-DIRECT-MATRIX.json'), `${JSON.stringify(summary, null, 1)}\n`);
const tsv = ['id\trequirement\tdirect\tsuite\trc\ttree\tlogSha256\tline'];
for (const r of rows) {
  if (!r.hits.length) tsv.push(`${r.id}\t${r.requirement}\t0\t\t\t\t\t`);
  for (const h of r.hits) tsv.push(`${r.id}\t${r.requirement}\t${r.direct}\t${h.suite}\t${h.rc}\t${h.tree}\t${h.logSha256}\t${h.line}`);
}
writeFileSync(join(outDir, 'S33-DIRECT-MATRIX.tsv'), `${tsv.join('\n')}\n`);
console.log(JSON.stringify({ criteria: rows.length, withDirectPass: summary.withDirectPass, invalid: invalid.length, missing, out: outDir }));
process.exit(missing.length === 0 && invalid.length === 0 ? 0 : 1);
