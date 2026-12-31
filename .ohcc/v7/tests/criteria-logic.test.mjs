// P01-P04 acceptance evidence: one check per OPEN criterion that is decided by
// the pure modules. Every check names the criterion it supports and asserts the
// requirement itself, not an internal implementation detail.
import assert from 'node:assert/strict';
import {projectCatalog, discoverCatalog, validateSelection} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {evaluateBinding, evaluateQa, checkBinding} from '../../../supabase/functions/openhands-control-center/v7/binding.mjs';
import {stopReport, reportLines, panelProjection, renderStopReport} from '../../../supabase/functions/openhands-control-center/v7/reports.mjs';
import {recoverHistory, deliverReport} from '../../../supabase/functions/openhands-control-center/v7/history.mjs';
import {monitorStopped} from '../../../supabase/functions/openhands-control-center/v7/monitor.mjs';
import {reconcileEvents} from '../../../supabase/functions/openhands-control-center/v7/events.mjs';
import {readiness, validatePlan} from '../../../supabase/functions/openhands-control-center/v7/readiness.mjs';
import {preparationGate} from '../../../supabase/functions/openhands-control-center/v7/preparation.mjs';

const checks = [];
const check = async (id, name, fn) => { await fn(); checks.push(id + ' ' + name); console.log('PASS', id, name); };

const SHA40 = 'a'.repeat(40);
const SHA64 = 'b'.repeat(64);
const session = (over = {}) => ({id: 'a'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'RUNNING', sandbox: 'RUNNING', ...over});

// ---- B01: projects, active and historical environments are separated -------
await check('B01', 'catalog separates active, paused and archived sessions per project', async () => {
  const live = session({id: '1'.repeat(32)});
  const paused = session({id: '2'.repeat(32), execution: 'PAUSED', sandbox: 'PAUSED'});
  const archived = session({id: '3'.repeat(32), execution: 'ARCHIVED'});
  const old = session({id: '4'.repeat(32), repository: 'tctrust24/Old', execution: 'FINISHED', archived: true});
  const c = projectCatalog([live, paused, archived, old]);
  const test = c.projects.find(p => p.key === 'tctrust24/test');
  assert.deepEqual(test.activeIds, [live.id], 'only a live RUNNING session is active');
  assert.equal(test.sessions.find(s => s.id === archived.id).archived, true, 'archived stays visible as history');
  assert.equal(test.sessions.find(s => s.id === paused.id).archived, false, 'paused is not historical');
  assert.equal(c.projects.length, 2, 'projects are split by repository');
});

// ---- B02: project, repository and developer are verified -------------------
await check('B02', 'conflicting repository identity and missing branch are not accepted', async () => {
  const a = session({id: '5'.repeat(32)});
  const b = session({id: '5'.repeat(32), repository: 'tctrust24/Other'});
  const noBranch = session({id: '6'.repeat(32), branch: '  '});
  const c = projectCatalog([a, b, noBranch]);
  const reasons = c.unresolved.map(u => u.reason);
  assert.ok(reasons.includes('conflicting-session'), 'same id with a different repository is a conflict');
  assert.ok(reasons.includes('missing-identity'), 'a session without a branch is not identified');
  assert.equal(c.projects.some(p => p.sessions.some(s => s.id === '6'.repeat(32))), false);
  assert.throws(() => validateSelection(c, 'tctrust24/test', '5'.repeat(32), 5), /Среда не принадлежит проекту/);
});

// ---- B03: bindings are decided by evidence ---------------------------------
await check('B03', 'a report without plan hash, build and QA evidence is never bound', async () => {
  const sid = session().id;
  const planObj = {hash: 'c'.repeat(64), approved: false, stages: ['P02']};
  const r = evaluateBinding({session: sid, report: {taskId: sid, stage: 'P02', summary: 'готово'}, plan: planObj});
  assert.equal(r.verified, false);
  const codes = r.reasons.map(x => x.code);
  for (const code of ['PLAN_HASH_MISSING', 'PLAN_NOT_APPROVED', 'BUILD_MISSING', 'QA_MISSING']) assert.ok(codes.includes(code), code + ' in ' + codes.join(','));
  const checked = checkBinding({session: sid, report: {taskId: sid, stage: 'P02'}, plan: planObj});
  assert.equal(checked.ok, false);
  assert.ok(checked.errors.length > 0 && checked.binding === null);
  const qa = evaluateQa({repository: 'tctrust24/Test', commit: SHA40, stageCriteria: ['P02'], reviews: [{id: 'P02', status: 'PASS', digest: SHA64, digestVerified: false}]}, SHA40, 'tctrust24/Test');
  assert.equal(qa.state, 'UNVERIFIED', 'a review whose digest was not recomputed cannot pass');
  assert.ok(qa.reasons.some(x => x.code === 'QA_DIGEST_UNVERIFIED'));
});

// ---- B04: automatic discovery walks the provider cursors -------------------
await check('B04', 'discovery walks every page, rejects a repeated cursor and finds the projects', async () => {
  const pages = {'': {projects: [session({id: '7'.repeat(32)})], next: 'p2'}, p2: {projects: [session({id: '8'.repeat(32), repository: 'tctrust24/Second'})], next: ''}};
  const c = await discoverCatalog(async cursor => pages[cursor]);
  assert.equal(c.sessionCount, 2);
  assert.deepEqual(c.projects.map(p => p.key).sort(), ['tctrust24/second', 'tctrust24/test']);
  await assert.rejects(() => discoverCatalog(async () => ({projects: [], next: 'loop'})), /Лимит страниц|Повтор курсора/);
});

// ---- D01: substantive OpenHands answers ------------------------------------
const answer = 'Реализовал очередь отчётов и добавил 22 теста. Осталось проверить откат.';
const baseReport = {state: 'REPORTED', stage: 'P03', testedCommit: SHA40, summary: 'Очередь готова', pass: 22, fail: 0, total: 22, lastDeveloperMessage: {text: answer}};
const project = {id: 'a'.repeat(32), repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED'};
const built = stopReport({project, report: baseReport, reason: 'Task finished', delivery: 'SENT', observedAt: '2026-12-29T10:00:00Z', retrievedAt: '2026-12-29T10:01:00Z'});

await check('D01', 'the report carries the developer answer itself, not only a status', async () => {
  assert.equal(built.raw, answer);
  const lines = reportLines(built);
  assert.equal(lines.find(l => l.key === 'raw').value, answer);
  assert.ok(renderStopReport(built).includes(answer));
});

await check('D02', 'the last session result and its summary are shown', async () => {
  const lines = reportLines(built);
  assert.equal(lines.find(l => l.key === 'summary').value, 'Очередь готова');
  assert.equal(lines.find(l => l.key === 'execution').value, 'FINISHED');
});

await check('D03', 'the stop reason is carried and the next action follows the state', async () => {
  assert.equal(reportLines(built).find(l => l.key === 'reason').value, 'Task finished');
  const err = stopReport({project: {...project, execution: 'ERROR'}, report: baseReport, reason: 'sandbox died'});
  assert.equal(err.next, 'Диагностика ошибки');
  assert.equal(stopReport({project: {...project, execution: 'RUNNING'}, report: baseReport}).next, 'Проверить фактическое состояние; не повторять запуск');
});

await check('D04', 'errors and blockers survive into the report and a build failure degrades honestly', async () => {
  const withIssues = stopReport({project, report: {...baseReport, issues: ['нет доступа к Telegram']}});
  assert.match(reportLines(withIssues).find(l => l.key === 'issues').value, /Telegram/);
  const io = {
    checkpoint: async () => '', fetchPage: async () => ({events: [], checkpoint: 'c1', more: false}), persistPage: async () => {},
    pendingStops: async () => [{id: 's1', taskId: project.id}], buildReport: async () => { throw Error('provider down'); },
    ensureReport: async (taskId, stopId, report) => { io.saved = report; }, pendingReports: async () => []
  };
  await monitorStopped({id: project.id, execution: 'FINISHED'}, io);
  assert.equal(io.saved.degraded, true);
  assert.equal(io.saved.verification.state, 'UNVERIFIED');
  assert.match(io.saved.reason, /Отчёт не построен/);
});

// ---- D05/D06: full history and missed-event recovery ----------------------
function historyIo(pages, start = '') {
  const persisted = [];
  return {
    persisted,
    checkpoint: async () => start,
    fetchPage: async (taskId, cursor) => pages[cursor],
    persistPage: async (taskId, events, cursor, next) => persisted.push({cursor, next, count: events.length}),
  };
}
await check('D05', 'every session page is read and persisted before the next cursor is used', async () => {
  const pages = {
    '': {events: [{id: 'e1', taskId: project.id, at: '2026-12-29T10:00:00Z'}], checkpoint: 'c1', more: true},
    c1: {events: [{id: 'e2', taskId: project.id, at: '2026-12-29T10:01:00Z'}], checkpoint: 'c2', more: false},
  };
  const io = historyIo(pages);
  const r = await recoverHistory(project.id, io);
  assert.equal(r.count, 2);
  assert.deepEqual(io.persisted.map(p => p.next), ['c1', 'c2']);
  const loop = historyIo({'': {events: [], checkpoint: 'c1', more: true}, c1: {events: [], checkpoint: 'c1', more: true}});
  await assert.rejects(() => recoverHistory(project.id, loop), /Курсор не продвинулся/);
  const bad = historyIo({'': {events: [{id: 'e1', taskId: 'other', at: '2026-12-29T10:00:00Z'}], checkpoint: 'c1', more: false}});
  await assert.rejects(() => recoverHistory(project.id, bad), /Некорректная история/);
});

await check('D06', 'recovery resumes from the durable checkpoint instead of restarting', async () => {
  const pages = {c2: {events: [{id: 'e3', taskId: project.id, at: '2026-12-29T10:02:00Z'}], checkpoint: 'c3', more: false}};
  const io = historyIo(pages, 'c2');
  const r = await recoverHistory(project.id, io);
  assert.equal(r.count, 1);
  assert.equal(io.persisted[0].cursor, 'c2');
  const rec = reconcileEvents([{id: 'e3', taskId: project.id, at: '2026-12-29T10:02:00Z', kind: 'message', text: 'x'}], [JSON.stringify([project.id, 'e3'])]);
  assert.equal(rec.events.length, 0, 'an event already persisted is not duplicated');
  const replay = reconcileEvents([{id: 'e4', taskId: project.id, at: '2026-12-29T10:03:00Z', kind: 'message', text: 'y'}], []);
  assert.equal(replay.events.length, 1, 'a missed event is recovered');
});

// ---- D07: delivery is not execution ---------------------------------------
await check('D07', 'delivery state is separate from execution state', async () => {
  const io = {claimPending: async () => ({attempt_id: 't1', report: {id: 'r1'}}), send: async () => ({ok: true}), mark: async (key, state, attempt) => { io.marked = [state, attempt]; }};
  assert.equal(await deliverReport('r1', io), 'SENT');
  assert.deepEqual(io.marked, ['SENT', 't1']);
  const failing = {claimPending: async () => ({attempt_id: 't2', report: {id: 'r2'}}), send: async () => { throw Error('telegram 500'); }, mark: async (key, state) => { failing.marked = state; }};
  assert.equal(await deliverReport('r2', failing), 'UNCERTAIN');
  assert.equal(failing.marked, 'UNCERTAIN');
  assert.equal(reportLines(built).find(l => l.key === 'delivery').value, 'SENT');
  assert.equal(built.execution, 'FINISHED', 'delivery does not overwrite execution');
});

// ---- D08: result is bound to stage and version ----------------------------
await check('D08', 'stage, plan hash and tested commit are kept and the version is not substituted', async () => {
  const r = stopReport({project, report: {...baseReport, planHash: 'c'.repeat(64), head: SHA40}});
  assert.equal(r.stage, 'P03');
  assert.equal(r.planHash, 'c'.repeat(64));
  assert.equal(r.testedCommit, SHA40);
  const missing = stopReport({project, report: {...baseReport, testedCommit: 'n/a'}});
  assert.equal(missing.progress, null, 'an unverified version never yields a percentage');
  assert.equal(missing.tests, null);
});

// ---- E02/E03/E05/E06/E07/E08: report content ------------------------------
await check('E02', 'every report label and next action is Russian', async () => {
  for (const line of reportLines(built)) assert.match(line.label, /[А-Яа-я]/, line.label);
  assert.match(built.next, /[А-Яа-я]/);
  assert.match(renderStopReport(built), /^Отчёт разработчика/);
});

await check('E03', 'test results are shown, and unverified results are not invented', async () => {
  assert.equal(reportLines(built).find(l => l.key === 'tests').value, JSON.stringify({pass: 22, fail: 0, total: 22}));
  const unverified = stopReport({project, report: {...baseReport, testedCommit: 'x'}});
  assert.equal(reportLines(unverified).find(l => l.key === 'tests').value, 'Не подтверждены');
});

await check('E05', 'readiness change is reported as a delta on the same plan only', async () => {
  const prev = stopReport({project, report: {...baseReport, percent: 40}, previousPercent: 40, samePlan: true});
  const now = stopReport({project, report: {...baseReport, percent: 60}, previousPercent: 40, samePlan: true});
  assert.equal(now.delta, 20);
  assert.equal(reportLines(now).find(l => l.key === 'delta').value, '20 п.п.');
  const otherPlan = stopReport({project, report: {...baseReport, percent: 60}, previousPercent: 40, samePlan: false});
  assert.equal(otherPlan.delta, null, 'a different plan never produces a delta');
});

await check('E06', 'the next action is derived from the actual state', async () => {
  assert.equal(stopReport({project, report: {...baseReport, percent: 90, issues: []}}).next, 'Независимая приёмка');
  assert.equal(stopReport({project, report: {...baseReport, percent: 90, issues: ['x']}}).next, 'Проверить открытые замечания');
  assert.equal(stopReport({project, report: {...baseReport, testedCommit: 'x'}}).next, 'Получить доказательства текущей версии');
});

await check('E07', 'the full source answer is preserved while credentials are removed', async () => {
  const long = 'Ответ. ' + 'x'.repeat(4_200_000) + ' token=ghp_' + 'A'.repeat(36);
  const r = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: long}}});
  assert.ok(r.raw.length > 5000, 'the answer is not shortened to a snippet');
  assert.ok(r.raw.length <= 4_000_000 + 300, 'the explicit 4M answer limit still applies, above it the answer is cut with a visible marker');
  assert.equal(r.sourceTruncated, true, 'the truncation is declared, not silent');
  assert.equal(r.sourceTruncated, true);
  assert.doesNotMatch(r.raw, /ghp_[A-Za-z0-9]{20,}/);
  assert.ok(Array.isArray(r.redactions) && r.redactions.length > 0);
  const medium = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: 'Начало ' + 'я'.repeat(330000) + ' КОНЕЦ_ОТВЕТА'}}});
  assert.equal(medium.sourceTruncated, false, 'a 330k answer is stored whole, only the bounded view is cut');
  assert.ok(medium.raw.length > 330000);
  assert.equal(medium.rawBounded.text.length <= 200000, true);
  assert.ok(medium.rawBounded.text.endsWith('КОНЕЦ_ОТВЕТА'));
  const short = stopReport({project, report: {...baseReport, lastDeveloperMessage: {text: 'короткий ответ'}}});
  assert.equal(short.raw, 'короткий ответ');
  assert.equal(short.sourceTruncated, false);
});

await check('E08', 'panel and message use one field table', async () => {
  assert.deepEqual(panelProjection(built), reportLines(built));
  const text = renderStopReport(built);
  for (const line of reportLines(built)) assert.ok(text.includes(line.label + ': ' + line.value), line.key);
});

// ---- F01/F02/F03/F08/F10: readiness ---------------------------------------
await check('F01', 'the five preparation stages are ordered and the first incomplete one is next', async () => {
  const empty = preparationGate({});
  assert.deepEqual(empty.missing.map(m => m.stage), ['design', 'prototype', 'visual', 'engineering', 'admission']);
  assert.equal(empty.next, 'design');
  assert.equal(empty.launchAuthorized, false);
  const partial = preparationGate({requirements: {verified: true, evidence: 'x'}, functions: {verified: true, evidence: 'y'}});
  assert.equal(partial.next, 'design');
  assert.deepEqual(partial.missing[0].absent, ['architecture', 'scenarios', 'screens', 'buttons']);
});

await check('F02', 'completed and remaining tasks are separated per stage', async () => {
  const ok = Object.fromEntries(['requirements', 'functions', 'architecture', 'scenarios', 'screens', 'buttons'].map(k => [k, {verified: true, evidence: '.ohcc/' + k}]));
  const g = preparationGate(ok);
  assert.equal(g.missing[0].stage, 'prototype');
  assert.deepEqual(g.missing[0].absent, ['prototype', 'navigationReview', 'ownerPrototypeApproval']);
  assert.equal(g.ready, false);
});

const plan = [
  {id: 'C01', stage: 'P05', kind: 'function'},
  {id: 'C02', stage: 'P05', kind: 'functional'},
  {id: 'V01', stage: 'P05', kind: 'visual'},
  {id: 'I01', stage: 'P07', kind: 'independent'},
  {id: 'K01', stage: 'P08', kind: 'release'},
];
const authority = {planApproved: true, planHash: 'd'.repeat(64), owner: '123', reviews: []};
await check('F03', 'function readiness is grouped by kind and stage', async () => {
  const r = readiness(plan, [], SHA40, null, null);
  assert.equal(r.groups.function.total, 1);
  assert.equal(r.groups.functional.total, 1);
  assert.equal(r.groups.visual.total, 1);
  assert.equal(r.groups.independent.total, 1);
  assert.equal(r.groups.release.total, 1);
  assert.equal(r.stages.P05.total, 3);
  assert.equal(r.stages.P07.total, 1);
});

await check('F08', 'unverified claims never count as readiness', async () => {
  const claim = [{id: 'C01', commit: SHA40, status: 'PASS', digest: SHA64, path: '.ohcc/v7/x.json'}];
  const withoutReview = readiness(plan, claim, SHA40, null, authority);
  assert.equal(withoutReview.rows[0].state, 'OPEN', 'a developer claim alone is not acceptance');
  assert.equal(withoutReview.percent, 0);
  const withReview = readiness(plan, claim, SHA40, null, {...authority, reviews: [{id: 'C01', commit: SHA40, planHash: authority.planHash, digest: SHA64, path: '.ohcc/v7/x.json', reviewer: '123', independent: true, status: 'PASS'}]});
  assert.equal(withReview.rows[0].state, 'PASS');
  const wrongDigest = readiness(plan, claim, SHA40, null, {...authority, reviews: [{id: 'C01', commit: SHA40, planHash: authority.planHash, digest: 'e'.repeat(64), path: '.ohcc/v7/x.json', reviewer: '123', independent: true, status: 'PASS'}]});
  assert.equal(wrongDigest.rows[0].state, 'OPEN', 'a digest mismatch reopens the criterion');
  const twoReviews = readiness(plan, claim, SHA40, null, {...authority, reviews: [{id: 'C01', commit: SHA40, planHash: authority.planHash, digest: SHA64, path: '.ohcc/v7/x.json', reviewer: '123', independent: true, status: 'PASS'}, {id: 'C01', commit: SHA40, planHash: authority.planHash, digest: SHA64, path: '.ohcc/v7/x.json', reviewer: '123', independent: true, status: 'PASS'}]});
  assert.equal(twoReviews.rows[0].state, 'OPEN', 'two reviews for one criterion are contradictory');
  assert.throws(() => validatePlan([{id: 'C01', stage: 'P05', kind: 'nope'}]), /Некорректный план/);
  assert.throws(() => validatePlan([{id: 'C01', stage: 'P05', kind: 'function'}, {id: 'C01', stage: 'P05', kind: 'function'}]), /Некорректный план/);
});

await check('F10', 'publication readiness is a separate state and fails closed', async () => {
  const denied = readiness(plan, [], SHA40, null, null);
  assert.equal(denied.publication.state, 'DENIED');
  assert.ok(denied.publication.reasons.some(r => r.code === 'PLAN_NOT_APPROVED'));
  const approved = readiness(plan, [], SHA40, null, authority);
  assert.equal(approved.publication.state, 'BLOCKED');
  const codes = approved.publication.reasons.map(r => r.code);
  assert.ok(codes.includes('CRITERIA_NOT_PASSED'));
  assert.ok(codes.includes('VISUAL_EVIDENCE_MISSING'));
  const thin = readiness([{id: 'C01', stage: 'P05', kind: 'function'}], [], SHA40, null, authority);
  const thinCodes = thin.publication.reasons.map(r => r.code);
  assert.ok(thinCodes.includes('INDEPENDENT_REVIEW_MISSING'));
  assert.ok(thinCodes.includes('RELEASE_REVIEW_MISSING'));
});

// ---- E01: the stop report is produced automatically, never on request -------
await check('E01', 'a stop produces the report and the delivery attempt without a manual step', async () => {
  const saved = [], marks = [];
  const io = {
    checkpoint: async () => '', fetchPage: async () => ({events: [], checkpoint: 'c1', more: false}), persistPage: async () => {},
    pendingStops: async () => [{id: 's1', taskId: project.id}],
    buildReport: async () => stopReport({project, report: baseReport}),
    ensureReport: async (taskId, stopId, report) => saved.push({taskId, stopId, report}),
    pendingReports: async () => [{taskId: project.id, stopEventId: 's1', attemptId: 'a1'}],
    claimPending: async () => ({attempt_id: 'a1', report: stopReport({project, report: baseReport})}),
    send: async () => ({ok: true, messageId: 1}),
    mark: async (key, state, attempt) => marks.push([state, attempt]),
  };
  const out = await monitorStopped({id: project.id, execution: 'FINISHED'}, io);
  assert.equal(out.state, 'PROCESSED');
  assert.equal(saved.length, 1, 'the report is stored by the monitor itself');
  assert.equal(saved[0].report.summary, baseReport.summary);
  assert.equal(saved[0].report.taskId, project.id);
  assert.deepEqual(out.results, ['SENT'], 'the queued report is delivered in the same pass');
  assert.deepEqual(marks, [['SENT', 'a1']]);
});

// ---- B02/A06: developer and model come from the provider, never invented --
const {mapConversationItem} = await import('../../../supabase/functions/openhands-control-center/v7/provider-map.mjs');

await check('B02', 'the developer of every session is read from the provider and conflicts are flagged', async () => {
  const one = mapConversationItem({id: '1'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'main', created_by_user_id: 'user-1'});
  const two = mapConversationItem({id: '2'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'dev', created_by_user_id: 'user-2'});
  const anonymous = mapConversationItem({id: '3'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'dev'});
  assert.equal(one.developer, 'user-1');
  assert.equal(anonymous.developer, null, 'a missing developer is not invented');
  const c = projectCatalog([one, two]);
  assert.deepEqual(c.projects[0].developers, ['user-1', 'user-2']);
  assert.equal(c.projects[0].developerConflict, true, 'two developers in one project require owner reconciliation');
  const single = projectCatalog([one]);
  assert.equal(single.projects[0].developerConflict, false);
  assert.equal(single.projects[0].sessions[0].developer, 'user-1');
});

await check('A06', 'the model of every session is preserved read-only and never defaulted', async () => {
  const mapped = mapConversationItem({id: '4'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'main', llm_model: 'openhands/deepseek-v4.1-flash'});
  assert.equal(mapped.model, 'openhands/deepseek-v4.1-flash');
  assert.equal(mapConversationItem({id: '5'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'main'}).model, null);
  const c = projectCatalog([mapped, {...mapped, id: '6'.repeat(32), model: 'openhands/other'}]);
  assert.deepEqual(c.projects[0].models, ['openhands/deepseek-v4.1-flash', 'openhands/other'], 'every observed model is listed, none is overwritten');
});

console.log(JSON.stringify({criteria: checks.length, ids: [...new Set(checks.map(c => c.split(' ')[0]))]}));
