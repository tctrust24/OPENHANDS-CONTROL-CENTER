#!/usr/bin/env node
// Runs every suite recorded in developer-verification.json and maps each
// VERIFIED_LOCALLY criterion to the exact PASS line that names it.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = process.cwd();
const table = JSON.parse(readFileSync(join(root, '.ohcc/v7/evidence/developer-verification.json'), 'utf8'));
const verified = table.criteria.filter((c) => c.verdict === 'VERIFIED_LOCALLY');
const suites = [...new Set(verified.flatMap((c) => c.commands || []))].sort();

const outDir = process.argv[2] || join(root, '.ohcc/v7/evidence/s29-direct-matrix');
const fromLogs = process.argv[3] === '--from-logs';
mkdirSync(outDir, { recursive: true });

const logs = new Map();
for (const cmd of suites) {
  const name = basename(cmd.split(' ').pop()).replace(/\.test\.mjs$/, '');
  const file = join(outDir, `${name}.log`);
  let body;
  let rc = 0;
  if (fromLogs) {
    body = readFileSync(file, 'utf8');
  } else {
    try {
      body = execFileSync('bash', ['-c', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000 });
    } catch (err) {
      body = `${err.stdout || ''}${err.stderr || ''}`;
      rc = err.status ?? 1;
    }
    writeFileSync(file, body);
  }
  logs.set(name, { body, rc, file });
}

const rows = [];
for (const c of verified) {
  const hits = [];
  for (const cmd of c.commands || []) {
    const name = basename(cmd.split(' ').pop()).replace(/\.test\.mjs$/, '');
    const log = logs.get(name);
    if (!log) continue;
    for (const line of log.body.split('\n')) {
      if (new RegExp(`^PASS\\s+${c.id}(?!\\d)`).test(line)) {
        hits.push({
          suite: name,
          line: line.trim(),
          log: log.file,
          logSha256: createHash('sha256').update(log.body).digest('hex'),
          rc: log.rc,
        });
      }
    }
  }
  rows.push({ id: c.id, requirement: c.requirement, direct: hits.length, hits });
}

const missing = rows.filter((r) => r.direct === 0).map((r) => r.id);
const summary = {
  schema: 'ohcc.direct-matrix.v1',
  generatedAt: new Date().toISOString(),
  head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  suites: suites.length,
  criteria: rows.length,
  withDirectPass: rows.filter((r) => r.direct > 0).length,
  missing,
  rows,
};
writeFileSync(join(outDir, 'S29-DIRECT-MATRIX.json'), JSON.stringify(summary, null, 1));
const tsv = ['id\trequirement\tdirect\tsuite\tline\trc'];
for (const r of rows) {
  if (!r.hits.length) tsv.push(`${r.id}\t${r.requirement}\t0\t\t\t`);
  for (const h of r.hits) tsv.push(`${r.id}\t${r.requirement}\t${r.direct}\t${h.suite}\t${h.line}\t${h.rc}`);
}
writeFileSync(join(outDir, 'S29-DIRECT-MATRIX.tsv'), `${tsv.join('\n')}\n`);
console.log(JSON.stringify({ criteria: rows.length, withDirectPass: summary.withDirectPass, missing, out: outDir }));
process.exit(missing.length === 0 ? 0 : 1);
