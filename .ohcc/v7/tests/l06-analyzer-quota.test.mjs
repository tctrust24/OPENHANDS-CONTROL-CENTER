// L06: strict free-quota guard inside the real analyzer module.
// The analyzer is offline by design; this test proves denial and the absence
// of any network/paid path. Transport is not mocked because none is used.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {observedAnswerAnalysis} from '../../../supabase/functions/openhands-control-center/v7/ai-adapter.mjs';
const src = await readFile(new URL('../../../supabase/functions/openhands-control-center/v7/ai-adapter.mjs', import.meta.url), 'utf8');
const text = 'Сборка завершена. Тест PASS. Ошибок нет.';
const cases = [
  ['free-confirmed', {confirmed:true, paid:false}, 'OFFLINE'],
  ['paid', {confirmed:true, paid:true}, 'REFUSED'],
  ['unconfirmed', {confirmed:false, paid:false}, 'REFUSED'],
  ['string-true', {confirmed:'true', paid:false}, 'REFUSED'],
  ['string-false', {confirmed:true, paid:'false'}, 'REFUSED'],
  ['numeric', {confirmed:1, paid:0}, 'REFUSED'],
  ['missing-paid', {confirmed:true}, 'REFUSED'],
  ['empty', {}, 'REFUSED'],
  ['null', null, 'REFUSED'],
  ['no-quota-arg', undefined, 'OFFLINE'],
];
let passed = 0; const failed = [];
for (const [name, quota, expected] of cases) {
  const r = quota === undefined ? observedAnswerAnalysis(text) : observedAnswerAnalysis(text, false, quota);
  if (r.mode === expected) passed += 1; else failed.push({name, got:r.mode});
}
try {
  assert.doesNotMatch(src, /\bfetch\s*\(|axios|https?:\/\/(?!.*example)/, 'no network call in the analyzer');
  passed += 1;
} catch (e) { failed.push({name:'no-network', got:e.message}); }
try {
  const denied = observedAnswerAnalysis(text, false, {confirmed:true, paid:true});
  assert.equal(denied.analysedChars, 0); assert.equal(denied.findings.length, 0);
  assert.match(denied.text, /Внешний вызов не выполнялся/);
  passed += 1;
} catch (e) { failed.push({name:'denied-does-no-work', got:e.message}); }
console.log(JSON.stringify({asserted: cases.length + 2, passed, failed}));
if (failed.length) process.exit(1);
