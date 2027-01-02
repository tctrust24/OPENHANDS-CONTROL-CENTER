// K01/K06 behavioural checks on the real builds module. No archive fixtures are
// faked: the rejection paths run before any archive parsing, and the pure
// helpers are exercised directly. This is not independent acceptance.
import assert from 'node:assert/strict';
import {buildEntry, versionHistory, telegramDelivery} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
const good = 'a'.repeat(40), other = 'b'.repeat(40);
let passed = 0; const failed = [];
const t = async (n, fn) => { try { await fn(); passed += 1; } catch (e) { failed.push(n + ': ' + e.message); } };
await t('K01 unknown channel refused', async () => {
  await assert.rejects(() => buildEntry({channel:'BETA', bytes:new Uint8Array(), testedCommit:good, version:'7.0.0', head:good}), /CHANNEL_UNKNOWN/);
});
await t('K01 unverified commit refused', async () => {
  await assert.rejects(() => buildEntry({channel:'TEST', bytes:new Uint8Array(), testedCommit:'abc', version:'7.0.0', head:'abc'}), /COMMIT_UNVERIFIED/);
});
await t('K01 unverified version refused', async () => {
  await assert.rejects(() => buildEntry({channel:'TEST', bytes:new Uint8Array(), testedCommit:good, version:'RC8', head:good}), /VERSION_UNVERIFIED/);
});
await t('K01 missing head refused', async () => {
  await assert.rejects(() => buildEntry({channel:'TEST', bytes:new Uint8Array(), testedCommit:good, version:'7.0.0', head:null}), /BUILD_HEAD_UNVERIFIED/);
});
await t('K01 head different from tested commit refused', async () => {
  await assert.rejects(() => buildEntry({channel:'TEST', bytes:new Uint8Array(), testedCommit:good, version:'7.0.0', head:other}), /BUILD_ANCESTRY_UNVERIFIED/);
});
await t('K08 telegram blocked without authorised recipient', () => {
  const r = telegramDelivery({recipientAuthorized:false, entry:{sha256:'c'.repeat(64), file:'ohcc-test.zip'}});
  assert.equal(r.state, 'BLOCKED'); assert.equal(r.code, 'RECIPIENT_UNCONFIRMED');
});
await t('K08 telegram blocked for unverified archive', () => {
  const r = telegramDelivery({recipientAuthorized:true, entry:{sha256:'short', file:'x'}});
  assert.equal(r.state, 'BLOCKED'); assert.equal(r.code, 'ARCHIVE_UNVERIFIED');
});
await t('K08 telegram ready only with both facts', () => {
  const r = telegramDelivery({recipientAuthorized:true, entry:{sha256:'c'.repeat(64), file:'ohcc-test.zip'}});
  assert.equal(r.state, 'READY'); assert.equal(r.code, 'OK');
});
await t('K06 history deduplicates channel@version', () => {
  const h = versionHistory([
    {channel:'TEST', version:'7.0.0', builtAt:'2026-12-01'},
    {channel:'TEST', version:'7.0.0', builtAt:'2026-12-02'},
    {channel:'STORE', version:'7.0.0', builtAt:'2026-12-03'},
  ]);
  assert.equal(h.length, 2);
});
await t('K06 history sorted newest first', () => {
  const h = versionHistory([
    {channel:'TEST', version:'7.0.0', builtAt:'2026-12-01'},
    {channel:'STORE', version:'7.1.0', builtAt:'2026-12-05'},
  ]);
  assert.deepEqual(h.map(e => e.version), ['7.1.0','7.0.0']);
});
await t('K06 empty history is empty', () => assert.deepEqual(versionHistory([]), []));
console.log(JSON.stringify({asserted: passed + failed.length, passed, failed}));
if (failed.length) process.exit(1);
