#!/usr/bin/env node
// Builds the deterministic TEST archive for the exact tested revision, writes the manifest
// with SHA256/CRC32 and the tested SHA, and re-verifies the bytes with the real verifier.
// Nothing here touches production: the archive is local, the manifest is local, the only
// external identity checked is the local git commit.
import assert from 'node:assert/strict';
import {matrixEvidencePath, matrixSummary, verifyMatrixPins} from './qa-matrix-summary.mjs';
import {execFileSync} from 'node:child_process';
import {deflateRawSync} from 'node:zlib';
import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildEntry, verifyArchive, extractArchive, crc32, sha256} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const verifyOnly = process.argv.includes('--verify');
const version = readFileSync(join(root, '.ohcc/v7/VERSION'), 'utf8').trim();
const git = (...args) => execFileSync('git', args, {cwd: root, stdio: 'pipe'}).toString().trim();

export function zipStore(entries) {
  const locals = [], central = [];
  let offset = 0;
  for (const {name, data} of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = data;
    const packed = deflateRawSync(raw, {level: 9});
    const useDeflate = packed.length < raw.length;
    const body = useDeflate ? packed : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);          // version needed
    local.writeUInt16LE(0x0800, 6);      // UTF-8 names
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);          // fixed time 00:00:00
    local.writeUInt16LE(0x21, 12);       // fixed date 1980-01-01
    local.writeUInt32LE(crc >>> 0, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, body);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(method, 10);
    head.writeUInt16LE(0, 12);
    head.writeUInt16LE(0x21, 14);
    head.writeUInt32LE(crc >>> 0, 16);
    head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(nameBytes.length, 28);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function collect(dir, out = []) {
  for (const name of readdirSync(join(root, dir)).sort()) {
    const rel = dir + '/' + name;
    if (statSync(join(root, rel)).isDirectory()) collect(rel, out);
    else out.push(rel);
  }
  return out;
}

const FIXED = ['.ohcc/v7/VERSION', '.ohcc/v7/CONTROL.md', '.ohcc/v7/STATUS.md', '.ohcc/v7/acceptance.json',
  '.ohcc/v7/env/environment-lock.json', '.ohcc/v7/env/bootstrap.sh', '.ohcc/v7/env/qa-runner.sh',
  '.ohcc/v7/evidence/developer-verification.json', '.ohcc/v7/evidence/developer-verification.md'];

export function isPayload(name) {
  return name === 'index.html' || FIXED.includes(name)
    || /^supabase\/[^/]+\.sql$/.test(name)
    || /^supabase\/functions\/openhands-control-center\/.+\.(ts|mjs|json)$/.test(name);
}

export function payloadFiles() {
  const files = collect('supabase', []).concat(collect('.ohcc/v7', []), ['index.html']);
  return [...new Set(files)].filter(isPayload).sort();
}

// The criteria table describes the run; it is regenerated after every commit, so it is
// compared separately from the sources it reports on.
const SELF_EVIDENCE = ['.ohcc/v7/evidence/developer-verification.json', '.ohcc/v7/evidence/developer-verification.md'];

function payloadAt(commit) {
  return execFileSync('git', ['ls-tree', '-r', '--name-only', commit], {cwd: root, stdio: 'pipe'})
    .toString().split('\n').filter(isPayload).sort();
}

function payloadHashesAt(commit) {
  const out = {};
  for (const name of payloadAt(commit)) {
    if (SELF_EVIDENCE.includes(name)) continue;
    out[name] = execFileSync('git', ['show', commit + ':' + name], {cwd: root, stdio: 'pipe'}).toString('base64');
  }
  return out;
}

function assertPayloadEquals(tableCommit, buildCommit) {
  const a = payloadHashesAt(tableCommit), b = payloadHashesAt(buildCommit);
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const drift = names.filter(n => a[n] !== b[n]);
  if (drift.length) throw Error('PAYLOAD_DRIFT between the tested commit ' + tableCommit + ' and the build commit ' + buildCommit + ': ' + drift.join(', '));
  return names.length;
}

function qaReport(head) {
  const table = JSON.parse(readFileSync(join(root, '.ohcc/v7/evidence/developer-verification.json'), 'utf8'));
  const rawMatrix = JSON.parse(readFileSync(join(root, matrixEvidencePath(table.matrix)), 'utf8'));
  const matrix = matrixSummary(rawMatrix, table.matrix);
  const paths = git('ls-tree','-r','--name-only',head).split('\n').filter(Boolean);
  const pinCount = verifyMatrixPins(rawMatrix, paths, (commit,name)=>git('rev-parse',commit+':'+name), head);
  const counts = table.counts;
  const treeOf = (script, key) => execFileSync('bash', [join(root, '.ohcc/v7/env', script), head], {cwd: root, encoding: 'utf8'}).trim().split(key + '=')[1].split(' ')[0];
  const codeTree = treeOf('code-tree.sh', 'code_tree');
  const sourceTree = treeOf('source-tree.sh', 'source_tree');
  const text = [
    '# QA-REPORT CC7.0 (TEST)',
    '',
    'Version: ' + version,
    'Tested commit: ' + table.testedCommit,
    'Tested branch: ' + table.testedBranch,
    'Evidence stamp: ' + matrix.stamp,
    'Matrix run commit: ' + matrix.commit,
    'Verified matrix inputs: ' + pinCount,
    'Verification generated: ' + (table.generatedAt ?? 'unknown'),
    'Criteria table commit: ' + table.testedCommit,
    'Archive source commit: ' + head,
    'Code tree: ' + codeTree,
    'Source tree: ' + sourceTree,
    'All source files of the archive are byte-identical between these two commits;',
    'only the criteria table itself is regenerated, and that is proven by',
    '`node .ohcc/v7/env/make-test-zip.mjs --prove-tree=<commit>`.',
    '',
    '## Matrix',
    '',
    'Steps: ' + matrix.steps + ', failed: ' + matrix.failed + ', blocked: ' + matrix.blocked + ', assertions: ' + matrix.assertions,
    'Result: ' + matrix.result,
    '',
    '## Criteria',
    '',
    'Total: ' + table.total,
    'Verified locally: ' + (counts.VERIFIED_LOCALLY ?? 0),
    'Accepted by owner: ' + (counts.ACCEPTED_BY_OWNER ?? 0),
    'Blocked by external limits: ' + (counts.BLOCKED ?? 0),
    'Open: ' + (counts.OPEN ?? 0),
    '',
    'Independent acceptance stays with the controller and the owner. This report is a',
    'developer record: no criterion is accepted here.',
    ''
  ].join('\n');
  assert.ok(!/\[object Object\]|\bundefined\b/.test(text), 'the report must never render placeholders');
  return text;
}

const manifestPath = join(root, 'dist/manifest.json');
const archivePath = join(root, 'dist/ohcc-test.zip');

// --prove-tree=<commit>: the archive must be byte-identical to the sources at that commit.
const proveArg = process.argv.find(a => a.startsWith('--prove-tree='));
if (proveArg) {
  const commit = proveArg.split('=')[1] || git('rev-parse', 'HEAD');
  assert.match(commit, /^[a-f0-9]{40}$/, 'a full commit sha is required');
  const archive = await extractArchive(readFileSync(archivePath));
  const names = archive.files.map(f => f.name).sort();
  const expected = [...payloadAt(commit), 'QA-REPORT.md'].sort();
  assert.deepEqual(names, expected, 'the archive holds exactly the payload of the tested tree');
  const mismatched = [];
  for (const file of archive.files) {
    if (file.name === 'QA-REPORT.md') continue;
    const blob = execFileSync('git', ['cat-file', 'blob', commit + ':' + file.name], {cwd: root, stdio: 'pipe'});
    const digest = await sha256(blob);
    if (digest !== file.sha256) mismatched.push(file.name);
  }
  assert.deepEqual(mismatched, [], 'every archived source byte equals the blob at ' + commit);
  const tree = git('rev-parse', commit + '^{tree}');
  console.log(JSON.stringify({proveTree: 'PASS', commit, tree, files: archive.count, archiveSha256: await sha256(readFileSync(archivePath)), generated: 'QA-REPORT.md'}));
  process.exit(0);
}

const head = git('rev-parse', 'HEAD');
const dirty = git('status', '--porcelain', '--', ':!.ohcc/v7/evidence', ':!dist');
const entries = payloadFiles().map(name => ({name, data: readFileSync(join(root, name))}));

if (verifyOnly) {
  assert.ok(existsSync(manifestPath), 'dist/manifest.json exists');
  const stored = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const archive = readFileSync(archivePath);
  const result = await verifyArchive(stored, archive);
  assert.equal(result.ok, true, 'the stored archive still matches its manifest: ' + result.problems);
  // The report names the commit the archive was built from, so the rebuild must use it,
  // not the current HEAD.
  const rebuiltEntries = entries.concat([{name: 'QA-REPORT.md', data: Buffer.from(qaReport(stored.testedCommit), 'utf8')}]);
  const rebuilt = await extractArchive(zipStore(rebuiltEntries));
  assert.deepEqual(Object.fromEntries(rebuilt.files.map(f => [f.name, f.sha256])), stored.fileHashes, 'a rebuild from the current tree yields the same file hashes');
  assert.equal(crc32(archive), stored.crc32);
  assert.equal(await sha256(archive), stored.sha256);
  console.log(JSON.stringify({verify: 'PASS', testedCommit: stored.testedCommit, currentHead: head, sha256: stored.sha256, crc32: stored.crc32, files: stored.files, size: stored.size}));
} else {
  assert.equal(dirty, '', 'the worktree must be clean to bind the archive to a commit');
  const tableCommit = JSON.parse(readFileSync(join(root, '.ohcc/v7/evidence/developer-verification.json'), 'utf8')).testedCommit;
  const compared = assertPayloadEquals(tableCommit, head);
  const bytes = zipStore(entries.concat([{name: 'QA-REPORT.md', data: Buffer.from(qaReport(head), 'utf8')}]));
  const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: head, version, head, qaReport: 'QA-REPORT.md'});
  entry.criteriaCommit = tableCommit;
  entry.payloadCompared = compared;
  const result = await verifyArchive(entry, bytes);
  assert.equal(result.ok, true, 'the fresh archive verifies: ' + result.problems);
  mkdirSync(join(root, 'dist'), {recursive: true});
  writeFileSync(archivePath, bytes);
  writeFileSync(manifestPath, JSON.stringify(entry, null, 2) + '\n');
  writeFileSync(join(root, 'dist/SHA256SUMS.json'), JSON.stringify({file: 'ohcc-test.zip', sha256: entry.sha256, crc32: entry.crc32, size: entry.size, files: entry.files, testedCommit: entry.testedCommit, sourceSha256: entry.sourceSha256, version}, null, 2) + '\n');
  console.log(JSON.stringify({build: 'PASS', testedCommit: entry.testedCommit, ancestry: entry.ancestry, version, files: entry.files, size: entry.size, sha256: entry.sha256, crc32: entry.crc32, sourceSha256: entry.sourceSha256}));
}
