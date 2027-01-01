#!/usr/bin/env node
// One checkpoint file per OPEN criterion: the suite, the PASS line it printed, the exit code
// and the hash of the log. It records local verification only, never an owner acceptance.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const root = process.env.OHCC_MATRIX_ROOT || process.cwd();
const matrixPath = process.argv[2] || join(root, '.ohcc/v7/evidence/s39-direct-matrix/S33-DIRECT-MATRIX.json');
const outDir = process.argv[3] || join(root, '.ohcc/v7/evidence/s40-checkpoints');
const matrix = JSON.parse(readFileSync(matrixPath, 'utf8'));
const acceptance = JSON.parse(readFileSync(join(root, '.ohcc/v7/acceptance.json'), 'utf8'));
const open = new Map(acceptance.criteria.filter(c => c.status !== 'PASS').map(c => [c.id, c]));
const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
mkdirSync(outDir, {recursive: true});

const index = [];
for (const row of matrix.rows) {
  if (!open.has(row.id)) continue;
  const hit = row.hits?.[0];
  if (!hit) continue;
  const logPath = hit.log;
  // The matrix keeps the command in the sibling meta file; pin it so a checkpoint is replayable.
  let command = hit.command ?? null;
  if (!command && logPath) {
    const metaPath = logPath.replace(/\.log$/, '.meta.json');
    if (existsSync(metaPath)) { try { command = JSON.parse(readFileSync(metaPath, 'utf8')).command ?? null; } catch {} }
  }
  const hasLog = logPath && existsSync(logPath);
  const logSha = hasLog ? createHash('sha256').update(readFileSync(logPath)).digest('hex') : null;
  const record = {
    schema: 'ohcc.checkpoint.v1',
    id: row.id,
    requirement: row.requirement,
    verdict: 'VERIFIED_LOCALLY',
    note: 'Локальная проверка. Не является приёмкой владельца.',
    head, tree: matrix.tree, sourceTree: matrix.sourceTree,
    suite: hit.suite, command, rc: hit.rc, line: hit.line,
    log: logPath, logSha256: logSha,
  };
  writeFileSync(join(outDir, `${row.id}.json`), JSON.stringify(record, null, 1) + '\n');
  index.push({id: row.id, suite: hit.suite, command, rc: hit.rc, logSha256: logSha});
}
const summary = {
  schema: 'ohcc.checkpoints.v1', head, tree: matrix.tree, sourceTree: matrix.sourceTree,
  openTotal: open.size, checkpoints: index.length,
  missing: [...open.keys()].filter(id => !index.some(x => x.id === id)),
  files: index,
};
writeFileSync(join(outDir, 'INDEX.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(JSON.stringify({openTotal: open.size, checkpoints: index.length, missing: summary.missing}));
