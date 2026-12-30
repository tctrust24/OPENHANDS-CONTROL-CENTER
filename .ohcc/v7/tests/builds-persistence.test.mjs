// G09/K03: separate source and artifact identity, the full archive, substitution
// refusal and persistence of the manifest in real PostgreSQL 17.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {buildEntry, verifyArchive, listArchive, crc32, REQUIRED} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';

const ids = [];
const check = async (id, name, fn) => {
  try { await fn(); ids.push(id); console.log('PASS', id, name); }
  catch (error) { console.error('FAIL', id, name); console.error(error); process.exitCode = 1; throw error; }
};
const dir = mkdtempSync(join(tmpdir(), 'ohcc-g09-'));
const commit = 'b'.repeat(40);
const SOURCE = {'index.html': '<html><body>control center</body></html>',
  'supabase/functions/openhands-control-center/index.ts': 'export default {fetch(){}}',
  'QA-REPORT.md': '# QA\n35 шагов, 0 падений\n'};

function makeZip(name, files) {
  const root = join(dir, 'src-' + name);
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, content);
  }
  execFileSync('python3', ['-c', `
import zipfile, os, sys
root, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, names in os.walk(root):
        for n in sorted(names):
            full = os.path.join(base, n)
            z.write(full, os.path.relpath(full, root))
`, root, join(dir, name)], {stdio: 'pipe'});
  return new Uint8Array(readFileSync(join(dir, name)));
}

const bytes = makeZip('ohcc-test.zip', SOURCE);
const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0', head: commit, qaReport: 'QA-REPORT.md', builtAt: '2026-12-29T20:00:00Z'});

await check('G09-src-artifact', 'the source identity and the artifact identity are separate values', () => {
  assert.match(entry.sourceSha256, /^[a-f0-9]{64}$/);
  assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  assert.notEqual(entry.sourceSha256, entry.sha256, 'source and artifact must not share one hash');
  assert.equal(entry.crc32, crc32(bytes));
  assert.ok(Number.isSafeInteger(entry.crc32));
});

await check('K03-full-zip', 'every original file and the version are listed with its own hash', async () => {
  assert.equal(entry.files, REQUIRED.length);
  assert.deepEqual(Object.keys(entry.fileHashes).sort(), [...REQUIRED].sort());
  const listed = listArchive(bytes);
  assert.equal(listed.count, REQUIRED.length);
  assert.deepEqual(listed.names.sort(), [...REQUIRED].sort());
  for (const name of listed.names) assert.ok(listed.sizes[name] > 0, name + ' has a size');
  assert.equal(entry.version, '7.0.0');
  assert.equal(entry.qaReport, 'QA-REPORT.md');
});

await check('K03-substitution', 'a tampered artifact, a swapped file and a rewritten source hash are refused', async () => {
  const ok = await verifyArchive(entry, bytes);
  assert.equal(ok.ok, true);

  const tampered = Uint8Array.from(bytes);
  tampered[tampered.length - 30] ^= 0xff;
  const bad = await verifyArchive(entry, tampered);
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.length > 0);

  const swappedBytes = makeZip('ohcc-test-2.zip', {...SOURCE, 'QA-REPORT.md': '# QA\nподменённый отчёт\n'});
  const swappedEntry = await buildEntry({channel: 'TEST', bytes: swappedBytes, testedCommit: commit, version: '7.0.0', head: commit, qaReport: 'QA-REPORT.md'});
  assert.notEqual(swappedEntry.sourceSha256, entry.sourceSha256, 'another report changes the source identity');
  assert.notEqual(swappedEntry.sha256, entry.sha256);

  const forged = {...entry, sourceSha256: 'c'.repeat(64)};
  const forgedResult = await verifyArchive(forged, bytes);
  assert.equal(forgedResult.ok, false);
  assert.match(forgedResult.problems[0], /^source:/);
});

await check('G09-persistence', 'the manifest is stored in real PostgreSQL 17 and read back unchanged', () => {
  const base = {PGHOST: '127.0.0.1', PGPORT: process.env.PGPORT || '55432', PGUSER: 'openhands'};
  const admin = args => execFileSync('psql', args, {env: {...process.env, ...base, PGDATABASE: 'postgres'}, stdio: 'pipe'}).toString();
  const db = {...base, PGDATABASE: 'ohcc_builds'};
  const run = args => execFileSync('psql', args, {env: {...process.env, ...db}, stdio: 'pipe'}).toString();
  admin(['-q', '-c', 'drop database if exists ohcc_builds']);
  admin(['-q', '-c', 'create database ohcc_builds']);
  run(['-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/ohcc-v7-builds.sql']);

  const row = {
    channel: entry.channel, version: entry.version, tested_commit: entry.testedCommit,
    source_sha256: entry.sourceSha256, artifact_sha256: entry.sha256, crc32: entry.crc32,
    files: entry.files, file_hashes: JSON.stringify(entry.fileHashes), payload: JSON.stringify(entry),
  };
  const insert = value => run(['-v', 'ON_ERROR_STOP=1', '-q', '-c',
    `insert into ohcc_v7_builds(channel,version,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values
     ('${value.channel}','${value.version}','${value.tested_commit}','${value.source_sha256}','${value.artifact_sha256}',${value.crc32},${value.files},'${value.file_hashes}'::jsonb,'${value.payload}'::jsonb)`]);
  insert(row);

  const read = JSON.parse(run(['-tAc', 'select payload from ohcc_v7_builds']).trim());
  assert.equal(read.sha256, entry.sha256);
  assert.equal(read.sourceSha256, entry.sourceSha256);
  assert.equal(read.crc32, entry.crc32);
  assert.deepEqual(read.fileHashes, entry.fileHashes);

  const refuses = (sql, pattern) => {
    let text = '';
    try { run(['-v', 'ON_ERROR_STOP=1', '-q', '-c', sql]); } catch (error) { text = String(error.stderr ?? error.message); }
    assert.match(text, pattern);
  };
  refuses(`insert into ohcc_v7_builds(channel,version,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values
    ('TEST','7.0.0','${commit}','${row.source_sha256}','${'d'.repeat(64)}',1,1,'{}','{}')`, /ohcc_v7_builds_one_per_version|duplicate key/i);
  refuses(`insert into ohcc_v7_builds(channel,version,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values
    ('TEST','7.0.1','${commit}','${row.source_sha256}','short',1,1,'{}','{}')`, /artifact_sha256_check|check constraint/i);
  refuses(`insert into ohcc_v7_builds(channel,version,tested_commit,source_sha256,artifact_sha256,crc32,files,file_hashes,payload) values
    ('PROD','7.0.1','${commit}','${row.source_sha256}','${row.artifact_sha256}',1,1,'{}','{}')`, /channel_check|check constraint/i);
  assert.equal(run(['-tAc', 'select count(*) from ohcc_v7_builds']).trim(), '1', 'nothing invalid was stored');

  run(['-q', '-c', 'drop table ohcc_v7_builds']);
  admin(['-q', '-c', 'drop database if exists ohcc_builds']);
});

console.log(JSON.stringify({criteria: 2, ids: ['G09', 'K03']}));
rmSync(dir, {recursive: true, force: true});
