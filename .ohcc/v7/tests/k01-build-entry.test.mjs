// K01 positive path: a real ZIP with the required entries yields a real entry
// with sha256/crc32/size, and a tampered archive is rejected.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildEntry, verifyArchive, extractArchive} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
const bytes = new Uint8Array(await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/.ohcc/v7/tests/fixtures/k01-required.zip'));
const head = 'a'.repeat(40);
let passed = 0; const failed = [];
const t = async (n, fn) => { try { await fn(); passed += 1; } catch (e) { failed.push(n + ': ' + e.message); } };
let entry;
await t('K01 real archive produces a verified entry', async () => {
  entry = await buildEntry({channel:'TEST', bytes, testedCommit:head, version:'7.0.0', head, qaReport:'QA-REPORT.md', builtAt:'2026-12-29'});
  assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Number.isInteger(entry.crc32) && entry.crc32 >= 0 && entry.crc32 <= 0xffffffff, 'crc32 is an unsigned integer');
  assert.equal(entry.size, bytes.length);
  assert.equal(entry.ancestry, 'SAME_COMMIT');
  assert.equal(entry.download, '/builds/ohcc-test.zip');
  assert.ok(entry.files >= 3);
});
await t('K01 archive without required entries refused', async () => {
  const empty = new Uint8Array(await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/.ohcc/v7/tests/fixtures/k01-incomplete.zip'));
  await assert.rejects(() => buildEntry({channel:'STORE', bytes:empty, testedCommit:head, version:'7.0.0', head}), /ARCHIVE_INCOMPLETE/);
});
await t('K04 stored entry re-verifies against its bytes', async () => {
  const r = await verifyArchive(entry, bytes);
  assert.equal(r.ok, true);
});
await t('K04 tampered bytes rejected', async () => {
  const bad = bytes.slice(); bad[bad.length - 10] ^= 0xff;
  const r = await verifyArchive(entry, bad);
  assert.equal(r.ok, false);
  assert.ok(r.problems.includes('sha256'), 'sha256 mismatch must be reported: ' + r.problems.join(','));
});
await t('K02 extraction lists every file with a hash', async () => {
  const a = await extractArchive(bytes);
  assert.ok(a.files.every(f => /^[a-f0-9]{64}$/.test(f.sha256)));
});
console.log(JSON.stringify({asserted: passed + failed.length, passed, failed}));
if (failed.length) process.exit(1);
