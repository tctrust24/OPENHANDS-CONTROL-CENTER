// P08 build evidence: a real ZIP produced by python3 zipfile is hashed, listed and
// re-verified; TEST/STORE channels, version history and Telegram gating are checked.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildEntry, verifyArchive, listArchive, versionHistory, telegramDelivery, crc32, REQUIRED} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';

const dir = mkdtempSync(join(tmpdir(), 'ohcc-build-'));
const checks = [];
const check = async (id, name, fn) => { await fn(); checks.push(id); console.log('PASS', id, name); };
const commit = 'f'.repeat(40);
try {
  execFileSync('python3', ['-c', `
import zipfile, os
root = ${JSON.stringify(dir)}
for name in ${JSON.stringify(REQUIRED)}:
    target = os.path.join(root, 'src', name)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    open(target, 'w').write('<html></html>' if name.endswith('.html') else ('# QA' if name.endswith('.md') else 'export {}'))
with zipfile.ZipFile(os.path.join(root, 'ohcc-test.zip'), 'w', zipfile.ZIP_DEFLATED) as z:
    for name in ${JSON.stringify(REQUIRED)}:
        z.write(os.path.join(root, 'src', name), name)
`], {stdio: 'pipe'});
  const bytes = new Uint8Array(readFileSync(join(dir, 'ohcc-test.zip')));
  const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0', qaReport: 'QA-REPORT.md', builtAt: '2026-12-29T10:00:00Z', head: commit});

  await check('K01', 'a build section entry is produced from a real archive', () => {
    assert.equal(entry.file, 'ohcc-test.zip');
    assert.equal(entry.files, REQUIRED.length);
    assert.equal(entry.channel, 'TEST');
  });

  await check('K02', 'the archive is current: it carries the tested commit and a version', async () => {
    assert.equal(entry.testedCommit, commit);
    assert.equal(entry.version, '7.0.0');
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes, testedCommit: 'nope', version: '7.0.0'}), /COMMIT_UNVERIFIED/);
    return buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0', head: commit}).then(x => assert.equal(x.testedCommit, commit));
  });

  await check('K03', 'the build is bound to the tested version, its exact revision and its report', async () => {
    assert.equal(entry.qaReport, 'QA-REPORT.md');
    assert.match(entry.testedCommit, /^[a-f0-9]{40}$/);
    assert.equal(entry.ancestry, 'SAME_COMMIT');
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0'}), /BUILD_HEAD_UNVERIFIED/);
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0', head: 'a'.repeat(40)}), /BUILD_ANCESTRY_UNVERIFIED/);
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes, testedCommit: commit, version: '7.0.0', head: 'short'}), /HEAD_UNVERIFIED/);
  });

  await check('K04', 'SHA256, CRC32 and unpacking all verify, and a corrupted byte is caught', () => {
    const listed = listArchive(bytes);
    assert.deepEqual(listed.names.sort(), [...REQUIRED].sort());
    assert.equal(crc32(bytes), entry.crc32);
    assert.equal(entry.size, bytes.length);
    return Promise.all([
      verifyArchive(entry, bytes).then(r => assert.equal(r.ok, true)),
      (async () => {
        const corrupt = Uint8Array.from(bytes);
        corrupt[0] ^= 0xff;
        const bad = await verifyArchive(entry, corrupt);
        assert.equal(bad.ok, false);
        assert.ok(bad.problems.includes('sha256'));
      })(),
    ]);
  });

  await check('K05', 'TEST and STORE are separate channels and an unknown channel is refused', async () => {
    await assert.rejects(() => buildEntry({channel: 'PROD', bytes, testedCommit: commit, version: '7.0.0'}), /CHANNEL_UNKNOWN/);
    return buildEntry({channel: 'STORE', bytes, testedCommit: commit, version: '7.0.0', head: commit}).then(store => {
      assert.equal(store.file, 'ohcc-store.zip');
      assert.notEqual(store.download, entry.download);
    });
  });

  await check('K06', 'the version history is newest first without duplicates', () => {
    const history = versionHistory([
      {channel: 'TEST', version: '7.0.0', builtAt: '2026-12-28T10:00:00Z'},
      {channel: 'TEST', version: '7.0.0', builtAt: '2026-12-28T10:00:00Z'},
      {channel: 'STORE', version: '7.0.0', builtAt: '2026-12-29T10:00:00Z'},
      {channel: 'TEST', version: '6.0.0', builtAt: '2026-12-27T10:00:00Z'},
    ]);
    assert.equal(history.length, 3);
    assert.equal(history[0].channel, 'STORE');
    assert.deepEqual(history.map(x => x.version), ['7.0.0', '7.0.0', '6.0.0']);
  });

  await check('K07', 'the panel download link is stable and channel specific', () => {
    assert.equal(entry.download, '/builds/ohcc-test.zip');
    assert.match(entry.download, /^\/builds\/[\w.-]+\.zip$/);
  });

  await check('K08', 'Telegram delivery is blocked without an authorised recipient', () => {
    assert.equal(telegramDelivery({entry}).state, 'BLOCKED');
    assert.equal(telegramDelivery({entry}).code, 'RECIPIENT_UNCONFIRMED');
    assert.equal(telegramDelivery({recipientAuthorized: true, entry}).state, 'READY');
    assert.equal(telegramDelivery({recipientAuthorized: true, entry: {file: 'x.zip'}}).code, 'ARCHIVE_UNVERIFIED');
  });

  console.log(JSON.stringify({criteria: checks.length, ids: checks}));
} finally {
  rmSync(dir, {recursive: true, force: true});
}
