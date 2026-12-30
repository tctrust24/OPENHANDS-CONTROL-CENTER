// G02/G03/G07/G08/G09/G10 through the real handler over real HTTP, real PostgREST and real
// PostgreSQL: a defect is created, handed to the existing developer, fixed, verified, included in
// a real build archive and closed/reopened, and every state is read back from the database.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {buildEntry} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';

const target = 'https://ebhvdcncwxymbonwonzh.supabase.co';
let root = 'http://127.0.0.1:0';
const local = 'http://127.0.0.1:8000';
const bot = 'synthetic-bot';
const repo = 'tctrust24/Test';
const fixCommit = 'c'.repeat(40);
const buildCommit = 'e'.repeat(40);
const pgport = Deno.env.get('PGPORT') || '55432';
const pgdb = Deno.env.get('OHCC_QA_DB') || 'ohcc_int';

const env = {
  SUPABASE_URL: target, TELEGRAM_BOT_TOKEN: bot, TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-oh',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-db', OHCC_V7_DEFECTS_ENABLED: 'true',
  OHCC_WRITE_DISABLED: 'false',
};
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);

// Deno 2.9 cannot spawn through node:child_process here, so every child runs via Deno.Command
// with an explicit, minimal environment and an absolute path.
const PATH = Deno.env.get('PATH') || '/usr/local/bin:/usr/bin:/bin';
const HOME = Deno.env.get('HOME') || '/tmp';
function which(name) {
  for (const dir of PATH.split(':')) {
    const candidate = join(dir, name);
    try { statSync(candidate); return candidate; } catch { /* keep looking */ }
  }
  throw Error('command not found: ' + name);
}
async function run(name, args) {
  const out = await new Deno.Command(which(name), {args, stdout: 'piped', stderr: 'piped', clearEnv: true,
    env: {PATH, HOME, LC_ALL: 'C.UTF-8'}}).output();
  return {code: out.code, stdout: new TextDecoder().decode(out.stdout), stderr: new TextDecoder().decode(out.stderr)};
}
async function psql(sql, database = pgdb) {
  const r = await run('psql', ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', database, '-v', 'ON_ERROR_STOP=1', '-tAc', sql]);
  if (r.code !== 0) throw Object.assign(Error('psql failed: ' + r.stderr.trim()), {stderr: r.stderr});
  return r.stdout.trim();
}

// Real archive bytes, real sha256/crc32/file hashes: the manifest the handler compares against.
const dir = mkdtempSync(join(tmpdir(), 'ohcc-g09-db-'));
function makeZip(name, files) {
  const src = join(dir, 'src-' + name);
  for (const [path, content] of Object.entries(files)) {
    const file = join(src, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, content);
  }
  const out = join(dir, 'out-' + name);
  const py = `
import zipfile, os, sys
root, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for base, _, names in os.walk(root):
        for n in sorted(names):
            full = os.path.join(base, n)
            z.write(full, os.path.relpath(full, root))
`;
  return {py, src, out};
}
const zipsrc = makeZip('ohcc-test.zip', {
  'index.html': '<html><body>control center</body></html>',
  'supabase/functions/openhands-control-center/index.ts': 'export default {fetch(){}}',
  'QA-REPORT.md': '# QA\n51 шагов, 0 падений\n',
});
let bytes;
{
  const r = await run('python3', ['-c', zipsrc.py, zipsrc.src, zipsrc.out]);
  if (r.code !== 0) throw Error('zip build failed: ' + r.stderr.slice(0, 300));
  bytes = new Uint8Array(readFileSync(zipsrc.out));
}
const entry = await buildEntry({channel: 'TEST', bytes, testedCommit: buildCommit, version: '7.0.0', head: buildCommit, qaReport: 'QA-REPORT.md'});
const manifest = {schema: 'ohcc.builds.v1', entries: [entry]};
const b64 = data => Buffer.from(data).toString('base64');

const ghFiles = {
  '.ohcc/builds.json': b64(JSON.stringify(manifest)),
  'builds/ohcc-test.zip': b64(bytes),
};
let compare = 'identical';
const upstreamFetch = globalThis.fetch.bind(globalThis);
const response = x => Response.json(x);
const json = x => ({...x, contentType: 'application/json'});
globalThis.fetch = async (input, opts = {}) => {
  const u = new URL(input);
  if (u.origin === local) return upstreamFetch(input, opts);
  if (u.hostname === 'api.github.com' && opts.method !== 'POST') {
    const path = decodeURIComponent(u.pathname.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, ''));
    if (u.pathname.includes('/contents/') && ghFiles[path] !== undefined) {
      return response({type: 'file', encoding: 'base64', size: atob(ghFiles[path]).length, content: ghFiles[path], sha: 'f'.repeat(40)});
    }
    if (u.pathname.includes('/compare/')) {
      const [base, head] = u.pathname.split('/compare/')[1].split('...');
      if (compare === 'behind') return response({status: 'behind', base_commit: {sha: head}, merge_base_commit: {sha: head}, behind_by: 1, ahead_by: 0});
      return response({status: base === head ? 'identical' : 'ahead', base_commit: {sha: base}, merge_base_commit: {sha: base}, behind_by: 0, ahead_by: base === head ? 0 : 1});
    }
    return Response.json({}, {status: 404});
  }
  if (u.origin === target && u.pathname.startsWith('/rest/v1/')) {
    const headers = new Headers(opts.headers);
    headers.delete('authorization');
    headers.delete('apikey');
    return upstreamFetch(root + u.pathname.slice('/rest/v1'.length) + u.search, {...opts, headers});
  }
  throw Error('Forbidden upstream: ' + (opts.method || 'GET') + ' ' + u.hostname + u.pathname);
};

const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

function signed() {
  const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({id: 123})});
  const secret = createHmac('sha256', 'WebAppData').update(bot).digest();
  p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return p.toString();
}
async function call(action, data = {}) {
  const r = await upstreamFetch(local + '/functions/v1/openhands-control-center', {
    method: 'POST', body: JSON.stringify({initData: signed(), action, id: 'a'.repeat(32), ...data}),
  });
  return {status: r.status, ...(await r.json())};
}

let restPid = 0;
async function freePort() {
  const listener = Deno.listen({hostname: '127.0.0.1', port: 0});
  const port = listener.addr.port;
  listener.close();
  return port;
}

let count = 0;
async function check(id, name, fn) {
  await fn();
  count++;
  console.log('PASS', id, name);
}

await psql('create schema if not exists public', 'postgres');
{
  const r = await run('psql', ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', pgdb, '-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/ohcc-v7-defects.sql']);
  if (r.code !== 0) throw Error('schema load failed: ' + r.stderr.slice(0, 300));
}
await psql('grant usage on schema public to service_role');
await psql('grant all on ohcc_v7_defects to service_role');
await psql("notify pgrst, 'reload schema'");
await psql('delete from ohcc_v7_defects');

try {
// The suite owns its PostgREST instance: a shared one can point at another database and answer
// 404 for a table that lives here, which would look like a handler fault.
const restPort = await freePort();
root = 'http://127.0.0.1:' + restPort;
const rest = new Deno.Command(which('postgrest'), {
  clearEnv: true, stdout: 'null', stderr: 'null',
  env: {PATH, HOME, PGRST_DB_URI: `postgresql://openhands@127.0.0.1:${pgport}/${pgdb}`, PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_ANON_ROLE: 'service_role', PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(restPort)},
}).spawn();
restPid = rest.pid;
let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
  const r = await upstreamFetch(root + '/ohcc_v7_defects?select=number&limit=1').catch(() => null);
  ready = r !== null && r.status === 200;
  if (!ready) await new Promise(r => setTimeout(r, 250));
}
if (!ready) throw Error('PostgREST не отдаёт ohcc_v7_defects на порту ' + restPort);

await check('G02', 'the defect registry answers over real HTTP for one project only', async () => {
    const empty = await call('v7_defects', {projectKey: repo, op: 'list'});
    assert.equal(empty.status, 200, JSON.stringify(empty));
    assert.deepEqual(empty.defects, []);
    assert.equal(await psql("select count(*) from ohcc_v7_defects"), '0');
  });

  await check('G03', 'numbers are per project, monotonic and stored in PostgreSQL', async () => {
    const first = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'TEXT', reporter: 'owner'});
    assert.equal(first.status, 200, JSON.stringify(first));
    assert.equal(first.defect.number, '0001');
    assert.equal(first.defect.state, 'OPEN');
    const other = await call('v7_defects', {projectKey: 'tctrust24/Other', op: 'create', title: 'Другой проект', severity: 'MINOR', reporter: 'owner'});
    assert.equal(other.defect.number, '0001', 'each project has its own counter');
    const second = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Второй дефект', severity: 'MINOR', reporter: 'owner'});
    assert.equal(second.defect.number, '0002');
    assert.equal(await psql("select count(*) from ohcc_v7_defects where project_id='" + repo + "'"), '2');
    assert.equal(await psql("select state from ohcc_v7_defects where project_id='" + repo + "' and number='0002'"), 'OPEN');
  });

  await check('G05', 'an attachment is kept with its hash and a voice defect without a transcript is refused', async () => {
    const shot = 'a'.repeat(64);
    const withFile = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Скриншот с ошибкой', severity: 'MINOR', kind: 'VISUAL', reporter: 'owner',
      attachments: [{name: 'screen.png', size: 1024, sha256: shot}]});
    assert.equal(withFile.status, 200, JSON.stringify(withFile));
    assert.equal(await psql("select payload->'attachments'->0->>'sha256' from ohcc_v7_defects where number='" + withFile.defect.number + "'"), shot);
    const voice = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Голосовой дефект', severity: 'MINOR', kind: 'VOICE', reporter: 'owner'});
    assert.equal(voice.status, 400);
    assert.equal(await psql("select count(*) from ohcc_v7_defects where number='0004'"), '0');
  });

  await check('G07', 'the defect is handed to the named existing developer and a second assignment is refused', async () => {
    const handed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'owner-777'});
    assert.equal(handed.status, 200, JSON.stringify(handed));
    assert.equal(handed.defect.state, 'ASSIGNED');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'ASSIGNED');
    assert.equal(await psql("select payload->>'developer' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'owner-777');
    const again = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'other'});
    assert.equal(again.status, 400);
    assert.equal(await psql("select payload->>'developer' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'owner-777');
  });

  await check('G08', 'a fix is a claim only: QA needs evidence and a FAIL reopens the stored defect', async () => {
    const early = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'PASS', evidence: 'log'});
    assert.equal(early.status, 400, 'a verification before a fix is refused');
    const short = await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: 'short'});
    assert.equal(short.status, 400);
    const fixed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: fixCommit});
    assert.equal(fixed.status, 200, JSON.stringify(fixed));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'FIXED');
    const noEvidence = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'PASS'});
    assert.equal(noEvidence.status, 400);
    const failed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'FAIL', evidence: 'qa.log'});
    assert.equal(failed.defect.state, 'REOPENED');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'REOPENED');
    assert.equal(await psql("select payload->>'fixCommit' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '');
    const reassigned = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'owner-777'});
    assert.equal(reassigned.status, 200);
    await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: fixCommit});
    const verified = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'PASS', evidence: 'qa.log'});
    assert.equal(verified.defect.state, 'VERIFIED');
  });

  await check('G09', 'inclusion in a build needs the real archive and the state is stored as IN_BUILD in PostgreSQL', async () => {
    const unproven = await call('v7_defects', {projectKey: repo, number: '0002', op: 'build', buildSha: buildCommit, version: '7.0.0'});
    assert.equal(unproven.status, 400, 'a defect that was never verified cannot enter a build');
    const badVersion = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', buildSha: buildCommit, version: 'v7'});
    assert.equal(badVersion.status, 400);
    compare = 'behind';
    const foreign = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', buildSha: buildCommit, version: '7.0.0'});
    assert.equal(foreign.status, 400, 'a build that does not contain the fix is refused');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'VERIFIED');
    compare = 'identical';
    const included = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', buildSha: buildCommit, version: '7.0.0'});
    assert.equal(included.status, 200, JSON.stringify(included));
    assert.equal(included.defect.state, 'IN_BUILD');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'IN_BUILD');
    assert.equal(await psql("select payload->'build'->>'buildSha' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), buildCommit);
    assert.equal(await psql("select payload->'build'->>'version' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '7.0.0');
    assert.equal(await psql("select payload->'history'->-1->>'state' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'IN_BUILD');
  });

  await check('G10', 'closing and reopening keep every state in the stored history', async () => {
    const reopenedNoReason = await call('v7_defects', {projectKey: repo, number: '0001', op: 'reopen'});
    assert.equal(reopenedNoReason.status, 400);
    const closed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'close'});
    assert.equal(closed.status, 200, JSON.stringify(closed));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'CLOSED');
    const reopened = await call('v7_defects', {projectKey: repo, number: '0001', op: 'reopen', reason: 'Дефект вернулся'});
    assert.equal(reopened.status, 200, JSON.stringify(reopened));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'REOPENED');
    const states = await psql("select string_agg(x->>'state', ',' order by ord) from ohcc_v7_defects, jsonb_array_elements(payload->'history') with ordinality as t(x, ord) where number='0001' and project_id='" + repo + "'");
    assert.equal(states, 'OPEN,ASSIGNED,FIXED,REOPENED,ASSIGNED,FIXED,VERIFIED,IN_BUILD,CLOSED,REOPENED');
    assert.equal(await psql("select payload->>'reopenedReason' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'Дефект вернулся');
    assert.equal(await psql("select payload->>'build' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '');
  });

  await check('G09-db-guard', 'the database itself refuses a row whose state disagrees with its payload', async () => {
    let refused = false;
    try {
      await psql(`insert into ohcc_v7_defects(project_id,number,payload,state) values ('${repo}','9999','{"state":"OPEN"}'::jsonb,'IN_BUILD')`);
    } catch (error) {
      refused = /ohcc_v7_defects_state_matches_payload|violates check constraint/i.test(String(error.stderr || error.message));
    }
    assert.equal(refused, true, 'the constraint is installed and enforced by PostgreSQL');
    assert.equal(await psql("select count(*) from ohcc_v7_defects where number='9999'"), '0');
  });
} finally {
  if (restPid) try { Deno.kill(restPid, 'SIGTERM'); } catch { /* already gone */ }
  rmSync(dir, {recursive: true, force: true});
  await psql('delete from ohcc_v7_defects');
}

console.log(JSON.stringify({ids: ['G02', 'G03', 'G05', 'G07', 'G08', 'G09', 'G10', 'G09-db-guard'], checks: count}));
Deno.exit(0);
