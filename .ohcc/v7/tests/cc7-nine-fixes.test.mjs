// CC7: positive and negative coverage for the nine independent fixes, real ZIP extraction
// with CRC32/SHA256, limits and safe paths, server Git ancestry, and the branch identity
// split in the Telegram report. Everything here runs the real modules; nothing is stubbed
// except the GitHub reader, which is a function parameter by design.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {ghFetch, isAuthBlock} from './github-read.mjs';
import {join} from 'node:path';

const ids = [];
const check = async (id, name, fn) => { await fn(); ids.push(id); console.log('PASS', id, name); };
const dir = mkdtempSync(join(tmpdir(), 'cc7-fixes-'));
const zip = (name, source) => {
  const target = join(dir, name);
  execFileSync('python3', ['-c', source], {stdio: 'pipe'});
  return new Uint8Array(readFileSync(target));
};
const py = (body) => `import zipfile, json\n${body}`;

try {
  // ---------------------------------------------------------------- nine fixes: positives
  const {evaluateBinding} = await import('../../../supabase/functions/openhands-control-center/v7/binding.mjs');
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/report-ru.json', import.meta.url), 'utf8'));
  const bound = () => evaluateBinding({
    project: fixture.project,
    report: fixture.report,
    plan: {hash: fixture.verification.planHash, approved: true, stages: ['engineering']},
    build: {repository: fixture.project.repository, version: 'v7.1', versionVerified: true, commit: fixture.report.testedCommit, commitVerified: true,
      qa: {repository: fixture.project.repository, commit: fixture.report.testedCommit, stageCriteria: ['F1'], reviews: [{id: 'F1', status: 'PASS', digest: 'b'.repeat(64), digestVerified: true}]}},
  });
  await check('QA-001P', 'a fully bound report is still verified after the session rule tightened', () => {
    assert.equal(bound().state, 'VERIFIED');
    assert.equal(evaluateBinding({project: fixture.project, report: fixture.report, plan: {hash: fixture.verification.planHash, approved: true, stages: ['engineering']}}).state, 'UNVERIFIED');
    assert.equal(evaluateBinding({project: {...fixture.project, repository: ''}, report: fixture.report, plan: {hash: fixture.verification.planHash, approved: true, stages: ['engineering']}}).reasons.some(x => x.code === 'SESSION_MISSING'), true);
  });

  const {TEAMS, DIRECTIONS, admission} = await import('../../../supabase/functions/openhands-control-center/v7/teams.mjs');
  await check('QA-002P', 'the real package is admitted and every substitution is refused', () => {
    assert.equal(admission({standard: {ok: true}, design: {approved: true}, control: {ok: true}}).ok, true);
    assert.deepEqual(admission({standard: {ok: true}, design: {approved: true}, control: {ok: true}, teams: TEAMS.slice(1)}).problems.includes('TEAMS_COUNT'), true);
    assert.equal(admission({teams: null}).problems.includes('PACKAGE_INVALID'), true);
    assert.equal(admission({directions: DIRECTIONS.map(d => ({...d, team: 'nope'}))}).ok, false);
  });

  const {costState, quotaState} = await import('../../../supabase/functions/openhands-control-center/v7/diagnostics.mjs');
  await check('QA-007P', 'a confirmed amount is reported and every unusable value stays unobserved', () => {
    assert.deepEqual([costState({apiConfirmed: true, amount: 12.5}).state, costState({apiConfirmed: true, amount: 12.5}).eur], ['CONFIRMED', 12.5]);
    for (const patch of [{apiConfirmed: true, amount: NaN}, {apiConfirmed: true, amount: Infinity}, {apiConfirmed: 'true', amount: 1}, {apiConfirmed: true, amount: -0.01}, {apiConfirmed: true, amount: '5'}]) assert.equal(costState(patch).state, 'NOT_OBSERVABLE');
    assert.equal(quotaState(0).state, 'OBSERVED');
    for (const value of [null, undefined, '5', NaN, -1, Infinity, {}]) assert.equal(quotaState(value).state, 'UNOBSERVED');
  });

  const {includeInBuild} = await import('../../../supabase/functions/openhands-control-center/v7/defects.mjs');
  const fix = 'a'.repeat(40), other = 'b'.repeat(40);
  const verifiedDefect = () => ({state: 'VERIFIED', fixCommit: fix, history: []});
  await check('QA-004P', 'a build is accepted only from the fix commit or from a server-proven descendant', () => {
    assert.equal(includeInBuild(verifiedDefect(), {buildSha: fix, version: '7.0.1'}).state, 'IN_BUILD');
    assert.equal(includeInBuild(verifiedDefect(), {buildSha: other, version: '7.0.1', ancestryVerified: true}).state, 'IN_BUILD');
    for (const bad of [
      () => includeInBuild(verifiedDefect(), {buildSha: other, version: '7.0.1'}),
      () => includeInBuild(verifiedDefect(), {buildSha: other, version: '7.0.1', ancestryVerified: 'yes'}),
      () => includeInBuild(verifiedDefect(), {buildSha: 'x'.repeat(40), version: '7.0.1', ancestryVerified: true}),
      () => includeInBuild(verifiedDefect(), {buildSha: fix, version: 'v7'}),
      () => includeInBuild({state: 'FIXED', fixCommit: fix, history: []}, {buildSha: fix, version: '7.0.1'}),
    ]) assert.throws(bad);
  });

  const {telegramDelivery, listArchive, extractArchive, verifyArchive, buildEntry, crc32} = await import('../../../supabase/functions/openhands-control-center/v7/builds.mjs');
  await check('QA-005P', 'Telegram accepts only a real checksum and a confirmed recipient', () => {
    assert.equal(telegramDelivery({recipientAuthorized: true, entry: {sha256: 'c'.repeat(64), file: 'a.zip'}}).state, 'READY');
    for (const entry of [{}, {sha256: 'C'.repeat(64)}, {sha256: 'c'.repeat(63)}, {sha256: 'z'.repeat(64)}]) assert.equal(telegramDelivery({recipientAuthorized: true, entry}).state, 'BLOCKED');
    assert.equal(telegramDelivery({recipientAuthorized: false, entry: {sha256: 'c'.repeat(64)}}).code, 'RECIPIENT_UNCONFIRMED');
  });

  // ---------------------------------------------------------------- real ZIP extraction
  const files = {'index.html': '<html>ohcc</html>', 'supabase/functions/openhands-control-center/index.ts': 'export {}', 'QA-REPORT.md': '# QA'};
  const payload = py(`z = zipfile.ZipFile(${JSON.stringify(join(dir, 'real.zip'))}, 'w', zipfile.ZIP_DEFLATED)\n${Object.entries(files).map(([n, d]) => `z.writestr(${JSON.stringify(n)}, ${JSON.stringify(d)})`).join('\n')}\nz.close()`);
  const real = zip('real.zip', payload);
  const expected = Object.fromEntries(Object.entries(files).map(([n, d]) => [n, createHash('sha256').update(d).digest('hex')]));
  await check('QA-006P', 'a real deflated archive unpacks with per-file CRC32 and SHA256', async () => {
    const listed = listArchive(real);
    assert.deepEqual(listed.names.sort(), Object.keys(files).sort());
    const archive = await extractArchive(real, {keepBytes: true});
    assert.equal(archive.files.length, 3);
    for (const file of archive.files) {
      assert.equal(file.sha256, expected[file.name]);
      assert.equal(file.size, Buffer.byteLength(files[file.name]));
      assert.equal(crc32(file.bytes), file.crc32);
      assert.equal(Buffer.from(file.bytes).toString(), files[file.name]);
    }
    assert.equal(archive.totalBytes, Object.values(files).reduce((n, d) => n + Buffer.byteLength(d), 0));
  });

  const stored = zip('stored.zip', py(`z = zipfile.ZipFile(${JSON.stringify(join(dir, 'stored.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('a.txt', 'plain')\nz.close()`));
  await check('QA-012', 'a stored archive is unpacked without decompression and a directory entry is skipped', async () => {
    const archive = await extractArchive(stored, {keepBytes: true});
    assert.equal(archive.files.length, 1);
    assert.equal(Buffer.from(archive.files[0].bytes).toString(), 'plain');
    const withDir = zip('dir.zip', py(`z = zipfile.ZipFile(${JSON.stringify(join(dir, 'dir.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('d/', '')\nz.writestr('d/a.txt', 'x')\nz.close()`));
    assert.deepEqual((await extractArchive(withDir)).files.map(f => f.name), ['d/a.txt']);
  });

  const hostile = async (name, body, pattern) => {
    const bytes = zip(name, py(body));
    await assert.rejects(() => extractArchive(bytes), pattern, name);
  };
  await check('QA-013', 'traversal, absolute and backslash names are refused before any write', async () => {
    await hostile('trav.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'trav.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('../evil.txt', 'x')\nz.close()`, /ARCHIVE_PATH/);
    await hostile('abs.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'abs.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('/etc/evil.txt', 'x')\nz.close()`, /ARCHIVE_PATH/);
    await hostile('bs.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'bs.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('a\\\\b.txt', 'x')\nz.close()`, /ARCHIVE_PATH/);
    await hostile('dot.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'dot.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('./a.txt', 'x')\nz.close()`, /ARCHIVE_PATH/);
  });

  await check('QA-014', 'duplicates, encrypted flags and unsupported methods are refused', async () => {
    await hostile('dup.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'dup.zip'))}, 'w', zipfile.ZIP_STORED)\nz.writestr('a.txt', '1')\nz.writestr('a.txt', '2')\nz.close()`, /ARCHIVE_DUPLICATE/);
    await hostile('bz.zip', `z = zipfile.ZipFile(${JSON.stringify(join(dir, 'bz.zip'))}, 'w', zipfile.ZIP_BZIP2)\nz.writestr('a.txt', 'x' * 100)\nz.close()`, /ARCHIVE_METHOD_UNSUPPORTED/);
    const plain = join(dir, 'enc.zip');
    zip('enc.zip', py(`z = zipfile.ZipFile(${JSON.stringify(plain)}, 'w', zipfile.ZIP_STORED)\nz.writestr('a.txt', 'x')\nz.close()`));
    execFileSync('python3', ['-c', `
import struct
p = ${JSON.stringify(plain)}
b = bytearray(open(p, 'rb').read())
i = b.find(b'PK\\x01\\x02')
struct.pack_into('<H', b, i + 8, struct.unpack_from('<H', b, i + 8)[0] | 1)
struct.pack_into('<H', b, 6, struct.unpack_from('<H', b, 6)[0] | 1)
open(p, 'wb').write(bytes(b))
`], {stdio: 'pipe'});
    await assert.rejects(() => extractArchive(new Uint8Array(readFileSync(plain))), /ARCHIVE_ENCRYPTED/);
  });

  await check('QA-015', 'a wrong CRC32, a wrong length and a bomb ratio are refused', async () => {
    const good = join(dir, 'crc.zip');
    zip('crc.zip', py(`z = zipfile.ZipFile(${JSON.stringify(good)}, 'w', zipfile.ZIP_STORED)\nz.writestr('a.txt', 'hello world')\nz.close()`));
    execFileSync('python3', ['-c', `
p = ${JSON.stringify(good)}
b = bytearray(open(p, 'rb').read())
i = b.find(b'PK\\x01\\x02')
import struct
crc = struct.unpack_from('<I', b, i + 16)[0]
struct.pack_into('<I', b, i + 16, crc ^ 0xffffffff)
open(p, 'wb').write(bytes(b))
`], {stdio: 'pipe'});
    await assert.rejects(() => extractArchive(new Uint8Array(readFileSync(good))), /ARCHIVE_CRC/);

    const sized = join(dir, 'size.zip');
    zip('size.zip', py(`z = zipfile.ZipFile(${JSON.stringify(sized)}, 'w', zipfile.ZIP_STORED)\nz.writestr('a.txt', 'hello')\nz.close()`));
    execFileSync('python3', ['-c', `
import struct
p = ${JSON.stringify(sized)}
b = bytearray(open(p, 'rb').read())
i = b.find(b'PK\\x01\\x02')
struct.pack_into('<I', b, i + 24, 99)
open(p, 'wb').write(bytes(b))
`], {stdio: 'pipe'});
    await assert.rejects(() => extractArchive(new Uint8Array(readFileSync(sized))), /ARCHIVE_(SIZE|LIMIT)/);

    const bomb = zip('bomb.zip', py(`z = zipfile.ZipFile(${JSON.stringify(join(dir, 'bomb.zip'))}, 'w', zipfile.ZIP_DEFLATED)\nz.writestr('a.txt', 'a' * 200000)\nz.close()`));
    await assert.rejects(() => extractArchive(bomb), /ARCHIVE_LIMIT: ratio/);
    await assert.rejects(() => extractArchive(real, {maxEntryBytes: 4}), /ARCHIVE_LIMIT: entry/);
    await assert.rejects(() => extractArchive(real, {maxEntries: 1}), /ARCHIVE_LIMIT: entries/);
    await assert.rejects(() => extractArchive(real, {maxTotalBytes: 4}), /ARCHIVE_LIMIT: total/);
  });

  await check('QA-016', 'a manifest entry is re-verified file by file, and a swapped file is caught', async () => {
    const commit = 'd'.repeat(40);
    const entry = await buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0', head: commit});
    assert.equal(entry.ancestry, 'SAME_COMMIT');
    assert.deepEqual(await verifyArchive(entry, real).then(r => [r.ok, r.problems]), [true, []]);
    const swapped = Object.fromEntries(Object.entries(entry.fileHashes));
    swapped['QA-REPORT.md'] = 'e'.repeat(64);
    // Rewriting a per-file hash breaks the source identity first: that is the stronger check.
    const rewritten = await verifyArchive({...entry, fileHashes: swapped}, real);
    assert.equal(rewritten.ok, false);
    assert.deepEqual(rewritten.problems, ['source:7.0.0']);
    // Even with a self-consistent source digest the per-file loop still catches the swap.
    const names = Object.keys(swapped);
    const forged = createHash('sha256').update([entry.version, entry.testedCommit, ...names.map(n => n + ':' + swapped[n]).sort()].join('\n')).digest('hex');
    const bad = await verifyArchive({...entry, fileHashes: swapped, sourceSha256: forged}, real);
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.problems, ['entry:QA-REPORT.md']);
  });

  await check('QA-017', 'an archive must come from exactly the tested revision; no other head is accepted', async () => {
    const commit = 'd'.repeat(40), head = 'f'.repeat(40);
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0', head}), /BUILD_ANCESTRY_UNVERIFIED/);
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0', head, ancestryVerified: true}), /BUILD_ANCESTRY_UNVERIFIED/, 'a descendant is not the tested revision');
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0'}), /BUILD_HEAD_UNVERIFIED/);
    await assert.rejects(() => buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0', head: 'abc'}), /HEAD_UNVERIFIED/);
    const exact = await buildEntry({channel: 'TEST', bytes: real, testedCommit: commit, version: '7.0.0', head: commit});
    assert.equal(exact.ancestry, 'SAME_COMMIT');
  });

  const {includeVerifiedBuild} = await import('../../../supabase/functions/openhands-control-center/v7/defects.mjs');
  await check('QA-020', 'the handler path for a build refuses a foreign repository and an unproven descendant', async () => {
    const defect = {state: 'VERIFIED', repository: 'a/b', fixCommit: fix, qaEvidence: {suite: 'QA', at: '2026-12-29T00:00:00Z'}, history: []};
    const calls = [];
    const verify = async (repo, base, head) => { calls.push([repo, base, head]); return true; };
    assert.equal((await includeVerifiedBuild(defect, {repository: 'a/b', buildSha: fix, version: '7.0.1', verify})).state, 'IN_BUILD');
    assert.deepEqual(calls, [['a/b', fix, fix]], 'even the identical commit is confirmed with the provider');
    assert.equal((await includeVerifiedBuild(defect, {repository: 'a/b', buildSha: other, version: '7.0.1', verify})).state, 'IN_BUILD');
    assert.deepEqual(calls, [['a/b', fix, fix], ['a/b', fix, other]]);
    await assert.rejects(() => includeVerifiedBuild(defect, {repository: 'a/c', buildSha: other, version: '7.0.1', verify}), /ANCESTRY_UNVERIFIED/);
    await assert.rejects(() => includeVerifiedBuild(defect, {repository: 'a/b', buildSha: other, version: '7.0.1', verify: async () => false}), /ANCESTRY_UNVERIFIED/);
    await assert.rejects(() => includeVerifiedBuild(defect, {repository: 'a/b', buildSha: other, version: '7.0.1', verify: async () => { throw Error('offline'); }}), /offline/);
    await assert.rejects(() => includeVerifiedBuild(defect, {repository: 'a/b', buildSha: other, version: '7.0.1'}), /ANCESTRY_UNVERIFIED/);
    await assert.rejects(() => includeVerifiedBuild({...defect, qaEvidence: null}, {repository: 'a/b', buildSha: other, version: '7.0.1', verify}), /DEFECT_FIX_COMMIT_UNVERIFIED/);
    await assert.rejects(() => includeVerifiedBuild({...defect, state: 'FIXED'}, {repository: 'a/b', buildSha: other, version: '7.0.1', verify}), /DEFECT_FIX_COMMIT_UNVERIFIED/);
  });

  // ---------------------------------------------------------------- server Git ancestry
  const {verifyAncestry, verifyAncestryDetailed, provenBranches} = await import('../../../supabase/functions/openhands-control-center/v7/verify.mjs');
  const base = '1'.repeat(40), head = '2'.repeat(40);
  const reader = reply => async () => reply;
  await check('QA-010', 'ancestry is decided from the provider answer, never from the caller', async () => {
    assert.equal((await verifyAncestryDetailed('a/b', base, head, reader({base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: 3, status: 'ahead'}))).ok, true);
    assert.equal((await verifyAncestryDetailed('a/b', base, base, reader({base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: 0, status: 'identical'}))).code, 'IDENTICAL');
    for (const [reply, code] of [
      [{base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 2, ahead_by: 1, status: 'diverged'}, 'NOT_ANCESTOR'],
      [{base_commit: {sha: head}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: 1, status: 'ahead'}, 'NOT_ANCESTOR'],
      [{base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: 0, status: 'ahead'}, 'STATUS_UNEXPECTED'],
      [{base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: 0, status: 'identical'}, 'STATUS_UNEXPECTED'],
    ]) assert.equal((await verifyAncestryDetailed('a/b', base, head, reader(reply))).code, code);
    assert.equal((await verifyAncestryDetailed('a/b', base, head, async () => { throw Error('offline'); })).code, 'PROVIDER_UNAVAILABLE');
    assert.equal(await verifyAncestry('not a repo', base, head, reader({})), false);
    assert.equal(await verifyAncestry('a/b', 'short', head, reader({})), false);
    assert.equal(await verifyAncestry('a/b', base, head, null), false);
  });

  await check('QA-011', 'the proven branch list comes only from the provider and drops other commits', async () => {
    assert.deepEqual(await provenBranches('a/b', base, reader([{name: 'dev', commit: {sha: base}}, {name: 'dev', commit: {sha: base}}, {name: 'old', commit: {sha: head}}])), ['dev']);
    assert.deepEqual(await provenBranches('a/b', base, reader(null)), []);
    assert.deepEqual(await provenBranches('a/b', base, async () => { throw Error('offline'); }), []);
  });

  // ---------------------------------------------------------------- branch identity in reports
  const {branchIdentity, stopReport, reportLines, renderStopReport} = await import('../../../supabase/functions/openhands-control-center/v7/reports.mjs');
  await check('QA-018', 'the claimed branch and the proven branch are compared, never substituted', () => {
    assert.equal(branchIdentity({claimed: 'dev', proven: ['dev']}).state, 'OK');
    assert.equal(branchIdentity({claimed: 'dev', proven: ['other']}).state, 'NOT_EQUAL');
    assert.equal(branchIdentity({claimed: 'dev', proven: []}).state, 'NO_DATA');
    assert.equal(branchIdentity({claimed: null, proven: ['dev']}).state, 'NO_CLAIM');
    const report = stopReport({project: {...fixture.project, branch: 'claimed-branch'}, report: fixture.report, branchProven: ['proven-branch']});
    assert.equal(report.branch, 'claimed-branch');
    assert.deepEqual(report.branchProven, ['proven-branch']);
    assert.equal(report.branchState, 'NOT_EQUAL');
    const lines = Object.fromEntries(reportLines(report).map(l => [l.key, l.value]));
    assert.equal(lines.branch, 'claimed-branch');
    assert.equal(lines.branchProven, 'proven-branch');
    const text = renderStopReport(report);
    assert.ok(text.includes('Ветка (заявлена OpenHands): claimed-branch'));
    assert.ok(text.includes('Ветка (доказана GitHub): proven-branch'));
    assert.ok(text.includes('не совпадает'));
    const unproven = renderStopReport(stopReport({project: fixture.project, report: fixture.report}));
    assert.ok(unproven.includes('Ветка (доказана GitHub): не доказана'));
  });

  // ---------------------------------------------------------------- real provider, read only
  const token = process.env.GITHUB_TOKEN || '';
  const repo = 'tctrust24/OPENHANDS-CONTROL-CENTER';
  if (token) {
    const read = async (repository, path) => {
      const r = await ghFetch('https://api.github.com/repos/' + repository + path, {token, headers: {'X-GitHub-Api-Version': '2022-11-28'}});
      if (!r.ok) throw Error('GitHub HTTP ' + r.status);
      return r.json();
    };
    let realOk = false, realReason = '';
    try {
      const baseSha = (await read(repo, '/commits/main')).sha;
      const headSha = (await read(repo, '/commits/cc7-independent-engineering')).sha;
      const ahead = await verifyAncestryDetailed(repo, baseSha, headSha, read);
      const backward = await verifyAncestryDetailed(repo, headSha, baseSha, read);
      const proven = await provenBranches(repo, headSha, read);
      realOk = ahead.ok === true && ahead.code === 'ANCESTOR' && backward.ok === false && backward.code === 'NOT_ANCESTOR' && proven.includes('cc7-independent-engineering');
      realReason = ahead.code + '/' + backward.code + '/proven=' + proven.join(',');
    } catch (error) { realReason = String(error.message ?? error).slice(0, 120); }
    if (/GitHub HTTP (401|403)/.test(realReason)) {
      console.log('BLOCKED QA-019 real GitHub refused the read: ' + realReason);
    } else await check('QA-019', 'the real GitHub API confirms a true ancestry, refuses the reverse and names the proven branch (' + realReason + ')', () => { assert.equal(realOk, true); });
  } else {
    console.log('NOT_RUN QA-019 no GitHub token in this sandbox');
  }
  console.log(JSON.stringify({criteria: ids.length, ids}));
} finally {
  rmSync(dir, {recursive: true, force: true});
}
