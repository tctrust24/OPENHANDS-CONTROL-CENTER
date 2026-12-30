// I04-I06, I10, L06, L07: the free AI layer. The offline analyser is exercised on
// real texts; the network layer is exercised only when an authorised free endpoint
// exists, and its absence is reported as NOT_RUN instead of a fake pass.
import assert from 'node:assert/strict';
import {
  analyseAnswer, adapterConfig, checkAdapter, requestPlan, createAdapter, sentences, FREE_ONLY_FLAG,
} from '../../../supabase/functions/openhands-control-center/v7/ai-adapter.mjs';

const ids = [];
const check = (id, name, fn) => {
  try { fn(); ids.push(id); console.log('PASS', id, name); }
  catch (error) { console.error('FAIL', id, name); console.error(error); process.exitCode = 1; throw error; }
};

const ANSWER = `Сессия завершена. Все тесты прошли, продукт полностью готов.
Блокер: нет доступа к подтверждённой квоте распознавания.
Матрица QA: 35 шагов, 0 падений, exit code 0, лог env-qa.json.
Сборка готова. Сборка не готова из-за отсутствия ключа.`;

check('I04', 'the offline analyser needs no key, no network and is deterministic', () => {
  const first = analyseAnswer(ANSWER);
  const second = analyseAnswer(ANSWER);
  assert.deepEqual(first, second);
  assert.equal(first.confidence, 'RULES');
  assert.equal(first.counts.blockers, 1);
  assert.ok(first.counts.supported >= 1);
  assert.deepEqual(sentences('A. B\nC'), ['A.', 'B', 'C']);
  assert.equal(analyseAnswer('').verdict, 'OK');
});

check('I05', 'an answer is analysed for contradictions, unsupported claims and blockers', () => {
  const result = analyseAnswer(ANSWER);
  const types = result.findings.map(f => f.type);
  assert.ok(types.includes('BLOCKER'), 'blocker found');
  assert.ok(types.includes('UNSUPPORTED_CLAIM'), 'absolute claim without evidence flagged');
  assert.ok(types.includes('CONTRADICTION'), 'ready and not ready in one answer flagged');
  assert.equal(result.verdict, 'REVIEW');
  assert.match(result.nextAction, /разобрать/);
});

check('I06', 'a claim with a real log is accepted and an empty claim is not', () => {
  const good = analyseAnswer('Матрица QA: 35 шагов, 0 падений, exit code 0, лог env-qa-20261229T201312Z.json.');
  assert.equal(good.findings.filter(f => f.type === 'UNSUPPORTED_CLAIM').length, 0);
  assert.equal(good.readinessDelta, 1);
  const bad = analyseAnswer('Всё готово на 100%.');
  assert.equal(bad.findings.filter(f => f.type === 'UNSUPPORTED_CLAIM').length, 1);
  assert.equal(bad.readinessDelta, -1);
});

check('I10', 'the product works with no external AI at all', () => {
  const adapter = createAdapter({});
  assert.equal(adapter.state.mode, 'offline');
  assert.equal(adapter.config.kind, 'offline');
  const out = adapter.analyse('Матрица QA: 0 падений, exit code 0, лог qa.json.');
  assert.equal(out.verdict, 'OK');
});

check('L06', 'a missing key, a missing model and a paid configuration are refused', () => {
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', [FREE_ONLY_FLAG]: '1'})), {ok: false, code: 'AI_URL_MISSING'});
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://api.example.dev', [FREE_ONLY_FLAG]: '1'})), {ok: false, code: 'AI_KEY_MISSING'});
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://api.example.dev', OHCC_AI_KEY: 'k'})), {ok: false, code: 'PAID_FALLBACK_FORBIDDEN'});
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://api.example.dev', OHCC_AI_KEY: 'k', [FREE_ONLY_FLAG]: '1'})), {ok: false, code: 'AI_MODEL_MISSING'});
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'pay-per-token', [FREE_ONLY_FLAG]: '1'})), {ok: false, code: 'AI_KIND_UNKNOWN'});
  assert.deepEqual(checkAdapter(adapterConfig({OHCC_AI_KIND: 'ollama', OHCC_AI_URL: 'http://127.0.0.1:11434', OHCC_AI_MODEL: 'llama3', [FREE_ONLY_FLAG]: '1'})), {ok: true, mode: 'ollama'});
});

check('L07', 'no paid fallback exists: the key stays in a header and a refused adapter never calls out', async () => {
  const config = adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://free.example.dev', OHCC_AI_KEY: 'secret-key', OHCC_AI_MODEL: 'm', [FREE_ONLY_FLAG]: '1'});
  const plan = requestPlan(config, 'prompt');
  assert.equal(plan.endpoint, 'https://free.example.dev/v1/chat/completions');
  assert.equal(plan.headers.authorization, 'Bearer secret-key');
  assert.ok(!plan.endpoint.includes('secret-key'), 'the key is never placed in the URL');
  assert.equal(plan.body.stream, false);
  assert.equal(plan.body.temperature, 0);
  assert.equal(plan.body.model, 'm');

  let calls = 0;
  const adapter = createAdapter({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://free.example.dev', OHCC_AI_MODEL: 'm'}, async () => { calls += 1; return Response.json({}); });
  await assert.rejects(() => adapter.ask('x'), /PAID_FALLBACK_FORBIDDEN/);
  assert.equal(calls, 0, 'a refused adapter performs no network call');
  const offline = await createAdapter({}).ask('Матрица QA: exit code 0, лог qa.json.');
  assert.equal(offline.mode, 'offline');
  assert.equal(offline.analysis.verdict, 'OK');
});

const env = process.env;
const live = checkAdapter(adapterConfig(env));
if (live.ok && live.mode !== 'offline') {
  const adapter = createAdapter(env);
  const started = Date.now();
  const result = await adapter.ask('Ответь одним словом: работает?');
  console.log(JSON.stringify({live: 'PASS', mode: live.mode, chars: result.text.length, ms: Date.now() - started}));
  ids.push('I04-live');
} else {
  console.log(JSON.stringify({live: 'NOT_RUN', reason: live.ok ? 'no external endpoint configured; offline analyser is the product default' : live.code}));
}

console.log(JSON.stringify({criteria: 6, ids: ['I04', 'I05', 'I06', 'I10', 'L06', 'L07'], checks: ids}));
