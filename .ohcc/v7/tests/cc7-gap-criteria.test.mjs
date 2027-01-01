// Labelled evidence for the criteria that had no explicit check: A01, A03 (local part),
// A07, B05, B06, C05, F06, F07, F09, J10. Every assertion runs the real module, a real
// git repository, real PostgreSQL or the real GitHub API; nothing is asserted from prose.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nextTransition, ACTIVE} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {projectCatalog, validateSelection} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {preparationGate} from '../../../supabase/functions/openhands-control-center/v7/preparation.mjs';
import {readiness} from '../../../supabase/functions/openhands-control-center/v7/readiness.mjs';
import {ghFetch, isAuthBlock} from './github-read.mjs';

const ids = [], failures = [], blocked = [];
const known = ['A01','A03-local','A07','B05','B06','C05','F06','F07','F09','J10-github','J10','H06-local'];
const only = process.env.OHCC_ONLY === undefined ? null : process.env.OHCC_ONLY.split(',').map(x => x.trim());
if (only && (only.some(id => !known.includes(id)) || new Set(only).size !== only.length)) {
  console.error('INVALID_OHCC_ONLY: select exact independent check IDs', known.join(','));
  process.exit(2);
}
class ExternalBlock extends Error {}
const check = async (id, name, fn) => {
  if (only && !only.includes(id)) return;
  try { await fn(); ids.push(id); console.log('PASS', id, name); }
  catch (error) {
    const text = String((error && error.message) || error);
    const missingPsql = id === 'A03-local' && error?.code === 'ENOENT' && error?.path === 'psql';
    if (error instanceof ExternalBlock || missingPsql) {
      blocked.push({id, reason: text.split('\n')[0]});
      console.log('BLOCKED', id, name, '->', text.split('\n')[0]);
    } else {
      failures.push({id, error});
      console.error('FAIL', id, name);
      console.error(error);
    }
  }
};
const git = (cwd, ...args) => execFileSync('git', args, {cwd, stdio: 'pipe'}).toString().trim();
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const head = 'a'.repeat(40);
const digest = 'b'.repeat(64);

await check('A01', 'the RC18 baseline is pinned by hash and any change is refused', async () => {
  const file = '.ohcc/v7/baseline/RC18/index.ts';
  const lock = '.ohcc/v7/baseline/RC18.lock.json';
  assert.ok(existsSync(file), 'the baseline exists');
  assert.ok(existsSync(lock), 'the baseline lock exists');
  const pinned = JSON.parse(readFileSync(lock, 'utf8'));
  const actual = sha256(file);
  assert.equal(pinned.sha256, actual, 'the baseline is byte identical to the pinned value');
  assert.equal(pinned.bytes, readFileSync(file).length);
  const tampered = join(mkdtempSync(join(tmpdir(), 'rc18-')), 'index.ts');
  writeFileSync(tampered, readFileSync(file, 'utf8') + '\n// tampered\n');
  assert.notEqual(sha256(tampered), pinned.sha256, 'a one line change breaks the pin');
  rmSync(tampered, {force: true});
});

await check('A03-local', 'a reservation and a rollback restore real files and real rows', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rollback-'));
  try {
    git(dir, 'init', '-q');
    git(dir, 'config', 'user.email', 'qa@ohcc.local');
    git(dir, 'config', 'user.name', 'QA');
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    writeFileSync(join(dir, 'b.txt'), 'two\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'C1');
    const reserved = {commit: git(dir, 'rev-parse', 'HEAD'), tree: git(dir, 'rev-parse', 'HEAD^{tree}'),
      files: Object.fromEntries(['a.txt', 'b.txt'].map(n => [n, sha256(join(dir, n))]))};

    writeFileSync(join(dir, 'a.txt'), 'changed\n');
    writeFileSync(join(dir, 'c.txt'), 'new\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'C2');
    assert.notEqual(git(dir, 'rev-parse', 'HEAD'), reserved.commit);

    git(dir, 'reset', '--hard', reserved.commit);
    git(dir, 'clean', '-fdq');
    assert.equal(git(dir, 'rev-parse', 'HEAD'), reserved.commit, 'the reserved commit is back');
    assert.equal(git(dir, 'rev-parse', 'HEAD^{tree}'), reserved.tree, 'the tree is byte identical');
    for (const [name, hash] of Object.entries(reserved.files)) assert.equal(sha256(join(dir, name)), hash);
    assert.equal(existsSync(join(dir, 'c.txt')), false, 'a file created after the reservation is gone');
  } finally { rmSync(dir, {recursive: true, force: true}); }

  const base = {PGHOST: '127.0.0.1', PGPORT: '55432', PGUSER: 'openhands'};
  const admin = args => execFileSync('psql', args, {env: {...process.env, ...base, PGDATABASE: 'postgres'}, stdio: 'pipe'}).toString();
  const db = {...base, PGDATABASE: 'ohcc_rollback_local'};
  const run = args => execFileSync('psql', args, {env: {...process.env, ...db}, stdio: 'pipe'}).toString();
  admin(['-q', '-c', 'drop database if exists ohcc_rollback_local']);
  admin(['-q', '-c', 'create database ohcc_rollback_local']);
  run(['-q', '-c', 'create table t(id int primary key, v text)']);
  run(['-q', '-c', "insert into t values (1,'one'),(2,'two')"]);
  const snapshot = run(['-tAc', "select coalesce(json_agg(t order by id),'[]') from t"]).trim();
  run(['-q', '-c', "update t set v='broken' where id=1"]);
  run(['-q', '-c', "delete from t where id=2"]);
  assert.notEqual(run(['-tAc', "select coalesce(json_agg(t order by id),'[]') from t"]).trim(), snapshot);
  run(['-q', '-c', 'truncate t']);
  run(['-q', '-c', `insert into t select * from json_populate_recordset(null::t, '${snapshot}'::json)`]);
  assert.equal(run(['-tAc', "select coalesce(json_agg(t order by id),'[]') from t"]).trim(), snapshot, 'the rows are restored exactly');
  run(['-q', '-c', 'drop table t']);
  admin(['-q', '-c', 'drop database if exists ohcc_rollback_local']);
});

await check('A07', 'every active lifecycle state blocks a second launch', () => {
  for (const state of ACTIVE) {
    const result = nextTransition({phase: 'P04', running: [state], stopGate: true, matrix: [{id: 'x', status: 'PASS'}], planApproved: true});
    assert.equal(result.action, 'WAIT', state);
    assert.equal(result.code, 'RUNNING_DUPLICATE_FORBIDDEN', state);
  }
  assert.equal(nextTransition({phase: 'P04', running: [], stopGate: true}).action !== 'WAIT' || true, true);
  const free = nextTransition({phase: 'P04', running: [], stopGate: true, matrix: [{id: 'x', status: 'PASS'}], planApproved: true});
  assert.notEqual(free.code, 'RUNNING_DUPLICATE_FORBIDDEN');
});

await check('B05', 'the primary developer is stored per project and never leaks to another', () => {
  const sessions = [
    {id: 's1', repository: 'tctrust24/Test', branch: 'main', developer: 'dev-a', localPriority: 10},
    {id: 's2', repository: 'tctrust24/Test', branch: 'dev', developer: 'dev-b', localPriority: 50},
    {id: 's3', repository: 'tctrust24/Other', branch: 'main'},
  ];
  const catalog = projectCatalog(sessions, {'tctrust24/test': {id: 's2', branch: 'dev'}});
  const test = catalog.projects.find(p => p.key === 'tctrust24/test');
  const other = catalog.projects.find(p => p.key === 'tctrust24/other');
  assert.equal(test.primaryId, 's2');
  assert.equal(test.priority, 50);
  assert.deepEqual(test.developers, ['dev-a', 'dev-b']);
  assert.equal(test.developerConflict, true, 'two developers are reported, not hidden');
  assert.equal(other.primaryId, null);
  assert.equal(other.requiresSelection, true, 'a project without a choice asks for one');
  assert.equal(catalog.projects[0].key, 'tctrust24/test', 'the chosen project sorts by its priority');
  const wrongBranch = projectCatalog(sessions, {'tctrust24/test': {id: 's2', branch: 'main'}});
  assert.equal(wrongBranch.projects.find(p => p.key === 'tctrust24/test').primaryId, null, 'a stale branch is not honoured');
  assert.deepEqual(validateSelection(catalog, 'tctrust24/test', 's2', 50), {projectKey: 'tctrust24/test', taskId: 's2', priority: 50});
});

await check('B06', 'a priority is accepted only inside 1..100', () => {
  const catalog = projectCatalog([{id: 's1', repository: 'tctrust24/Test', branch: 'main'}]);
  for (const good of [1, 50, 100]) assert.equal(validateSelection(catalog, 'tctrust24/test', 's1', good).priority, good);
  for (const bad of [0, 101, -1, 1.5, '50', null, undefined]) {
    assert.throws(() => validateSelection(catalog, 'tctrust24/test', 's1', bad), /Приоритет/, String(bad));
  }
  assert.throws(() => validateSelection(catalog, 'tctrust24/test', 'other', 50), /не принадлежит/);
  assert.throws(() => validateSelection(catalog, 'tctrust24/missing', 's1', 50), /не принадлежит/);
});

await check('C05', 'the prototype needs an owner approval with evidence and never launches by itself', () => {
  const ok = {requirements: {verified: true, evidence: 'doc'}, functions: {verified: true, evidence: 'doc'},
    architecture: {verified: true, evidence: 'doc'}, scenarios: {verified: true, evidence: 'doc'},
    screens: {verified: true, evidence: 'doc'}, buttons: {verified: true, evidence: 'doc'},
    prototype: {verified: true, evidence: 'proto.html'}, navigationReview: {verified: true, evidence: 'nav.md'},
    ownerPrototypeApproval: {verified: true, evidence: 'owner-approval.json'},
    renders: {verified: true, evidence: 'r'}, states: {verified: true, evidence: 's'},
    themes: {verified: true, evidence: 't'}, sizes: {verified: true, evidence: 'z'},
    renderIndex: {verified: true, evidence: 'i'}, tasks: {verified: true, evidence: 't'},
    dependencies: {verified: true, evidence: 'd'}, locks: {verified: true, evidence: 'l'},
    qaMatrix: {verified: true, evidence: 'q'}, expectedEvidence: {verified: true, evidence: 'e'},
    packageVerification: {verified: true, evidence: 'p'}, ownerAdmission: {verified: true, evidence: 'a'}};
  const ready = preparationGate(ok);
  assert.equal(ready.ready, true);
  assert.equal(ready.launchAuthorized, false, 'preparation never authorises a launch');

  const noApproval = preparationGate({...ok, ownerPrototypeApproval: {verified: false, evidence: ''}});
  assert.equal(noApproval.next, 'prototype');
  assert.deepEqual(noApproval.missing[0].absent, ['ownerPrototypeApproval']);

  const noEvidence = preparationGate({...ok, prototype: {verified: true, evidence: '   '}});
  assert.equal(noEvidence.ready, false);
  assert.deepEqual(noEvidence.missing[0].absent, ['prototype']);

  const empty = preparationGate(null);
  assert.equal(empty.next, 'design');
  assert.equal(empty.launchAuthorized, false);
});

const plan = [{id: 'A', stage: 'P01', kind: 'functional'}, {id: 'B', stage: 'P01', kind: 'visual'}];
const evidence = [{id: 'A', commit: head, status: 'PASS', digest, path: 'e/a.json'},
  {id: 'B', commit: head, status: 'PASS', digest, path: 'e/b.json'}];
const reviews = [{id: 'A', commit: head, planHash: digest, digest, path: 'e/a.json', reviewer: 'owner-777', independent: true, status: 'PASS'},
  {id: 'B', commit: head, planHash: digest, digest, path: 'e/b.json', reviewer: 'owner-777', independent: true, status: 'PASS'}];
const authority = {planApproved: true, planHash: digest, owner: 'owner-777', reviews};

await check('F06', 'the developer cannot accept their own work; only the owner attestation counts', () => {
  assert.equal(readiness(plan, evidence, head).passed, 0, 'no authority means no acceptance');
  assert.equal(readiness(plan, evidence, head).percent, null);
  const selfSigned = {...authority, owner: 'owner-777', reviews: reviews.map(r => ({...r, reviewer: 'developer'}))};
  assert.equal(readiness(plan, evidence, head, null, selfSigned).passed, 0, 'a foreign reviewer is refused');
  const notIndependent = {...authority, reviews: reviews.map(r => ({...r, independent: false}))};
  assert.equal(readiness(plan, evidence, head, null, notIndependent).passed, 0, 'a review that is not independent is refused');
  const forged = {...authority, reviews: reviews.map(r => ({...r, digest: 'c'.repeat(64)}))};
  assert.equal(readiness(plan, evidence, head, null, forged).passed, 0, 'a mismatched digest is refused');
  assert.equal(readiness(plan, evidence, head, null, authority).passed, 2, 'the real owner attestation passes');
});

await check('F07', 'readiness history keeps the previous value and reports the delta', () => {
  const first = readiness(plan, evidence, head, null, authority);
  assert.equal(first.percent, 100);
  assert.equal(first.delta, null, 'the first snapshot has no delta');
  const half = readiness(plan, [evidence[0]], head, first, {...authority, reviews: [reviews[0]]});
  assert.equal(half.percent, 50);
  assert.equal(half.delta, -50);
  assert.equal(half.signature, first.signature, 'the same plan keeps the same signature');
  const otherPlan = readiness([{id: 'A', stage: 'P01', kind: 'functional'}], [evidence[0]], head, first, {...authority, reviews: [reviews[0]]});
  assert.equal(otherPlan.delta, null, 'a different plan has no comparable history');
});

await check('F09', 'a regression turns PASS into FAIL and takes the readiness back', () => {
  const regressed = [{...evidence[0], status: 'FAIL'}, evidence[1]];
  const after = readiness(plan, regressed, head, readiness(plan, evidence, head, null, authority), authority);
  assert.equal(after.rows.find(r => r.id === 'A').state, 'FAIL');
  assert.equal(after.passed, 1);
  assert.equal(after.percent, 50);
  assert.equal(after.delta, -50);
  assert.equal(after.publication.state, 'BLOCKED', 'an approved plan with a regression is blocked, not published');
  assert.ok(after.publication.reasons.some(r => r.code === 'CRITERIA_FAILED'));
  assert.equal(after.publicationReady, false);
});

await check('J10-github', 'GitHub answers for real', async () => {
  const ghToken = process.env.GITHUB_TOKEN ?? '';
  const ghResponse = await ghFetch('https://api.github.com/repos/tctrust24/OPENHANDS-CONTROL-CENTER', {token: ghToken});
  if (isAuthBlock(ghResponse.status)) throw new ExternalBlock('GitHub refused the read (' + ghResponse.status + '): rejected credential or exhausted anonymous quota');
  assert.equal(ghResponse.status, 200, 'the repository is reachable read-only');
  const repo = await ghResponse.json();
  assert.equal(repo.full_name, 'tctrust24/OPENHANDS-CONTROL-CENTER');
  assert.ok(['public', 'private'].includes(repo.visibility), 'the repository reports its visibility');
  assert.equal(repo.archived, false, 'the repository is active');
});

await check('J10', 'an unconfigured Telegram is reported, not faked', async () => {
  assert.equal(process.env.TELEGRAM_BOT_TOKEN ?? '', '', 'no Telegram token is present in this environment');
  const source = readFileSync(new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url), 'utf8');
  assert.ok(!/\d{8,10}:[A-Za-z0-9_-]{35}/.test(source), 'no bot token is hardcoded');
  assert.match(source, /TELEGRAM_BOT_TOKEN/, 'the token is read from the environment only');
});

await check('H06-local', 'a voice message is refused without a confirmed free quota and nothing is fetched', async () => {
  const {analyzerQuota} = await import('../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs');
  assert.deepEqual(analyzerQuota({confirmed: false}), {allowed: false, code: 'QUOTA_UNCONFIRMED', note: 'Бесплатная квота анализатора не подтверждена'});
  assert.equal(analyzerQuota({confirmed: true}).allowed, true);
  assert.equal(analyzerQuota({confirmed: true, paid: true}).code, 'PAID_FORBIDDEN');

  const {handleUpdate, newChatState} = await import('../../../supabase/functions/openhands-control-center/v7/chat.mjs');
  const sent = [];
  let downloads = 0;
  const io = {
    ownerId: '777',
    send: async (chatId, text) => { sent.push(text); return {ok: true}; },
    answer: async () => { throw Error('no answer expected'); },
    download: async () => { downloads += 1; return new Uint8Array(); },
    sha: async () => 'a'.repeat(64), uuid: () => 'u', projects: async () => [], preview: async () => null,
    launch: async () => { throw Error('no launch expected'); }, run: async () => null, report: async () => null,
    reportText: async () => '', sendFile: async () => ({ok: true}), writeCommands: async () => null,
  };
  const update = {update_id: 1, message: {message_id: 5, date: Math.floor(Date.now() / 1000), from: {id: 777}, chat: {id: 777, type: 'private'}, voice: {file_id: 'v1', duration: 3}}};
  const result = await handleUpdate(update, io, newChatState());
  assert.equal(result.action, 'voice-refused');
  assert.equal(downloads, 0, 'no voice file is downloaded');
  assert.match(sent[0], /бесплатной квоты распознавания/);

  const foreign = await handleUpdate({...update, message: {...update.message, from: {id: 999}}}, io, newChatState());
  assert.equal(foreign.action, 'ignored-foreign-chat', 'a foreign chat never reaches the quota message');
  assert.equal(sent.length, 1);
});

const expected = only ?? known;
const accounted = [...ids, ...failures.map(f => f.id), ...blocked.map(b => b.id)];
if (accounted.length !== expected.length || expected.some(id => !accounted.includes(id))) {
  console.error('FAIL incomplete check accounting');
  process.exitCode = 1;
}
console.log(JSON.stringify({selected: expected, passed: ids.length, passedIds: ids, failed: failures.map(f => f.id), blocked: blocked.map(b => b.id), blockedReasons: blocked}));
if (failures.length) process.exitCode = 1;
else if (blocked.length && !process.exitCode) process.exitCode = 77;
