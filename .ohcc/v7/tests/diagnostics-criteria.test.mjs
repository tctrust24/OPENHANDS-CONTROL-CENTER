// P07 diagnostics evidence: classification, journal, connections, quota, cost,
// analyzer gate, paid-fallback refusal and recommended actions.
import assert from 'node:assert/strict';
import {classifyError, journalEntry, connectionState, quotaState, costState, analyzerQuota, noPaidFallback, recommendation, KINDS} from '../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs';

const checks = [];
const check = (id, name, fn) => { fn(); checks.push(id); console.log('PASS', id, name); };

check('L01', 'every failure lands in one bounded redacted journal entry', () => {
  const e = journalEntry({at: '2026-12-29T10:00:00Z', stage: 'P03', status: 401, message: 'invalid api key sk-live-abcdefghijklmnopqrstuvwx', source: 'openhands'});
  assert.equal(e.code, 'AUTH_MODEL');
  assert.equal(e.kind, KINDS.AUTH_MODEL);
  assert.doesNotMatch(e.message, /sk-live-abcdefghijklmnopqrstuvwx/);
  assert.equal(e.at, '2026-12-29T10:00:00Z');
  assert.equal(journalEntry({at: 'not a date', message: 'x'.repeat(2000)}).message.length, 500);
  assert.equal(journalEntry({message: 'boom'}).at, null);
});

check('L02', 'model authorisation failures are separated from owner authorisation', () => {
  assert.equal(classifyError(401, 'invalid api key'), 'AUTH_MODEL');
  assert.equal(classifyError(403, 'origin not allowed'), 'FORBIDDEN');
  assert.equal(classifyError(400, 'auth_date is too old'), 'UNKNOWN');
  assert.equal(recommendation('AUTH_MODEL'), 'Проверить активный профиль OpenHands; поручение не отправлять.');
});

check('L03', 'quota and resource limits are classified and never invented', () => {
  assert.equal(classifyError(429, 'too many requests'), 'RATE_LIMIT');
  assert.equal(classifyError(402, 'insufficient quota'), 'QUOTA');
  assert.deepEqual(quotaState(null).remaining, null);
  assert.equal(quotaState(null).state, 'UNOBSERVED');
  assert.equal(quotaState(17).state, 'OBSERVED');
});

check('L04', 'connection health distinguishes failure from an unchecked connection', () => {
  const s = connectionState({openhands: true, github: false});
  assert.deepEqual(s.connections, {openhands: 'OK', github: 'FAILED', telegram: 'UNKNOWN', database: 'UNKNOWN'});
  assert.equal(s.allOk, false);
  assert.equal(connectionState({openhands: true, github: true, telegram: true, database: true}).allOk, true);
});

check('L05', 'cost is not observable without a confirmed API and is never zero-filled', () => {
  const c = costState({apiConfirmed: false});
  assert.equal(c.state, 'NOT_OBSERVABLE');
  assert.equal(c.eur, null);
  assert.notEqual(c.eur, 0);
  assert.equal(costState({apiConfirmed: true, amount: 0}).eur, 0);
});

check('L06', 'the analyzer stays closed until a free quota is confirmed', () => {
  assert.equal(analyzerQuota({}).allowed, false);
  assert.equal(analyzerQuota({}).code, 'QUOTA_UNCONFIRMED');
  assert.equal(analyzerQuota({confirmed: true, paid: true}).code, 'PAID_FORBIDDEN');
  assert.equal(analyzerQuota({confirmed: true}).allowed, true);
});

check('L07', 'a single confirmed profile is required and any fallback is refused', () => {
  assert.equal(noPaidFallback([{name: 'Default', model: 'openhands/deepseek-v4.1-flash'}], 'Default').ok, true);
  assert.equal(noPaidFallback([{name: 'Default', model: 'm'}], 'Other').code, 'PROFILE_UNVERIFIED');
  assert.equal(noPaidFallback([{name: 'Default', model: 'm'}, {name: 'Default', model: 'n'}], 'Default').ok, false);
  assert.equal(noPaidFallback([{name: 'Default', model: 'm', fallback: true}], 'Default').code, 'FALLBACK_FORBIDDEN');
  assert.equal(noPaidFallback([{name: 'Default', model: 'm', fallback_models: ['x']}], 'Default').code, 'FALLBACK_FORBIDDEN');
});

check('L08', 'every diagnostic code carries one Russian recommendation', () => {
  for (const code of Object.keys(KINDS)) {
    const text = recommendation(code);
    assert.ok(typeof text === 'string' && text.length > 10, code);
    assert.match(text, /[А-Яа-я]/, code + ' must be Russian');
  }
  assert.equal(recommendation('NOPE'), recommendation('UNKNOWN'));
});

console.log(JSON.stringify({criteria: checks.length, ids: checks}));
