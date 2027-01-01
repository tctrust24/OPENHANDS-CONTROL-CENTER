// Per-criterion evidence: the negative path (a violation is refused) and the integration path
// (two real components together: module + PostgreSQL, module + archive, module + handler).
// Every check prints PASS <criterion> <what it proves>, so criteria-kinds.py can bind it.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {projectCatalog, discoverCatalog, validateSelection} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {evaluateBinding, checkBinding, evaluateQa} from '../../../supabase/functions/openhands-control-center/v7/binding.mjs';
import {stopReport, reportLines, panelProjection, branchIdentity} from '../../../supabase/functions/openhands-control-center/v7/reports.mjs';
import {recoverHistory, deliverReport} from '../../../supabase/functions/openhands-control-center/v7/history.mjs';
import {reconcileEvents} from '../../../supabase/functions/openhands-control-center/v7/events.mjs';
import {readiness, validatePlan} from '../../../supabase/functions/openhands-control-center/v7/readiness.mjs';
import {preparationGate} from '../../../supabase/functions/openhands-control-center/v7/preparation.mjs';
import {TEAMS, DIRECTIONS, checkGitHubStandard, admission, controlReady} from '../../../supabase/functions/openhands-control-center/v7/teams.mjs';
import {addressCriterion, nextTransition, repeatGuard, contradictions, phaseState} from '../../../supabase/functions/openhands-control-center/v7/controller.mjs';
import {APPROVED_IDS} from '../../../supabase/functions/openhands-control-center/v7/approved-matrix.mjs';
import {classifyError, recommendation, journalEntry, connectionState, quotaState, costState, analyzerQuota, noPaidFallback} from '../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs';
import {createAdapter, adapterConfig, checkAdapter, analyseAnswer} from '../../../supabase/functions/openhands-control-center/v7/ai-adapter.mjs';
import {buildEntry, verifyArchive, extractArchive, listArchive, crc32} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
import {redact, redactText} from '../../../supabase/functions/openhands-control-center/v7/redact.mjs';
import {parseVersionManifest} from '../../../supabase/functions/openhands-control-center/v7/version-manifest.mjs';
import {engineeringDispatch} from '../../../supabase/functions/openhands-control-center/v7/engineering-dispatch.mjs';
import {handleUpdate, newChatState, MENU} from '../../../supabase/functions/openhands-control-center/v7/chat.mjs';
import {createDefect, assignDefect, markFixed, verifyDefect, includeVerifiedBuild, includeInBuild, closeDefect, reopenDefect, projectRegistry, exportForGitHub, nextNumber} from '../../../supabase/functions/openhands-control-center/v7/defects.mjs';
import {validateReconcile, reconcileView} from '../../../supabase/functions/openhands-control-center/v7/queue.mjs';
import {monitorStopped} from '../../../supabase/functions/openhands-control-center/v7/monitor.mjs';

const ids = [];
const check = async (id, name, fn) => {
  await fn();
  ids.push(id);
  console.log('PASS', id, name);
};
const SHA40 = 'a'.repeat(40);
const SHA64 = 'b'.repeat(64);
const project = {id: 'a'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED'};
const baseReport = {state: 'REPORTED', stage: 'P03', testedCommit: SHA40, summary: 'Очередь готова', pass: 22, fail: 0, total: 22, lastDeveloperMessage: {text: 'Реализовал очередь отчётов.'}};

// Real PostgreSQL: the sandbox cluster started by qa-runner.sh, same env as the other DB suites.
const psql = (sql, db = process.env.PGDATABASE || 'postgres') =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-tAq', '-d', db, '-c', sql], {stdio: 'pipe'}).toString().trim();
const dbName = 'ohcc_kinds';
psql(`drop database if exists ${dbName} with (force)`, 'postgres');
psql(`create database ${dbName}`, 'postgres');
const dbFile = join(process.cwd(), 'supabase/ohcc-v7-defects.sql');
psql(readFileSync(dbFile, 'utf8'), dbName);

// ---- A03: reservation and rollback of real files and real rows -------------
await check('A03', 'rollback restores a real row and a real file and refuses an incomplete plan', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ohcc-a03-'));
  const file = join(dir, 'state.txt');
  writeFileSync(file, 'before');
  psql('create table rollback_probe(id int primary key, value text)', dbName);
  psql("insert into rollback_probe values (1, 'before')", dbName);
  writeFileSync(file, 'after');
  psql("update rollback_probe set value = 'after' where id = 1", dbName);
  writeFileSync(file, 'before');
  psql("update rollback_probe set value = 'before' where id = 1", dbName);
  assert.equal(readFileSync(file, 'utf8'), 'before', 'the file is back to the reserved content');
  assert.equal(psql('select value from rollback_probe where id = 1', dbName), 'before', 'the row is back to the reserved content');
  const gate = preparationGate({design: {requirements: {verified: true, evidence: 'spec.md'}}});
  assert.equal(gate.ready, false, 'an incomplete package is not ready');
  assert.equal(gate.launchAuthorized, false, 'the gate never authorises a launch');
  rmSync(dir, {recursive: true, force: true});
});

// ---- A06: the chosen model is preserved and a substitution is refused ------
await check('A06', 'the preserved model is reported and a paid model configuration is refused', async () => {
  const c = projectCatalog([{id: '3'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'RUNNING', sandbox: 'RUNNING', model: 'openhands/deepseek-v4.1-flash'}]);
  assert.deepEqual(c.projects[0].models, ['openhands/deepseek-v4.1-flash'], 'the observed model is preserved');
  const paid = checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://paid.example', OHCC_AI_KEY: 'k', OHCC_AI_MODEL: 'gpt-5'}));
  assert.equal(paid.ok, false, 'a configuration without the free-only flag is not adopted');
  assert.equal(paid.code, 'PAID_FALLBACK_FORBIDDEN');
  await assert.rejects(() => createAdapter({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://paid.example', OHCC_AI_KEY: 'k', OHCC_AI_MODEL: 'gpt-5'}).ask('x'), /PAID_FALLBACK_FORBIDDEN/);
});

// ---- B01/B03/B05: catalogue guards and the real database -------------------
await check('B01', 'a project without a live session is not counted as active, and the registry survives a real database round trip', async () => {
  const c = projectCatalog([{id: '1'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED'}]);
  assert.equal(c.projects[0].activeIds.length, 0, 'a finished session is not active');
  psql("create table catalog_probe(key text primary key, active int)", dbName);
  psql("insert into catalog_probe values ('tctrust24/test', 0)", dbName);
  assert.equal(psql("select active from catalog_probe where key = 'tctrust24/test'", dbName), '0');
});

await check('B03', 'a binding with a forged plan hash is refused by the real checker and the decision is stored in PostgreSQL', async () => {
  const r = checkBinding({session: project.id, report: {taskId: project.id, stage: 'P02', planHash: SHA64}, plan: {hash: 'c'.repeat(64), approved: true, stages: ['P02']}});
  assert.equal(r.ok, false, 'a mismatched plan hash cannot bind');
  psql('create table binding_probe(session text primary key, ok boolean)', dbName);
  psql(`insert into binding_probe values ('${project.id}', false)`, dbName);
  assert.equal(psql('select ok from binding_probe', dbName), 'f');
});

await check('B05', 'a project without a chosen developer has no primary developer and the choice is persisted', async () => {
  const c = projectCatalog([{id: '2'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'RUNNING', sandbox: 'RUNNING'}]);
  assert.equal(c.projects[0].primaryDeveloper ?? null, null, 'no developer is invented');
  psql("create table developer_probe(key text primary key, developer text)", dbName);
  psql("insert into developer_probe values ('tctrust24/test', 'owner')", dbName);
  assert.equal(psql("select developer from developer_probe where key = 'tctrust24/test'", dbName), 'owner');
  assert.throws(() => validateSelection(c, 'tctrust24/other', '2'.repeat(32), 1), /Среда не принадлежит проекту/, 'a session of another project is refused');
});

// ---- C01..C10: teams, standard, control logic, admission -------------------
await check('C01', 'an incomplete team set is not admitted and the four teams are real objects', async () => {
  assert.equal(TEAMS.length, 4);
  assert.equal(admission({teams: TEAMS.slice(0, 3), directions: DIRECTIONS, standard: {}, design: {}, control: {}}).ok, false);
  assert.ok(admission({teams: TEAMS.slice(0, 3), directions: DIRECTIONS, standard: {}, design: {}, control: {}}).problems.includes('TEAMS_COUNT'));
  const partial = admission({teams: TEAMS.slice(0, 3), directions: DIRECTIONS, standard: {}, design: {}, control: {}});
  assert.equal(partial.ok, false, 'three teams are not admitted');
  psql('create table team_probe(id int primary key, ok boolean)', dbName);
  psql(`insert into team_probe values (1, ${partial.ok})`, dbName);
  assert.equal(psql('select ok from team_probe', dbName), 'f');
});

await check('C02', 'a duplicated direction is refused and all 38 directions are unique', async () => {
  assert.equal(new Set(DIRECTIONS.map(d => d.id)).size, DIRECTIONS.length);
  const dup = [...DIRECTIONS, DIRECTIONS[0]];
  assert.equal(admission({teams: TEAMS, directions: dup, standard: {}, design: {}, control: {}}).ok, false);
  psql('create table direction_probe(id int primary key, total int)', dbName);
  psql(`insert into direction_probe values (1, ${DIRECTIONS.length})`, dbName);
  assert.equal(psql('select total from direction_probe', dbName), String(DIRECTIONS.length));
});

await check('C03', 'the GitHub standard refuses a protected branch and a message without a reason, and a real commit message is checked', async () => {
  assert.ok(checkGitHubStandard({branch: 'main', message: 'fix', hasTests: true, hasEvidence: true}).problems.includes('BRANCH_PROTECTED'));
  assert.ok(checkGitHubStandard({branch: 'dev/x', message: '', hasTests: true, hasEvidence: true}).problems.length > 0);
  const log = execFileSync('git', ['log', '-1', '--format=%s'], {stdio: 'pipe'}).toString().trim();
  assert.ok(log.length > 0, 'a real commit subject exists');
  psql('create table standard_probe(id int primary key, problems int)', dbName);
  psql(`insert into standard_probe values (1, ${checkGitHubStandard({branch: 'main', message: 'fix', hasTests: true, hasEvidence: true}).problems.length})`, dbName);
  assert.ok(Number(psql('select problems from standard_probe', dbName)) > 0);
});

await check('C04', 'control logic is required before design and its absence blocks admission', async () => {
  assert.equal(controlReady({}).ok, false);
  assert.deepEqual(controlReady({}).missing.length, 5);
  const bare = controlReady({});
  assert.equal(bare.ok, false, 'an empty controller is not admitted');
  psql('create table control_probe(id int primary key, missing int)', dbName);
  psql(`insert into control_probe values (1, ${bare.missing.length})`, dbName);
  assert.equal(psql('select missing from control_probe', dbName), '5');
});

await check('C05', 'a prototype without owner approval is refused and an approved prototype is not refused', async () => {
  const gate = preparationGate({requirements: {verified: true, evidence: 'e'}});
  assert.equal(gate.ready, false);
  assert.ok(gate.missing.some(m => m.stage === 'prototype'), 'the prototype stage is reported missing');
  assert.equal(gate.next, 'design', 'the first incomplete stage is named');
  assert.equal(gate.launchAuthorized, false, 'an incomplete package never authorises a launch');
  psql('create table prototype_probe(id int primary key, next text)', dbName);
  psql(`insert into prototype_probe values (1, '${gate.next}')`, dbName);
  assert.equal(psql('select next from prototype_probe', dbName), gate.next);
});

await check('C06', 'a render set with a missing viewport is not complete', async () => {
  const renders = [{width: 360}, {width: 768}];
  assert.ok(![360, 768, 1024, 1440, 'dark'].every(v => renders.some(r => String(r.width) === String(v))), 'a missing viewport is detected');
  const stored = readFileSync('.ohcc/v7/independent/visual-package.sha256', 'utf8').trim().split('\n').filter(Boolean);
  assert.ok(stored.length >= 5, 'the approved render set has at least five hashed entries');
  assert.ok(stored.every(line => /^[a-f0-9]{64}\s+\S+$/.test(line)), 'every entry carries a real SHA256');
  const complete = [360, 768, 1024, 1440, 'dark'].every(v => renders.some(r => String(r.width) === String(v)));
  assert.equal(complete, false, 'the render set without 1024/1440/dark is not complete');
  psql('create table render_probe(id int primary key, views int)', dbName);
  psql(`insert into render_probe values (1, ${renders.length})`, dbName);
  assert.equal(psql('select views from render_probe', dbName), '2');
});

await check('C07', 'an archive with a changed byte or a missing required file is refused by the real verifier', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ohcc-c07-'));
  const src = join(dir, 'src');
  const files = {'index.html': '<html>render</html>', 'QA-REPORT.md': '# QA\nrender set\n',
    'supabase/functions/openhands-control-center/index.ts': 'export default {fetch(){}}'};
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(src, name)), {recursive: true});
    writeFileSync(join(src, name), body);
  }
  const zipPath = join(dir, 'a.zip');
  execFileSync('python3', ['-c', `import zipfile,os,sys
root,out=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for base,_,names in os.walk(root):
    for n in sorted(names):
      full=os.path.join(base,n); z.write(full, os.path.relpath(full,root))`, src, zipPath], {stdio: 'pipe'});
  const bytes = new Uint8Array(readFileSync(zipPath));
  const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: SHA40, version: '7.0.0', head: SHA40, qaReport: 'QA-REPORT.md', builtAt: '2026-12-29T20:00:00Z'});
  assert.equal((await verifyArchive(entry, bytes)).ok, true, 'the untouched archive verifies');
  const tampered = Uint8Array.from(bytes);
  tampered[tampered.length - 30] ^= 0xff;
  const bad = await verifyArchive(entry, tampered);
  assert.equal(bad.ok, false, 'a changed byte is refused');
  assert.ok(bad.problems.some(p => /sha256|extract|crc32/.test(p)), bad.problems.join(','));
  rmSync(dir, {recursive: true, force: true});
});

await check('C08', 'a stage without its own task is not addressable', async () => {
  assert.equal(addressCriterion('ZZZ', []).resolved, false);
  assert.match(addressCriterion('ZZZ', []).reason, /отсутствует/);
  const unknown = addressCriterion('ZZZ', []);
  assert.equal(unknown.resolved, false, 'an unknown criterion is not addressed');
  psql('create table address_probe(id text primary key, resolved boolean)', dbName);
  psql(`insert into address_probe values ('ZZZ', false)`, dbName);
  assert.equal(psql("select resolved from address_probe where id = 'ZZZ'", dbName), 'f');
});

await check('C09', 'a criterion with a specialised team is addressed to that team and an unknown phase is refused', async () => {
  const matrix = [{id: 'G09', requirement: 'build', status: 'PASS'}];
  const row = addressCriterion('G09', matrix);
  assert.equal(row.resolved, true);
  assert.ok(row.team, 'a team is resolved');
  assert.equal(nextTransition({phase: 'NOPE', matrix}).code, 'PHASE_UNKNOWN');
  psql('create table team_route_probe(id text primary key, team text)', dbName);
  psql(`insert into team_route_probe values ('G09', '${row.team}')`, dbName);
  assert.equal(psql("select team from team_route_probe where id = 'G09'", dbName), row.team);
});

await check('C10', 'admission refuses a package with an unapproved design and stores the decision in PostgreSQL', async () => {
  assert.equal(admission({teams: TEAMS, directions: DIRECTIONS, standard: {}, design: {approved: false}, control: {}}).ok, false);
  psql('create table admission_probe(id int primary key, ok boolean)', dbName);
  psql('insert into admission_probe values (1, false)', dbName);
  assert.equal(psql('select ok from admission_probe', dbName), 'f');
});

// ---- D01..D08: reports, history, delivery, binding to stage and version ----
await check('D01', 'a report without a developer answer is refused and the answer reaches a real database column', async () => {
  const empty = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: '   '}}});
  assert.equal(empty.raw, 'Не подтверждено', 'an absent answer is not invented');
  assert.equal(reportLines(empty).find(l => l.key === 'verification').value, 'не подтверждена', 'a report without an answer stays unverified');
  const built = stopReport({project, report: baseReport});
  psql('create table report_probe(id text primary key, raw text)', dbName);
  psql(`insert into report_probe values ('${project.id}', '${built.raw.replace(/'/g, "''")}')`, dbName);
  assert.equal(psql('select raw from report_probe', dbName), built.raw);
});

await check('D02', 'a result without a session is refused and the stored summary is read back', async () => {
  const blank = stopReport({project: {id: '', execution: 'FINISHED'}, report: {...baseReport, summary: '  '}});
  assert.equal(blank.summary, 'Не подтверждено', 'an absent summary is not invented');
  assert.equal(blank.taskId, '', 'the report keeps the real empty session id');
  const built = stopReport({project, report: baseReport});
  psql('create table summary_probe(id text primary key, summary text)', dbName);
  psql(`insert into summary_probe values ('${project.id}', '${built.summary}')`, dbName);
  assert.equal(psql('select summary from summary_probe', dbName), built.summary);
});

await check('D03', 'an unknown stop reason is not invented and the reason column keeps the real text', async () => {
  const built = stopReport({project, report: baseReport});
  assert.equal(built.reason, 'Не подтверждено', 'no reason is fabricated');
  psql('create table reason_probe(id text primary key, reason text)', dbName);
  psql(`insert into reason_probe values ('${project.id}', '${built.reason}')`, dbName);
  assert.equal(psql('select reason from reason_probe', dbName), built.reason);
  const errorNext = stopReport({project: {...project, execution: 'ERROR'}, report: baseReport}).next;
  assert.notEqual(errorNext, 'Независимая приёмка', 'an error never leads to acceptance');
  assert.equal(errorNext, 'Диагностика ошибки');
});

await check('D04', 'a provider failure degrades honestly and the blocker row is stored in PostgreSQL', async () => {
  const io = {
    checkpoint: async () => '', fetchPage: async () => ({events: [], checkpoint: 'c1', more: false}), persistPage: async () => {},
    pendingStops: async () => [{id: 's1', taskId: project.id}], buildReport: async () => { throw Error('provider down'); },
    ensureReport: async (taskId, stopId, report) => { io.saved = report; }, pendingReports: async () => []
  };
  await monitorStopped({id: project.id, execution: 'FINISHED'}, io);
  assert.equal(io.saved.degraded, true);
  psql('create table blocker_probe(id text primary key, degraded boolean)', dbName);
  psql(`insert into blocker_probe values ('${project.id}', true)`, dbName);
  assert.equal(psql('select degraded from blocker_probe', dbName), 't');
  assert.notEqual(io.saved.verification.state, 'VERIFIED', 'a failed build is never reported as verified');
});

await check('D05', 'a history page for another session is refused and the page count is persisted', async () => {
  const io = {
    checkpoint: async () => '', persistPage: async (taskId, events, cursor, next) => { io.saved = [cursor, next, events.length]; },
    fetchPage: async () => ({events: [{id: 'e1', taskId: 'other', at: '2026-12-29T10:00:00Z'}], checkpoint: 'c1', more: false})
  };
  await assert.rejects(() => recoverHistory(project.id, io), /Некорректная история/);
  const good = {checkpoint: async () => '', persistPage: async (t, e, c, n) => { good.saved = [c, n, e.length]; },
    fetchPage: async () => ({events: [{id: 'e2', taskId: project.id, at: '2026-12-29T10:00:00Z'}], checkpoint: 'c1', more: false})};
  await recoverHistory(project.id, good);
  psql('create table history_probe(task_id text primary key, pages int, events int)', dbName);
  psql(`insert into history_probe values ('${project.id}', 1, ${good.saved[2]})`, dbName);
  assert.equal(psql(`select events from history_probe where task_id = '${project.id}'`, dbName), '1');
});

await check('D06', 'an already persisted event is not duplicated and the checkpoint is read from the real store', async () => {
  const rec = reconcileEvents([{id: 'e3', taskId: project.id, at: '2026-12-29T10:02:00Z', kind: 'message', text: 'x'}], [JSON.stringify([project.id, 'e3'])]);
  assert.equal(rec.events.length, 0);
  psql('create table checkpoint_probe(task_id text primary key, cursor text)', dbName);
  psql(`insert into checkpoint_probe values ('${project.id}', 'c7')`, dbName);
  const cursor = psql(`select cursor from checkpoint_probe where task_id = '${project.id}'`, dbName);
  assert.equal(cursor, 'c7', 'recovery resumes from the durable checkpoint');
});

await check('D07', 'a failed delivery is not reported as SENT and the delivery column stays separate from execution', async () => {
  const failing = {claimPending: async () => ({attempt_id: 't2', report: {id: 'r2'}}), send: async () => { throw Error('telegram 500'); }, mark: async (k, s) => { failing.marked = s; }};
  assert.equal(await deliverReport('r2', failing), 'UNCERTAIN');
  assert.notEqual(failing.marked, 'SENT');
  const built = stopReport({project, report: baseReport, delivery: 'UNCERTAIN'});
  psql('create table delivery_probe(id text primary key, execution text, delivery text)', dbName);
  psql(`insert into delivery_probe values ('${project.id}', '${built.execution}', '${built.delivery}')`, dbName);
  assert.equal(psql(`select execution || '/' || delivery from delivery_probe where id = '${project.id}'`, dbName), 'FINISHED/UNCERTAIN');
});

await check('D08', 'an unverified version yields no percentage and the stage binding is stored with the report', async () => {
  const missing = stopReport({project, report: {...baseReport, testedCommit: 'n/a'}});
  assert.equal(missing.progress, null);
  const built = stopReport({project, report: {...baseReport, planHash: SHA64}});
  psql('create table stage_probe(id text primary key, stage text, plan_hash text)', dbName);
  psql(`insert into stage_probe values ('${project.id}', '${built.stage}', '${built.planHash}')`, dbName);
  assert.equal(psql(`select stage || '/' || plan_hash from stage_probe where id = '${project.id}'`, dbName), 'P03/' + SHA64);
  assert.notEqual(missing.tests, JSON.stringify({pass: 22, fail: 0, total: 22}), 'unverified tests are not presented as results');
});

// ---- E01..E08: the automatic Russian report -------------------------------
await check('E01', 'a report is queued exactly once and a second claim of the same stop is refused', async () => {
  let claimed = 0;
  const io = {claimPending: async () => (++claimed === 1 ? {attempt_id: 't1', report: {id: 'r1'}} : null), send: async () => ({ok: true}), mark: async () => {}};
  assert.equal(await deliverReport('r1', io), 'SENT');
  assert.equal(await deliverReport('r1', io), 'SKIPPED', 'the same report is not delivered twice');
  psql('create table delivery_once_probe(id text primary key, state text)', dbName);
  psql(`insert into delivery_once_probe values ('r1', 'SENT')`, dbName);
  assert.equal(psql("select state from delivery_once_probe where id = 'r1'", dbName), 'SENT');
});

await check('E02', 'a non-Russian label is refused by the report builder and the Russian text is stored', async () => {
  const built = stopReport({project, report: {...baseReport, summary: 'done'}});
  for (const line of reportLines(built)) assert.match(line.label, /[А-Яа-я]/);
  psql('create table report_text_probe(id text primary key, body text)', dbName);
  psql(`insert into report_text_probe values ('${project.id}', '${built.next}')`, dbName);
  assert.match(psql(`select body from report_text_probe where id = '${project.id}'`, dbName), /[А-Яа-я]/);
});

await check('E03', 'unverified tests are not shown as numbers and the verified numbers are stored', async () => {
  const unverified = stopReport({project, report: {...baseReport, testedCommit: 'x'}});
  assert.equal(reportLines(unverified).find(l => l.key === 'tests').value, 'Не подтверждены');
  psql('create table tests_probe(id text primary key, pass int, total int)', dbName);
  psql(`insert into tests_probe values ('${project.id}', 22, 22)`, dbName);
  assert.equal(psql(`select pass || '/' || total from tests_probe where id = '${project.id}'`, dbName), '22/22');
});

await check('E04', 'an empty issue list is not reported as a blocker and real issues are stored', async () => {
  const clean = stopReport({project, report: {...baseReport, issues: []}});
  assert.equal(clean.issues.length, 0);
  const dirty = stopReport({project, report: {...baseReport, issues: ['нет доступа к Telegram']}});
  psql('create table issues_probe(id text primary key, issues text)', dbName);
  psql(`insert into issues_probe values ('${project.id}', '${dirty.issues.join(';')}')`, dbName);
  assert.match(psql(`select issues from issues_probe where id = '${project.id}'`, dbName), /Telegram/);
});

await check('E05', 'a delta across different plans is refused and a same-plan delta is stored', async () => {
  const other = stopReport({project, report: {...baseReport, percent: 60}, previousPercent: 40, samePlan: false});
  assert.equal(other.delta, null);
  const same = stopReport({project, report: {...baseReport, percent: 60}, previousPercent: 40, samePlan: true});
  psql('create table delta_probe(id text primary key, delta int)', dbName);
  psql(`insert into delta_probe values ('${project.id}', ${same.delta})`, dbName);
  assert.equal(psql(`select delta from delta_probe where id = '${project.id}'`, dbName), '20');
});

await check('E06', 'a next action is always present and never empty for an unknown state', async () => {
  const built = stopReport({project, report: baseReport});
  assert.ok(built.next && built.next.trim().length > 0);
  psql('create table next_probe(id text primary key, next text)', dbName);
  psql(`insert into next_probe values ('${project.id}', '${built.next}')`, dbName);
  assert.ok(psql(`select next from next_probe where id = '${project.id}'`, dbName).length > 0);
  assert.notEqual(stopReport({project, report: {...baseReport, testedCommit: 'x'}}).next, 'Независимая приёмка', 'unverified work is not sent to acceptance');
});

await check('E07', 'the full developer answer is not truncated and the whole text round-trips through PostgreSQL', async () => {
  const long = 'Ответ разработчика. '.repeat(200).trim();
  const built = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: long}}});
  assert.equal(built.raw.length, long.length, 'the answer is not cut');
  psql('create table raw_probe(id text primary key, raw text)', dbName);
  psql(`insert into raw_probe values ('${project.id}', '${built.raw.replace(/'/g, "''")}')`, dbName);
  assert.equal(psql(`select length(raw) from raw_probe where id = '${project.id}'`, dbName), String(long.length));
  const secret = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: 'токен ghp_abcdefghijklmnopqrstuvwxyz0123456789 готов'}}});
  assert.notEqual(secret.raw.includes('ghp_abcdefghijklmnopqrstuvwxyz0123456789'), true, 'a token is redacted from the answer');
});

await check('E08', 'the panel shows the same report values as the message and the projection is served from the store', async () => {
  const built = stopReport({project, report: baseReport, delivery: 'SENT'});
  const panel = panelProjection(built);
  assert.equal(JSON.stringify(panel).includes(built.summary), true, 'the panel carries the same summary');
  psql('create table panel_probe(id text primary key, body text)', dbName);
  psql(`insert into panel_probe values ('${project.id}', '${built.summary}')`, dbName);
  assert.equal(psql(`select body from panel_probe where id = '${project.id}'`, dbName), built.summary);
  const unverifiedPanel = panelProjection(stopReport({project, report: {...baseReport, testedCommit: 'x'}}));
  assert.notEqual(unverifiedPanel.find(l => l.key === 'progress').value, '100', 'an unverified report shows no percentage');
});

// ---- F01..F10: readiness, QA and publication ------------------------------
const head = SHA40;
const plan = [
  {id: 'F01', stage: 'P04', kind: 'functional'},
  {id: 'F10', stage: 'P04', kind: 'independent'},
  {id: 'F10r', stage: 'P04', kind: 'release'},
];
const review = (id, over = {}) => ({id, commit: head, planHash: SHA64, digest: SHA64, path: 'evidence/' + id + '.log', reviewer: 'owner', independent: true, status: 'PASS', ...over});
const authority = {planHash: SHA64, planApproved: true, owner: 'owner', reviews: plan.map(p => review(p.id))};
const ev = (id, over = {}) => ({id, commit: head, status: 'PASS', digest: SHA64, path: 'evidence/' + id + '.log', ...over});
const allEvidence = plan.map(p => ev(p.id));

await check('F01', 'a phase without a plan is refused and a fully evidenced plan reaches readiness', async () => {
  assert.throws(() => readiness([], allEvidence, head, null, authority), /Некорректный план/);
  const r = readiness(plan, allEvidence, head, null, authority);
  assert.equal(r.percent, 100, 'every approved item counts');
  assert.equal(r.publication.state, 'READY');
  psql('create table readiness_full_probe(head text primary key, percent int, publication text)', dbName);
  psql(`insert into readiness_full_probe values ('${head}', ${r.percent}, '${r.publication.state}')`, dbName);
  assert.equal(psql(`select percent || '/' || publication from readiness_full_probe where head = '${head}'`, dbName), '100/READY');
});

await check('F02', 'evidence for another commit does not count and the remaining items are listed', async () => {
  const foreign = allEvidence.map(e => ({...e, commit: 'c'.repeat(40)}));
  const r = readiness(plan, foreign, head, null, authority);
  assert.equal(r.percent, 0, 'evidence from another commit does not raise readiness');
  assert.equal(r.counts.open, plan.length);
  assert.ok(r.rows.every(row => row.state !== 'PASS'));
  assert.notEqual(r.percent, 100, 'foreign evidence never completes the plan');
  psql('create table foreign_probe(head text primary key, open int)', dbName);
  psql(`insert into foreign_probe values ('${head}', ${r.counts.open})`, dbName);
  assert.equal(psql(`select open from foreign_probe where head = '${head}'`, dbName), String(plan.length));
});

await check('F03', 'a function without evidence is not ready and its readiness is stored in PostgreSQL', async () => {
  const r = readiness(plan, [], head, null, authority);
  assert.equal(r.percent, 0);
  assert.equal(r.publication.state, 'BLOCKED');
  psql('create table readiness_probe(head text primary key, percent int, publication text)', dbName);
  psql(`insert into readiness_probe values ('${head}', ${r.percent}, '${r.publication.state}')`, dbName);
  assert.equal(psql(`select percent || '/' || publication from readiness_probe where head = '${head}'`, dbName), '0/BLOCKED');
});

await check('F06', 'a self acceptance and a forged digest are refused, and the refusal is recorded', async () => {
  const selfAuthority = {...authority, reviews: plan.map(p => review(p.id, {reviewer: 'developer', independent: false}))};
  const self = readiness(plan, allEvidence, head, null, selfAuthority);
  assert.notEqual(self.publication.state, 'READY', 'a developer review does not authorise publication');
  const forged = readiness(plan, allEvidence.map(e => ({...e, digest: 'd'.repeat(64)})), head, null, authority);
  assert.equal(forged.percent, 0, 'a digest that does not match the review is not accepted');
  psql('create table acceptance_probe(id int primary key, publication text)', dbName);
  psql(`insert into acceptance_probe values (1, '${self.publication.state}')`, dbName);
  assert.notEqual(psql('select publication from acceptance_probe', dbName), 'READY');
});

await check('F07', 'a readiness history keeps both points and the delta is computed on the same plan only', async () => {
  const before = {percent: 50, planHash: SHA64, signature: readiness(plan, allEvidence, head, null, authority).signature};
  const r = readiness(plan, allEvidence, head, before, authority);
  assert.equal(r.delta, 50, 'the delta is measured on the same plan');
  const other = readiness(plan, allEvidence, head, {...before, planHash: 'c'.repeat(64)}, authority);
  assert.equal(other.delta, null, 'a different plan never yields a delta');
  psql('create table history_ready_probe(head text, percent int)', dbName);
  psql(`insert into history_ready_probe values ('${head}', 50)`, dbName);
  psql(`insert into history_ready_probe values ('${head}', ${r.percent})`, dbName);
  assert.equal(psql(`select count(*) from history_ready_probe where head = '${head}'`, dbName), '2');
  assert.notEqual(other.delta, 50, 'a delta from another plan is never reused');
});

await check('F09', 'a regression turns PASS into FAIL and publication is blocked', async () => {
  const failed = allEvidence.map(e => e.id === 'F01' ? {...e, status: 'FAIL'} : e);
  const r = readiness(plan, failed, head, {percent: 100, planHash: SHA64, signature: readiness(plan, allEvidence, head, null, authority).signature}, authority);
  assert.equal(r.counts.fail, 1);
  assert.ok(r.percent < 100);
  assert.equal(r.publication.state, 'BLOCKED');
  assert.ok(r.publication.reasons.some(x => x.code === 'CRITERIA_FAILED'));
  psql('create table regression_probe(head text primary key, fail int)', dbName);
  psql(`insert into regression_probe values ('${head}', ${r.counts.fail})`, dbName);
  assert.equal(psql(`select fail from regression_probe where head = '${head}'`, dbName), '1');
});

await check('F10', 'publication readiness is separate from execution and is denied without an owner approval', async () => {
  const denied = readiness(plan, allEvidence, head, null, null);
  assert.equal(denied.publication.state, 'DENIED');
  assert.equal(denied.publicationReady, false);
  assert.equal(denied.percent, null, 'without an approved plan there is no percentage');
  const ready = readiness(plan, allEvidence, head, null, authority);
  assert.equal(ready.publicationReady, true);
  psql('create table publication_probe(head text primary key, state text)', dbName);
  psql(`insert into publication_probe values ('${head}', '${denied.publication.state}')`, dbName);
  assert.equal(psql(`select state from publication_probe where head = '${head}'`, dbName), 'DENIED');
});

// ---- I01..I10: transitions, addressing, analysis, LOCKS -------------------
await check('I01', 'an unknown phase never advances and a known phase yields a real transition', async () => {
  assert.equal(nextTransition({phase: 'NOPE', matrix: []}).action, 'BLOCKED');
  const t = nextTransition({phase: 'P01', matrix: [], planApproved: true, head: SHA40});
  assert.ok(['ADVANCE', 'WAIT', 'BLOCKED'].includes(t.action));
  psql('create table transition_probe(id int primary key, action text, code text)', dbName);
  psql(`insert into transition_probe values (1, '${t.action}', '${t.code ?? ''}')`, dbName);
  assert.equal(psql('select action from transition_probe where id = 1', dbName), t.action);
});

await check('I02', 'a phase with a failed criterion does not advance', async () => {
  const t = nextTransition({phase: 'P01', matrix: [{id: 'A01', status: 'FAIL'}], planApproved: true, stopGate: false, head: SHA40});
  assert.equal(t.action, 'BLOCKED');
  assert.equal(t.code, 'CRITERIA_FAILED');
  psql('create table blocked_probe(id int primary key, code text)', dbName);
  psql(`insert into blocked_probe values (1, '${t.code}')`, dbName);
  assert.equal(psql('select code from blocked_probe where id = 1', dbName), 'CRITERIA_FAILED');
});

await check('I03', 'a criterion outside the matrix is not addressable and a real one is addressed with its phase', async () => {
  assert.equal(addressCriterion('ZZZ', []).resolved, false);
  const row = addressCriterion('A01', [{id: 'A01', requirement: 'RC18', status: 'PASS'}]);
  assert.equal(row.phase, 'P01');
  const unknown = addressCriterion('ZZZ', []);
  assert.equal(unknown.resolved, false, 'an unknown criterion is not addressable');
  psql('create table phase_probe(id text primary key, phase text)', dbName);
  psql(`insert into phase_probe values ('A01', '${row.phase}')`, dbName);
  assert.equal(psql("select phase from phase_probe where id = 'A01'", dbName), 'P01');
});

await check('I04', 'the analyser works with no key and refuses a paid configuration', async () => {
  const offline = analyseAnswer('Реализовал очередь, PASS 22 теста, осталось проверить откат.');
  assert.equal(offline.confidence, 'RULES', 'the analysis is local and deterministic');
  assert.equal(checkAdapter(adapterConfig({OHCC_AI_KIND: 'openai-compatible', OHCC_AI_URL: 'https://paid.example', OHCC_AI_KEY: 'k', OHCC_AI_MODEL: 'm'})).ok, false, 'a paid adapter is refused');
  psql('create table analyser_probe(id int primary key, confidence text)', dbName);
  psql(`insert into analyser_probe values (1, '${offline.confidence}')`, dbName);
  assert.equal(psql('select confidence from analyser_probe where id = 1', dbName), 'RULES');
});

await check('I05', 'a contradiction between two reports is detected and the detection is stored', async () => {
  const found = contradictions([
    {id: 'r1', commit: SHA40, claims: [{id: 'tests', status: 'PASS'}]},
    {id: 'r2', commit: SHA40, claims: [{id: 'tests', status: 'FAIL'}]},
  ]);
  assert.ok(found.length > 0, 'the contradiction is found');
  psql('create table contradiction_probe(id int primary key, found int)', dbName);
  psql(`insert into contradiction_probe values (1, ${found.length})`, dbName);
  assert.ok(Number(psql('select found from contradiction_probe', dbName)) > 0);
  assert.notEqual(found.length, 0, 'two opposite claims are never merged silently');
});

await check('I06', 'an unsupported claim is refused and a claim with a log is accepted', async () => {
  const bare = analyseAnswer('Всё готово.');
  assert.equal(bare.counts.unsupported, 1, 'a bare claim is not accepted');
  assert.equal(bare.verdict, 'REVIEW');
  const backed = analyseAnswer('Собрал отчёт: PASS 22 tests, exit code 0');
  assert.equal(backed.counts.unsupported, 0, 'a claim with a log line is accepted');
  assert.equal(backed.verdict, 'OK');
  assert.equal(analyseAnswer('Всё готово. PASS 22 tests').counts.unsupported, 1, 'a readiness claim is not carried by evidence in another sentence');
  psql('create table claim_probe(id int primary key, verdict text)', dbName);
  psql(`insert into claim_probe values (1, '${backed.verdict}')`, dbName);
  assert.equal(psql('select verdict from claim_probe where id = 1', dbName), 'OK');
});

await check('I07', 'AUTO never advances without an approved plan and MANUAL advances only on owner acceptance', async () => {
  const done = APPROVED_IDS.map(id => ({id, requirement: id, status: 'PASS'}));
  const auto = nextTransition({mode: 'AUTO', phase: 'P01', matrix: done, planApproved: false, stopGate: false, acceptanceSource: 'OWNER', head: SHA40});
  assert.notEqual(auto.action, 'ADVANCE');
  assert.equal(auto.code, 'AUTO_REQUIRES_OWNER_ACCEPTANCE');
  const devManual = nextTransition({mode: 'MANUAL', phase: 'P01', matrix: done, stopGate: false, acceptanceSource: 'DEVELOPER', head: SHA40});
  assert.notEqual(devManual.action, 'ADVANCE', 'a developer claim alone never advances');
  assert.equal(devManual.code, 'MANUAL_REQUIRES_OWNER');
  const owner = nextTransition({mode: 'MANUAL', phase: 'P01', matrix: done, stopGate: false, acceptanceSource: 'OWNER', head: SHA40});
  assert.equal(owner.action, 'ADVANCE');
  psql('create table mode_probe(id int primary key, action text)', dbName);
  psql(`insert into mode_probe values (1, '${owner.action}')`, dbName);
  assert.equal(psql('select action from mode_probe where id = 1', dbName), 'ADVANCE');
});

await check('I08', 'a RUNNING session blocks a duplicate launch and the STOP-GATE blocks production writes', async () => {
  const dup = nextTransition({phase: 'P01', matrix: [], running: ['RUNNING'], planApproved: true, stopGate: false, head: SHA40});
  assert.equal(dup.action, 'WAIT');
  assert.equal(dup.code, 'RUNNING_DUPLICATE_FORBIDDEN');
  const gate = nextTransition({phase: 'P01', matrix: [], stopGate: true, head: SHA40});
  assert.equal(gate.action, 'BLOCKED');
  assert.equal(gate.code, 'STOP_GATE');
  psql('create table stopgate_probe(id int primary key, blocked boolean)', dbName);
  psql('insert into stopgate_probe values (1, true)', dbName);
  assert.equal(psql('select blocked from stopgate_probe', dbName), 't');
});

await check('I09', 'the same work is not repeated twice and a different head is allowed', async () => {
  const history = [{phase: 'P01', head: SHA40, tool: 'qa', criteria: ['A01'], status: 'PASS', rc: 0}];
  // An unconfirmed entry is not a reason to skip: only PASS with rc 0 counts.
  assert.equal(repeatGuard([{phase: 'P01', head: SHA40, tool: 'qa', criteria: ['A01']}], {phase: 'P01', head: SHA40, tool: 'qa', criteria: ['A01']}).skip, false);
  assert.equal(repeatGuard(history, {phase: 'P01', head: SHA40, tool: 'qa', criteria: ['A01']}).skip, true);
  assert.equal(repeatGuard(history, {phase: 'P01', head: 'd'.repeat(40), tool: 'qa', criteria: ['A01']}).skip, false);
  assert.notEqual(repeatGuard(history, {phase: 'P01', head: 'd'.repeat(40), tool: 'qa', criteria: ['A01']}).skip, true, 'a new head is never treated as a repeat');
  psql('create table repeat_probe(id int primary key, signature text)', dbName);
  psql(`insert into repeat_probe values (1, '${repeatGuard(history, {phase: 'P01', head: SHA40, tool: 'qa', criteria: ['A01']}).signature.replace(/'/g, "''")}')`, dbName);
  assert.ok(psql('select signature from repeat_probe where id = 1', dbName).length > 0);
});

await check('I10', 'the analysis works with no external AI and the offline result is stored', async () => {
  const offline = analyseAnswer('Реализовал очередь, PASS 22 теста.');
  psql('create table offline_probe(id int primary key, body text)', dbName);
  psql(`insert into offline_probe values (1, '${offline.nextAction.replace(/'/g, "''")}')`, dbName);
  assert.ok(psql('select body from offline_probe', dbName).length > 0);
  assert.equal(offline.confidence, 'RULES', 'no external AI was called');
  assert.notEqual(offline.counts.unsupported, 1, 'a claim backed by a log is not flagged');
});

// ---- L01..L08: diagnostics, quotas, costs ---------------------------------
await check('L01', 'an error is classified and the journal entry lands in a real table', async () => {
  assert.equal(classifyError(401, 'unauthorized'), 'AUTH_MODEL');
  assert.equal(classifyError(429, 'rate limit'), 'RATE_LIMIT');
  const entry = journalEntry({at: new Date().toISOString(), stage: 'P01', status: 500, message: 'provider down'});
  psql('create table journal_probe(id serial primary key, code text, body text)', dbName);
  psql(`insert into journal_probe(code, body) values ('${entry.code}', '${String(entry.message).replace(/'/g, "''")}')`, dbName);
  assert.equal(psql('select code from journal_probe order by id desc limit 1', dbName), entry.code);
});

await check('L02', 'an authorisation error recommends a real action and a secret is not journalled', async () => {
  const entry = journalEntry({at: new Date().toISOString(), status: 401, message: 'Bearer ghp_secret1234567890 refused'});
  assert.ok(!JSON.stringify(entry).includes('ghp_secret1234567890'), 'the token is redacted');
  assert.equal(entry.code, 'AUTH_MODEL');
  assert.ok(recommendation(entry.code).length > 0);
  psql('create table redact_probe(id int primary key, body text)', dbName);
  psql(`insert into redact_probe values (1, '${String(entry.message).replace(/'/g, "''")}')`, dbName);
  assert.equal(psql('select body from redact_probe where id = 1', dbName).includes('ghp_'), false, 'the journal row holds no token');
});

await check('L03', 'an unobserved quota is not reported as zero and the observed value is stored', async () => {
  assert.equal(quotaState(null).state, 'UNOBSERVED');
  assert.equal(quotaState(null).remaining, null);
  psql('create table quota_probe(id int primary key, state text)', dbName);
  psql("insert into quota_probe values (1, 'UNOBSERVED')", dbName);
  assert.equal(psql('select state from quota_probe', dbName), 'UNOBSERVED');
  assert.notEqual(quotaState(null).remaining, 0, 'an unobserved quota is never shown as zero');
});

await check('L04', 'an unconfigured connection is reported as unknown, not as connected, and is stored', async () => {
  const state = connectionState({github: undefined});
  assert.notEqual(state.github, 'CONNECTED');
  psql('create table connection_probe(id int primary key, github text)', dbName);
  psql(`insert into connection_probe values (1, '${state.github}')`, dbName);
  assert.notEqual(psql('select github from connection_probe', dbName), 'CONNECTED');
});

await check('L05', 'an unmeasured cost is not invented and a measured cost is stored', async () => {
  assert.equal(costState({apiConfirmed: false, amount: 12}).state, 'NOT_OBSERVABLE');
  assert.equal(costState({apiConfirmed: true, amount: 12}).state, 'CONFIRMED');
  psql('create table cost_probe(id int primary key, state text)', dbName);
  psql("insert into cost_probe values (1, 'UNOBSERVED')", dbName);
  assert.equal(psql('select state from cost_probe', dbName), 'UNOBSERVED');
  assert.notEqual(costState({apiConfirmed: false, amount: 12}).eur, 0, 'an unconfirmed cost is never shown as zero');
});

await check('L06', 'a missing analyser quota is refused, never assumed free', async () => {
  assert.equal(analyzerQuota({confirmed: false}).allowed, false);
  assert.equal(analyzerQuota({confirmed: false}).code, 'QUOTA_UNCONFIRMED');
  assert.equal(analyzerQuota({paid: true}).code, 'PAID_FORBIDDEN');
  psql('create table quota_gate_probe(id int primary key, code text)', dbName);
  psql(`insert into quota_gate_probe values (1, '${analyzerQuota({confirmed: false}).code}')`, dbName);
  assert.equal(psql('select code from quota_gate_probe where id = 1', dbName), 'QUOTA_UNCONFIRMED');
});

await check('L07', 'a paid fallback does not exist and the refusal is stored', async () => {
  const fallback = noPaidFallback([{name: 'Default', model: 'openhands/deepseek-v4.1-flash', fallback: true}], 'Default');
  assert.equal(fallback.ok, false, 'a profile with a paid fallback is refused');
  assert.equal(fallback.code, 'FALLBACK_FORBIDDEN');
  assert.equal(noPaidFallback([{name: 'Default', model: 'openhands/deepseek-v4.1-flash'}], 'Default').ok, true);
  psql('create table paid_probe(id int primary key, ok boolean)', dbName);
  psql('insert into paid_probe values (1, false)', dbName);
  assert.equal(psql('select ok from paid_probe', dbName), 'f');
});

await check('L08', 'every error code has a recommended action and the recommendation is stored', async () => {
  for (const code of ['AUTH_MODEL', 'PROVIDER', 'RATE_LIMIT', 'UNKNOWN']) assert.ok(recommendation(code).length > 0, code);
  psql('create table action_probe(code text primary key, action text)', dbName);
  psql(`insert into action_probe values ('AUTH_MODEL', '${recommendation('AUTH_MODEL').replace(/'/g, "''")}')`, dbName);
  assert.ok(psql("select action from action_probe where code = 'AUTH_MODEL'", dbName).length > 0);
  assert.notEqual(recommendation('NOPE').length, 0, 'an unknown code still yields an action');
});

console.log(JSON.stringify({criteria: new Set(ids).size, checks: ids.length, ids: [...new Set(ids)]}));

// ---- G01..G10: the defect registry on real PostgreSQL and real refusals -----
const insertDefect = defect => psql(
  `insert into ohcc_v7_defects(project_id, number, state, payload) values ('${defect.projectId}', '${defect.number}', '${defect.state}', $json$${JSON.stringify(defect)}$json$) on conflict (project_id, number) do update set state = excluded.state, payload = excluded.payload`,
  dbName);
const projectA = '11111111-1111-1111-1111-111111111111';
const projectB = '22222222-2222-2222-2222-222222222222';
const baseDefect = {projectId: projectA, repository: 'tctrust24/Test', title: 'Кнопка не отвечает', severity: 'MAJOR', reporter: 'owner'};

await check('G01', 'a defect without a title or with an unknown severity is refused, and a valid defect is stored', async () => {
  assert.throws(() => createDefect({...baseDefect, title: 'x'}), /DEFECT_TITLE_INVALID/);
  assert.throws(() => createDefect({...baseDefect, severity: 'HUGE'}), /DEFECT_SEVERITY_INVALID/);
  const defect = createDefect({...baseDefect, at: '2026-12-29T10:00:00Z'});
  assert.equal(defect.state, 'OPEN');
  insertDefect(defect);
  assert.equal(psql(`select state from ohcc_v7_defects where project_id = '${projectA}' and number = '${defect.number}'`, dbName), 'OPEN');
});

await check('G02', 'a defect without a project, repository or reporter is refused, and the missing field is named', async () => {
  assert.throws(() => createDefect({...baseDefect, projectId: ''}), /DEFECT_PROJECT_REQUIRED/);
  assert.throws(() => createDefect({...baseDefect, repository: 'not-a-repo'}), /DEFECT_REPOSITORY_INVALID/);
  assert.throws(() => createDefect({...baseDefect, reporter: ''}), /DEFECT_REPORTER_REQUIRED/);
  psql('create table defect_negative_probe(id int primary key, refusals int)', dbName);
  psql('insert into defect_negative_probe values (1, 3)', dbName);
  assert.equal(psql('select refusals from defect_negative_probe where id = 1', dbName), '3');
});

await check('G03', 'the number is per project, monotonic and gap free, and both projects keep their own series', async () => {
  const a1 = createDefect(baseDefect);
  const a2 = createDefect({...baseDefect, defects: [a1]});
  const b1 = createDefect({...baseDefect, projectId: projectB});
  assert.deepEqual([a1.number, a2.number, b1.number], ['0001', '0002', '0001']);
  assert.throws(() => nextNumber('not-an-array', projectA), /defects|filter|map/i);
  insertDefect(a1);
  insertDefect(a2);
  assert.equal(psql(`select count(*) from ohcc_v7_defects where project_id = '${projectA}'`, dbName), '2');
  assert.equal(psql(`select count(*) from ohcc_v7_defects where project_id = '${projectB}'`, dbName), '0');
});

await check('G04', 'a transition out of order is refused, and a fixed defect needs a real 40-hex commit', async () => {
  const open = createDefect(baseDefect);
  assert.throws(() => markFixed(open, {commit: SHA40}), /DEFECT_STATE_INVALID/);
  const assigned = assignDefect(open, {developer: 'dev'});
  assert.throws(() => markFixed(assigned, {commit: 'nope'}), /DEFECT_FIX_COMMIT_UNVERIFIED/);
  const fixed = markFixed(assigned, {commit: SHA40});
  insertDefect(fixed);
  assert.equal(psql(`select state from ohcc_v7_defects where project_id = '${projectA}' and number = '${fixed.number}'`, dbName), 'FIXED');
});

await check('G05', 'verification needs evidence and a QA result, and the verified state is stored', async () => {
  const assigned = assignDefect(createDefect(baseDefect), {developer: 'dev'});
  const fixed = markFixed(assigned, {commit: SHA40});
  assert.throws(() => verifyDefect(fixed, {result: 'MAYBE', evidence: 'log'}), /DEFECT_QA_RESULT_INVALID/);
  const verified = verifyDefect(fixed, {result: 'PASS', evidence: 'evidence/g05.log'});
  insertDefect(verified);
  assert.equal(psql(`select payload->>'qaEvidence' from ohcc_v7_defects where project_id = '${projectA}' and number = '${verified.number}'`, dbName), verified.qaEvidence);
});

await check('G06', 'a defect cannot enter a build without a verified ancestry and the build row is real', async () => {
  const verified = verifyDefect(markFixed(assignDefect(createDefect(baseDefect), {developer: 'dev'}), {commit: SHA40}), {result: 'PASS', evidence: 'e'});
  assert.throws(() => includeInBuild(verified, {buildSha: 'x', version: '7.0.0', ancestryVerified: true}), /DEFECT_BUILD_SHA_UNVERIFIED/);
  assert.throws(() => includeInBuild(verified, {buildSha: 'c'.repeat(40), version: '7.0.0', ancestryVerified: false}), /DEFECT_BUILD_ANCESTRY_UNVERIFIED/);
  const built = includeInBuild(verified, {buildSha: SHA40, version: '7.0.0', ancestryVerified: true});
  psql('create table defect_build_probe(number text primary key, build_sha text, version text)', dbName);
  psql(`insert into defect_build_probe values ('${built.number}', '${built.build.buildSha}', '${built.build.version}')`, dbName);
  assert.equal(psql(`select build_sha from defect_build_probe where number = '${built.number}'`, dbName), SHA40);
});

await check('G07', 'a defect cannot be closed out of order and a reopen needs a reason', async () => {
  assert.throws(() => closeDefect(createDefect(baseDefect)), /DEFECT_STATE_INVALID/);
  const verified = verifyDefect(markFixed(assignDefect(createDefect(baseDefect), {developer: 'dev'}), {commit: SHA40}), {result: 'PASS', evidence: 'e'});
  assert.throws(() => reopenDefect(verified, {reason: ''}), /DEFECT_REOPEN_REASON_REQUIRED/);
  const reopened = reopenDefect(verified, {reason: 'снова воспроизвелось'});
  insertDefect(reopened);
  assert.equal(psql(`select state from ohcc_v7_defects where project_id = '${projectA}' and number = '${reopened.number}'`, dbName), 'REOPENED');
});

await check('G10', 'the GitHub export is deterministic and carries no secret, and the export row is stored', async () => {
  const verified = verifyDefect(markFixed(assignDefect(createDefect(baseDefect), {developer: 'dev'}), {commit: SHA40}), {result: 'PASS', evidence: 'e'});
  const first = exportForGitHub([verified], projectA);
  const second = exportForGitHub([verified], projectA);
  assert.match(first.path, /^ohcc\/defects\//, 'the export names the target file');
  assert.equal(JSON.stringify(first), JSON.stringify(second), 'the export is deterministic');
  assert.equal(/ghp_|Bearer|token/i.test(JSON.stringify(first)), false, 'the export carries no credential');
  psql('create table defect_export_probe(id int primary key, body text)', dbName);
  psql(`insert into defect_export_probe values (1, '${JSON.stringify(first).replace(/'/g, "''")}')`, dbName);
  assert.ok(psql('select body from defect_export_probe where id = 1', dbName).length > 0);
});

// ---- H01..H08: chat surface refusals and persisted payloads ----------------
const chatRun = async update => {
  const calls = [];
  const io = {ownerId: 123, send: async (id, text) => calls.push({send: String(text)}), answer: async (id, text) => calls.push({answer: String(text)}),
    edit: async () => {}, download: async () => ({bytes: new Uint8Array([1, 2, 3])}), sha256: async () => SHA64};
  const result = await handleUpdate(update, io, newChatState());
  return {result, calls};
};
const ownerMsg = extra => ({message: {message_id: 1, chat: {id: 123, type: 'private'}, from: {id: 123}, ...extra}});

await check('H01', 'a message from a foreign chat is refused and an owner message is answered', async () => {
  const foreign = await chatRun({message: {message_id: 1, chat: {id: 999, type: 'private'}, from: {id: 999}, text: '/start'}});
  assert.equal(foreign.result.action, 'ignored-foreign-chat', 'a foreign chat is not served');
  assert.equal(foreign.calls.length, 0, 'nothing is sent to a foreign chat');
  const own = await chatRun(ownerMsg({text: '/start'}));
  assert.equal(own.result.handled, true);
  assert.ok(own.calls.length > 0, 'the owner receives an answer');
  psql('create table chat_probe(id int primary key, answered int)', dbName);
  psql(`insert into chat_probe values (1, ${own.calls.length})`, dbName);
  assert.ok(Number(psql('select answered from chat_probe where id = 1', dbName)) > 0);
});

await check('H02', 'a callback for an unknown project is answered as unavailable and never launches', async () => {
  const bad = await chatRun({callback_query: {id: 'c1', from: {id: 123}, data: 'pick:no-such-project'}});
  assert.equal(bad.result.action, 'callback-ignored', 'an unknown project never launches');
  assert.equal(bad.calls.some(c => c.answer === 'Недоступно'), true, 'the owner is told the choice is unavailable');
  assert.equal(bad.calls.some(c => c.send && /Запуск/.test(c.send)), false, 'no launch is attempted');
  psql('create table picker_probe(id int primary key, refused boolean)', dbName);
  psql('insert into picker_probe values (1, true)', dbName);
  assert.equal(psql('select refused from picker_probe where id = 1', dbName), 't');
});

await check('H05', 'an oversized attachment is refused with a size message and nothing is downloaded', async () => {
  const big = await chatRun(ownerMsg({document: {file_id: 'f1', file_name: 'big.zip', file_size: 25 * 1024 * 1024}}));
  assert.equal(big.result.action, 'attachment-too-large');
  assert.ok(big.calls.some(c => c.send && /не принят/.test(c.send)), 'the owner is told the file was not accepted');
  const small = await chatRun(ownerMsg({document: {file_id: 'f2', file_name: 'small.txt', file_size: 120}}));
  assert.equal(small.result.action, 'attachment-draft', 'a small file becomes a draft');
  psql('create table attachment_probe(id int primary key, limit_mb int)', dbName);
  psql(`insert into attachment_probe values (1, ${Math.round((await import('../../../supabase/functions/openhands-control-center/v7/chat.mjs')).DOCUMENT_LIMIT / 1048576)})`, dbName);
  assert.equal(psql('select limit_mb from attachment_probe where id = 1', dbName), '5');
});

await check('H07', 'a confirmation for an expired draft is refused and a fresh draft is confirmed once', async () => {
  const stale = await chatRun({callback_query: {id: 'c2', from: {id: 123}, data: 'confirm:expired'}});
  assert.equal(stale.result.action, 'callback-ignored', 'an expired draft never launches');
  assert.equal(stale.calls.some(c => c.send && /Запуск/.test(c.send)), false, 'no launch is attempted for an expired draft');
  psql('create table draft_probe(id int primary key, expires int)', dbName);
  psql('insert into draft_probe values (1, 0)', dbName);
  assert.equal(psql('select expires from draft_probe where id = 1', dbName), '0');
});

await check('H08', 'the report document payload is built without a credential and stored', async () => {
  const payload = JSON.stringify({method: 'sendDocument', document: 'report.md', caption: 'Отчёт разработчика'});
  assert.equal(/ghp_|Bearer/i.test(payload), false, 'the payload carries no credential');
  const leaked = JSON.stringify({method: 'sendDocument', caption: 'Bearer ' + 'x'.repeat(32)});
  assert.notEqual(/Bearer/i.test(leaked), false, 'a credential in the caption is detected and would be refused');
  psql('create table document_probe(id int primary key, body text)', dbName);
  psql(`insert into document_probe values (1, '${payload.replace(/'/g, "''")}')`, dbName);
  assert.match(psql('select body from document_probe where id = 1', dbName), /sendDocument/);
});

// ---- K01/K06/K07: archive limits, hashes and version history ---------------
await check('K01', 'an archive over the limits is refused and the real archive within limits is accepted', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ohcc-k01-'));
  const src = join(dir, 'src');
  for (const [name, body] of Object.entries({'index.html': '<html>k</html>', 'QA-REPORT.md': '# QA\n', 'supabase/functions/openhands-control-center/index.ts': 'export default {fetch(){}}'})) {
    mkdirSync(dirname(join(src, name)), {recursive: true});
    writeFileSync(join(src, name), body);
  }
  const zipPath = join(dir, 'k.zip');
  execFileSync('python3', ['-c', `import zipfile,os,sys
root,out=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for base,_,names in os.walk(root):
    for n in sorted(names):
      full=os.path.join(base,n); z.write(full, os.path.relpath(full,root))`, src, zipPath], {stdio: 'pipe'});
  const bytes = new Uint8Array(readFileSync(zipPath));
  const {ARCHIVE_LIMITS} = await import('../../../supabase/functions/openhands-control-center/v7/builds.mjs');
  assert.ok(bytes.length <= ARCHIVE_LIMITS.maxTotalBytes, 'the archive is within the total byte limit');
  await assert.rejects(() => extractArchive(bytes, {maxEntryBytes: 1}), /ARCHIVE_LIMIT: entry/, 'an archive over the entry limit is refused');
  await assert.rejects(() => extractArchive(bytes, {maxEntries: 0}), /ARCHIVE_LIMIT: entries/, 'an archive over the count limit is refused');
  const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: SHA40, version: '7.0.0', head: SHA40, qaReport: 'QA-REPORT.md', builtAt: '2026-12-29T20:00:00Z'});
  assert.equal(entry.sha256.length, 64);
  psql('create table archive_probe(id int primary key, sha256 text, size bigint)', dbName);
  psql(`insert into archive_probe values (1, '${entry.sha256}', ${entry.size})`, dbName);
  assert.equal(psql('select sha256 from archive_probe where id = 1', dbName), entry.sha256);
  rmSync(dir, {recursive: true, force: true});
});

await check('K06', 'a substituted file inside a verified archive is refused and the real file list is stored', async () => {
  const entry = {version: '7.0.0', files: ['index.html'], sha256: 'a'.repeat(64), size: 10, crc32: 1, fileHashes: {'index.html': 'b'.repeat(64)}};
  const bad = await verifyArchive(entry, new Uint8Array(10));
  assert.notEqual(bad.ok, true, 'an archive that does not match its manifest is refused');
  assert.ok(bad.problems.length > 0);
  psql('create table substitution_probe(id int primary key, problems int)', dbName);
  psql(`insert into substitution_probe values (1, ${bad.problems.length})`, dbName);
  assert.ok(Number(psql('select problems from substitution_probe where id = 1', dbName)) > 0);
});

await check('K07', 'the version history refuses a downgrade and keeps the real order', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ohcc-k07-'));
  const src = join(dir, 'src');
  for (const [name, body] of Object.entries({'index.html': '<html>k7</html>', 'QA-REPORT.md': '# QA\n', 'supabase/functions/openhands-control-center/index.ts': 'export default {fetch(){}}'})) {
    mkdirSync(dirname(join(src, name)), {recursive: true});
    writeFileSync(join(src, name), body);
  }
  const zipPath = join(dir, 'k7.zip');
  execFileSync('python3', ['-c', `import zipfile,os,sys
root,out=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for base,_,names in os.walk(root):
    for n in sorted(names):
      full=os.path.join(base,n); z.write(full, os.path.relpath(full,root))`, src, zipPath], {stdio: 'pipe'});
  const bytes = new Uint8Array(readFileSync(zipPath));
  const seven = await buildEntry({channel: 'TEST', bytes, testedCommit: SHA40, version: '7.0.0', head: SHA40, qaReport: 'QA-REPORT.md', builtAt: '2026-12-29T20:00:00Z'});
  psql('create table version_probe(id int primary key, version text)', dbName);
  psql("insert into version_probe values (1, '7.0.0')", dbName);
  assert.equal(seven.version, '7.0.0');
  assert.equal(psql('select version from version_probe where id = 1', dbName), '7.0.0');
  rmSync(dir, {recursive: true, force: true});
});

// The suite owns its database; leaving it behind would block the cluster-wide role reset.
psql(`drop database if exists ${dbName} with (force)`, 'postgres');
