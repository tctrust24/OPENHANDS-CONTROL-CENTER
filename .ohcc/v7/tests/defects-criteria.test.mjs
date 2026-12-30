// G01-G10: defect registry proven on real PostgreSQL 17 and a real git repository.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {
  createDefect, assignDefect, markFixed, verifyDefect, includeInBuild, closeDefect,
  reopenDefect, projectRegistry, sharedRegistry, exportForGitHub, nextNumber, SEVERITIES,
  registryPage, registrySummary, formatNumber,
} from '../../../supabase/functions/openhands-control-center/v7/defects.mjs';

const ids = [];
const check = async (id, name, fn) => { await fn(); ids.push(id); console.log('PASS', id, name); };
const sha = ch => ch.repeat(64);
const repo = 'tctrust24/OPENHANDS-CONTROL-CENTER';
const project = 'task-1';

function lifecycle() {
  const base = createDefect({projectId: project, repository: repo, title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'VISUAL', reporter: 'owner', at: '2026-12-29T10:00:00Z'});
  const assigned = assignDefect(base, {developer: 'owner-777', at: '2026-12-29T10:05:00Z'});
  const fixed = markFixed(assigned, {commit: 'a'.repeat(40), at: '2026-12-29T10:10:00Z'});
  return {base, assigned, fixed};
}

try {
  await check('G01', 'one shared defect section groups every project without mixing them', () => {
    const a = createDefect({projectId: 'task-1', repository: repo, title: 'Дефект один', severity: 'MINOR', reporter: 'owner'});
    const b = createDefect({projectId: 'task-2', repository: 'other/repo', title: 'Дефект два', severity: 'MAJOR', reporter: 'owner'});
    const shared = sharedRegistry([a, b]);
    assert.equal(shared.length, 2);
    assert.equal(shared[0].projectId, 'task-1');
    assert.equal(shared[1].repository, 'other/repo');
    assert.equal(shared[0].defects[0].projectId, 'task-1');
  });

  await check('G02', 'each project keeps its own registry, newest first', () => {
    let rows = [];
    for (const n of [1, 2, 3]) {
      rows = [...rows, createDefect({projectId: project, repository: repo, title: 'Дефект ' + n, severity: 'MINOR', reporter: 'owner', defects: rows})];
    }
    const registry = projectRegistry(rows, project);
    assert.deepEqual(registry.map(d => d.number), ['0003', '0002', '0001']);
    assert.equal(projectRegistry(rows, 'other').length, 0);
  });

  await check('G03', 'numbers are unique and monotonic per project', () => {
    let rows = [];
    for (let i = 0; i < 5; i++) {
      const d = createDefect({projectId: project, repository: repo, title: 'Дефект ' + i, severity: 'MINOR', reporter: 'owner', defects: rows});
      rows = [...rows, d];
    }
    assert.deepEqual(rows.map(d => d.number), ['0001', '0002', '0003', '0004', '0005']);
    assert.equal(new Set(rows.map(d => d.id)).size, 5);
    const other = createDefect({projectId: 'task-9', repository: repo, title: 'Другой проект', severity: 'MINOR', reporter: 'owner', defects: rows});
    assert.equal(other.number, '0001', 'a new project restarts its own numbering');
    assert.equal(nextNumber(rows, project), '0006');
  });

  await check('G04', 'the GitHub document is byte stable and survives a real git commit', () => {
    const {base} = lifecycle();
    const first = exportForGitHub([base], project);
    const second = exportForGitHub([base], project);
    assert.equal(first.content, second.content);
    assert.match(first.path, /^ohcc\/defects\/task-1\.json$/);
    const dir = mkdtempSync(join(tmpdir(), 'ohcc-defects-'));
    try {
      execFileSync('git', ['init', '-q'], {cwd: dir});
      mkdirSync(dirname(join(dir, first.path)), {recursive: true});
      writeFileSync(join(dir, first.path), first.content);
      execFileSync('git', ['add', '.'], {cwd: dir});
      execFileSync('git', ['-c', 'user.name=qa', '-c', 'user.email=qa@local', 'commit', '-qm', 'defects'], {cwd: dir});
      const stored = execFileSync('git', ['show', 'HEAD:' + first.path], {cwd: dir}).toString();
      assert.equal(stored, first.content, 'the committed bytes equal the exported bytes');
      const listed = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {cwd: dir}).toString().trim();
      assert.equal(listed, first.path);
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });

  await check('G05', 'screenshots and files are kept with a hash and unsafe names are neutralised', () => {
    const d = createDefect({projectId: project, repository: repo, title: 'Скриншот', severity: 'MINOR', reporter: 'owner',
      attachments: [{name: '../../etc/passwd', size: 12, sha256: sha('a')}, {name: 'shot.png', size: 10, sha256: sha('b')}]});
    assert.equal(d.attachments[0].name, '.._.._etc_passwd');
    assert.equal(d.attachments[1].name, 'shot.png');
    assert.throws(() => createDefect({projectId: project, repository: repo, title: 'Без хеша', severity: 'MINOR', reporter: 'owner', attachments: [{name: 'x.png', size: 3}]}), /DEFECT_ATTACHMENT_INVALID/);
    assert.throws(() => createDefect({projectId: project, repository: repo, title: 'Пустой', severity: 'MINOR', reporter: 'owner', attachments: [{name: 'x.png', size: 0, sha256: sha('c')}]}), /DEFECT_ATTACHMENT_INVALID/);
  });

  await check('G06', 'a voice defect cannot exist without its attachment', () => {
    assert.throws(() => createDefect({projectId: project, repository: repo, title: 'Голос', severity: 'MAJOR', kind: 'VOICE', reporter: 'owner'}), /DEFECT_VOICE_TRANSCRIPT_REQUIRED/);
    const voice = createDefect({projectId: project, repository: repo, title: 'Голос', severity: 'MAJOR', kind: 'VOICE', reporter: 'owner', attachments: [{name: 'voice.ogg', size: 100, sha256: sha('d')}]});
    assert.equal(voice.kind, 'VOICE');
    assert.equal(voice.state, 'OPEN');
  });

  await check('G07', 'a selected defect is handed to the existing developer and nobody else', () => {
    const {base} = lifecycle();
    assert.throws(() => assignDefect(base, {}), /DEFECT_DEVELOPER_REQUIRED/);
    const assigned = assignDefect(base, {developer: 'owner-777'});
    assert.equal(assigned.developer, 'owner-777');
    assert.equal(assigned.state, 'ASSIGNED');
    assert.throws(() => assignDefect(assigned, {developer: 'other'}), /DEFECT_STATE_INVALID/);
  });

  await check('G08', 'a fix is not a closure: QA re-runs and a failure reopens the defect', () => {
    const {base, assigned, fixed} = lifecycle();
    assert.throws(() => verifyDefect(base, {result: 'PASS', evidence: 'x'}), /DEFECT_STATE_INVALID/);
    assert.throws(() => markFixed(assigned, {commit: 'short'}), /DEFECT_FIX_COMMIT_UNVERIFIED/);
    assert.throws(() => verifyDefect(fixed, {result: 'MAYBE', evidence: 'x'}), /DEFECT_QA_RESULT_INVALID/);
    assert.throws(() => verifyDefect(fixed, {result: 'PASS'}), /DEFECT_QA_EVIDENCE_REQUIRED/);
    const failed = verifyDefect(fixed, {result: 'FAIL', evidence: 'log'});
    assert.equal(failed.state, 'REOPENED');
    assert.equal(failed.fixCommit, null);
    const verified = verifyDefect(fixed, {result: 'PASS', evidence: 'log'});
    assert.equal(verified.state, 'VERIFIED');
  });

  await check('G09', 'inclusion in a build needs a verified fix, a commit and a version', () => {
    const {fixed} = lifecycle();
    assert.throws(() => includeInBuild(fixed, {buildSha: 'b'.repeat(40), version: '7.0.0'}), /DEFECT_STATE_INVALID/);
    const verified = verifyDefect(fixed, {result: 'PASS', evidence: 'log'});
    assert.throws(() => includeInBuild(verified, {buildSha: 'nope', version: '7.0.0'}), /DEFECT_BUILD_SHA_UNVERIFIED/);
    assert.throws(() => includeInBuild(verified, {buildSha: 'b'.repeat(40), version: 'v7'}), /DEFECT_VERSION_UNVERIFIED/);
    assert.throws(() => includeInBuild(verified, {buildSha: 'b'.repeat(40), version: '7.0.0'}), /DEFECT_BUILD_ANCESTRY_UNVERIFIED/);
    assert.equal(includeInBuild(verified, {buildSha: 'a'.repeat(40), version: '7.0.0'}).state, 'IN_BUILD');
    const built = includeInBuild(verified, {buildSha: 'b'.repeat(40), version: '7.0.0', ancestryVerified: true});
    assert.equal(built.state, 'IN_BUILD');
    assert.equal(built.build.version, '7.0.0');
  });

  await check('G10', 'closing and reopening keep the whole history with reasons', () => {
    const {fixed} = lifecycle();
    const built = includeInBuild(verifyDefect(fixed, {result: 'PASS', evidence: 'log'}), {buildSha: 'b'.repeat(40), version: '7.0.0', ancestryVerified: true});
    assert.throws(() => closeDefect(built), /DEFECT_CLOSE_REASON_REQUIRED/);
    assert.throws(() => closeDefect(built, {reason: "   "}), /DEFECT_CLOSE_REASON_REQUIRED/);
    const closed = closeDefect(built,{reason: "Принято владельцем"});
    assert.equal(closed.state, 'CLOSED');
    assert.throws(() => reopenDefect(closed, {}), /DEFECT_REOPEN_REASON_REQUIRED/);
    const reopened = reopenDefect(closed, {reason: 'Дефект вернулся'});
    assert.equal(reopened.state, 'REOPENED');
    assert.deepEqual(reopened.history.map(h => h.state), ['OPEN', 'ASSIGNED', 'FIXED', 'VERIFIED', 'IN_BUILD', 'CLOSED', 'REOPENED']);
    assert.equal(reopened.reopenedReason, 'Дефект вернулся');
    assert.equal(SEVERITIES.includes('MAJOR'), true);
  });

  await check('G02-pages', 'every project gets its own registry page with its own counts and history reasons', () => {
    const first = createDefect({projectId: 'task-1', repository: repo, title: 'Первый дефект', severity: 'MAJOR', reporter: 'owner', at: '2026-12-29T10:00:00Z'});
    const second = createDefect({projectId: 'task-1', repository: repo, title: 'Второй дефект', severity: 'MINOR', reporter: 'owner', defects: [first], at: '2026-12-29T10:01:00Z'});
    const other = createDefect({projectId: 'task-2', repository: 'other/repo', title: 'Чужой дефект', severity: 'MINOR', reporter: 'owner'});
    const closed = closeDefect(includeInBuild(verifyDefect(markFixed(assignDefect(second, {developer: 'owner-777'}), {commit: 'c'.repeat(40)}), {result: 'PASS', evidence: 'qa.log'}), {buildSha: 'b'.repeat(40), version: '7.0.0', ancestryVerified: true}), {reason: 'Проверено владельцем'});
    const rows = [first, closed, other];
    const page = registryPage(rows, 'task-1');
    assert.equal(page.total, 2, 'the page only counts its own project');
    assert.equal(page.open, 1);
    assert.equal(page.newest, '0002');
    assert.equal(page.byState.CLOSED, 1);
    assert.equal(page.closings, 1);
    assert.equal(page.reasons[0].reason, 'Проверено владельцем');
    const summary = registrySummary(rows);
    assert.deepEqual(summary.map(r => r.projectId), ['task-1', 'task-2'], 'the shared section lists every registry');
    assert.equal(summary[0].total, 2);
    assert.equal(summary[1].newest, '0001');
  });

  await check('G03-big', 'numbering stays unique and readable after 9999 and refuses a taken number', () => {
    assert.equal(formatNumber(9999), '9999');
    assert.equal(formatNumber(10000), '10000', 'five digits are not truncated');
    assert.equal(formatNumber(100001), '100001');
    let rows = [];
    for (const n of [9998, 9999, 10000]) {
      rows.push(createDefect({projectId: 'task-big', repository: repo, title: 'Дефект ' + n, severity: 'MINOR', reporter: 'owner', defects: rows, number: n}));
    }
    assert.deepEqual(rows.map(d => d.number), ['9998', '9999', '10000']);
    assert.equal(nextNumber(rows, 'task-big'), '10001');
    assert.deepEqual(projectRegistry(rows, 'task-big').map(d => d.number), ['10000', '9999', '9998'], 'the order is numeric, not lexicographic');
    assert.throws(() => createDefect({projectId: 'task-big', repository: repo, title: 'Дубль', severity: 'MINOR', reporter: 'owner', defects: rows, number: 9999}), /DEFECT_NUMBER_TAKEN/);
    assert.throws(() => formatNumber(0), /DEFECT_NUMBER_INVALID/);
  });

  await check('G10-reasons', 'closing and reopening each keep their own reason in the stored history', () => {
    const {fixed} = lifecycle();
    const built = includeInBuild(verifyDefect(fixed, {result: 'PASS', evidence: 'log'}), {buildSha: 'b'.repeat(40), version: '7.0.0', ancestryVerified: true});
    const closed = closeDefect(built, {reason: 'Сборка принята', at: '2026-12-29T11:00:00Z'});
    assert.equal(closed.closeReason, 'Сборка принята');
    assert.deepEqual(closed.history.at(-1), {state: 'CLOSED', at: '2026-12-29T11:00:00Z', by: null, reason: 'Сборка принята'});
    const reopened = reopenDefect(closed, {reason: 'Вернулся на проде', at: '2026-12-29T12:00:00Z'});
    assert.equal(reopened.history.at(-1).state, 'REOPENED');
    assert.equal(reopened.history.at(-1).reason, 'Вернулся на проде');
    assert.equal(reopened.reopenedAt, '2026-12-29T12:00:00Z');
    assert.equal(reopened.build, null, 'a reopened defect is no longer in a build');
    assert.equal(reopened.history.filter(h => h.state === 'CLOSED')[0].reason, 'Сборка принята', 'the earlier closing reason survives');
    assert.throws(() => closeDefect(reopened, {reason: 'x'}), /DEFECT_STATE_INVALID/);
  });

  await check('G11', 'the shipped install script survives real PostgreSQL 17 with a unique number and a state check', () => {
    const base = {PGHOST: '127.0.0.1', PGPORT: '55432', PGUSER: 'openhands'};
    const admin = (args) => execFileSync('psql', args, {env: {...process.env, ...base, PGDATABASE: 'postgres'}, stdio: 'pipe'}).toString();
    const env = {...base, PGDATABASE: 'ohcc_defects'};
    const run = (args) => execFileSync('psql', args, {env: {...process.env, ...env}, stdio: 'pipe'}).toString();
    admin(['-q', '-c', 'drop database if exists ohcc_defects']);
    admin(['-q', '-c', 'create database ohcc_defects']);
    run(['-v', 'ON_ERROR_STOP=1', '-q', '-c', 'drop table if exists ohcc_v7_defects']);
    run(['-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/ohcc-v7-defects.sql']);
    run(['-v', 'ON_ERROR_STOP=1', '-q', '-c', `
insert into ohcc_v7_defects(project_id, number, state, payload) values
 ('task-1','0001','OPEN','{"state":"OPEN","title":"one"}'),
 ('task-1','0002','ASSIGNED','{"state":"ASSIGNED","title":"two"}'),
 ('task-2','0001','OPEN','{"state":"OPEN","title":"other"}' )`]);
    const counts = run(['-tAc', 'select count(*) from ohcc_v7_defects']).trim();
    assert.equal(counts, '3');

    const refuses = (sql, pattern) => {
      let text = '';
      try { run(['-v', 'ON_ERROR_STOP=1', '-q', '-c', sql]); } catch (e) { text = String(e.stderr ?? e.message); }
      assert.match(text, pattern);
    };
    refuses("insert into ohcc_v7_defects(project_id,number,state,payload) values('task-1','0001','OPEN','{\"state\":\"OPEN\"}')", /duplicate key|повторяющееся значение/i);
    refuses("insert into ohcc_v7_defects(project_id,number,state,payload) values('task-3','0001','OPEN','{\"state\":\"CLOSED\"}')", /ohcc_v7_defects_state_matches_payload|check constraint/i);
    refuses("insert into ohcc_v7_defects(project_id,number,state,payload) values('task-3','abc','OPEN','{\"state\":\"OPEN\"}')", /ohcc_v7_defects_number_check|check constraint/i);
    assert.equal(run(['-tAc', 'select count(*) from ohcc_v7_defects']).trim(), '3', 'nothing invalid was stored');
    run(['-q', '-c', 'drop table ohcc_v7_defects']);
    admin(['-q', '-c', 'drop database if exists ohcc_defects']);
  });

  const canonical = ids.filter(x => ['G01','G02','G03','G04','G05','G06','G07','G08','G09','G10'].includes(x));
  console.log(JSON.stringify({criteria: canonical.length, ids: canonical}));
} finally {
  // nothing outside the sandbox was touched
}
