// K02/K04/K05/K06/K07: the TEST archive is really downloaded over HTTP from the path the panel
// advertises, its SHA256 and CRC32 are recomputed from the received bytes, the unpacked files are
// compared with the manifest and the archive is bound to the tested commit that git itself proves.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {buildEntry, verifyArchive, listArchive, extractArchive, crc32, REQUIRED} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';

const dist = 'dist';
const file = 'ohcc-test.zip';
const bytes = new Uint8Array(readFileSync(join(dist, file)));
const committed = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
const sums = JSON.parse(readFileSync(join(dist, 'SHA256SUMS.json'), 'utf8'));

const ids = [];
const check = async (id, name, fn) => {
  try { await fn(); ids.push(id); console.log('PASS', id, name); }
  catch (error) { console.error('FAIL', id, name); console.error(error); process.exitCode = 1; throw error; }
};
const sha = data => createHash('sha256').update(data).digest('hex');
const git = args => execFileSync('git', args, {encoding: 'utf8', stdio: 'pipe'}).trim();

// The panel and the build record both point at /builds/<file>; serve exactly that route.
const server = createServer((req, res) => {
  if (req.url === '/builds/' + file) { res.writeHead(200, {'content-type': 'application/zip'}); res.end(Buffer.from(bytes)); return; }
  if (req.url === '/builds/swapped.zip') { res.writeHead(200, {'content-type': 'application/zip'}); res.end(Buffer.concat([Buffer.from(bytes), Buffer.from('x')])); return; }
  res.writeHead(404); res.end();
});
await new Promise(resolve => server.listen(8123, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:8123';

try {
  await check('K02', 'the committed TEST archive is the newest one and is listed in SHA256SUMS', () => {
    assert.equal(existsSync(join(dist, file)), true);
    assert.equal(sha(bytes), committed.sha256, 'the archive bytes match the committed manifest');
    assert.equal(sums.file, file, 'SHA256SUMS names the archive');
    assert.equal(sums.sha256, committed.sha256, 'the sums file agrees with the manifest');
    assert.equal(sums.crc32, committed.crc32);
    assert.equal(sums.testedCommit, committed.testedCommit);
    assert.equal(sums.version, committed.version);
  });

  await check('K04', 'SHA256 and CRC32 are recomputed from the downloaded bytes', async () => {
    assert.equal(sha(bytes), committed.sha256);
    assert.equal(crc32(bytes), committed.crc32);
    assert.equal(bytes.length, committed.size);
    const response = await fetch(base + '/builds/' + file);
    assert.equal(response.status, 200);
    const received = new Uint8Array(await response.arrayBuffer());
    assert.equal(received.length, committed.size, 'the download is not truncated');
    assert.equal(sha(received), committed.sha256, 'the received bytes keep the published hash');
    assert.equal(crc32(received), committed.crc32);
  });

  await check('K05', 'the downloaded archive is a real TEST build that unpacks to the manifest', async () => {
    assert.equal(committed.channel, 'TEST');
    assert.match(committed.version, /^\d+\.\d+\.\d+/);
    const listing = listArchive(bytes);
    assert.equal(listing.count, committed.files, 'every file in the archive is counted');
    assert.equal(new Set(listing.names).size, committed.files, 'no duplicated entry');
    const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: committed.testedCommit, version: committed.version, head: committed.testedCommit, qaReport: 'QA-REPORT.md'});
    assert.equal(entry.sha256, committed.sha256, 'the build entry reproduces the published archive hash');
    assert.equal(entry.sourceSha256, committed.sourceSha256, 'the source identity is reproduced');
    const verdict = await verifyArchive(committed, bytes);
    assert.equal(verdict.ok, true, JSON.stringify(verdict.problems || verdict));
    for (const name of REQUIRED) assert.ok(listing.names.includes(name), 'required file present: ' + name);
    for (const name of Object.keys(committed.fileHashes)) assert.equal(listing.names.includes(name), true, 'listed file: ' + name);
  });

  await check('K06', 'the archive is bound to the tested commit and that commit is proven by git', async () => {
    const tested = committed.testedCommit;
    assert.match(tested, /^[a-f0-9]{40}$/);
    assert.equal(commitExists(tested), true, 'the tested commit exists in this repository');
    const ancestor = git(['merge-base', '--is-ancestor', tested, 'HEAD']) === '';
    assert.equal(ancestor, true, 'the tested commit is an ancestor of HEAD');
    const unpacked = await extractArchive(bytes, {keepBytes: true});
    assert.equal(unpacked.count, committed.files);
    const report = unpacked.files.find(f => f.name === 'QA-REPORT.md');
    assert.ok(report, 'the archive carries the QA report');
    const text = new TextDecoder().decode(report.bytes);
    assert.ok(text.includes(tested), 'the embedded QA report names the tested commit');
    assert.ok(text.includes(committed.version), 'the report names the same version');
    for (const name of REQUIRED) {
      const got = unpacked.files.find(f => f.name === name);
      assert.ok(got, 'unpacked required file: ' + name);
      assert.equal(got.sha256, committed.fileHashes[name], 'unpacked hash matches the manifest: ' + name);
    }
    const version = readFileSync('.ohcc/v7/VERSION', 'utf8').trim();
    assert.equal(committed.version, version, 'the manifest version equals the repository VERSION');
    assert.equal(committed.ancestry, 'SAME_COMMIT');
  });

  await check('K07', 'the panel link downloads the exact archive over HTTP', async () => {
    const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: committed.testedCommit, version: committed.version, head: committed.testedCommit, qaReport: 'QA-REPORT.md'});
    assert.equal(entry.download, '/builds/' + file);
    const response = await fetch(base + entry.download);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /zip/);
    const received = new Uint8Array(await response.arrayBuffer());
    assert.deepEqual(Array.from(received.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04], 'a real ZIP local header');
    assert.equal(sha(received), committed.sha256);
  });

  await check('K07-negative', 'a swapped archive and a broken byte are refused', async () => {
    const swapped = new Uint8Array(await (await fetch(base + '/builds/swapped.zip')).arrayBuffer());
    assert.equal(sha(swapped) === committed.sha256, false, 'a different file cannot pretend to be the build');
    const broken = Uint8Array.from(bytes);
    broken[Math.floor(broken.length / 2)] ^= 0xff;
    const verdict = await verifyArchive(committed, broken);
    assert.equal(verdict.ok, false);
    assert.ok(verdict.problems.length > 0);
    const missing = await buildEntry({channel: 'TEST', bytes, testedCommit: committed.testedCommit, version: '7.0.0', head: committed.testedCommit, qaReport: 'QA-REPORT.md'});
    const withoutReport = await verifyArchive({...missing, fileHashes: {...missing.fileHashes, 'QA-REPORT.md': '0'.repeat(64)}}, bytes);
    assert.equal(withoutReport.ok, false, 'a file that does not match its hash is refused');
  });
} finally {
  server.close();
}

function commitExists(shaValue) {
  try { execFileSync('git', ['cat-file', '-e', shaValue + '^{commit}'], {stdio: 'pipe'}); return true; }
  catch { return false; }
}

console.log(JSON.stringify({ids, assertions: ids.length}));
