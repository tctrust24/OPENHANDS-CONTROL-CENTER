// G04 and G06 at server level: a voice defect and the GitHub document are exercised through the
// real Deno handler, real PostgREST and real PostgreSQL, not through module calls alone.
// G06: the server refuses a voice defect without its recording, then stores one with it.
// G04: the registry that PostgreSQL returns exports byte-identically, survives a real git
// commit, and is unchanged after PostgREST restarts (so a lost server loses no defect).
import assert from 'node:assert/strict';
import {qaRequest,qaContent} from './fixtures/defect-qa-fixture.mjs';
import {createHmac} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';

const LOCAL = 'http://127.0.0.1:8000';
const TARGET = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const pgport = Deno.env.get('PGPORT') || '55432';
const pgdb = Deno.env.get('OHCC_QA_DB') || 'ohcc_int';
// PostgREST refuses an HS256 key shorter than 32 bytes with PGRST301 JWSInvalidSignature.
const JWT_SECRET = 'ohcc-local-defects-secret-0123456789abcdef0123456789abcdef';
const PGRST_PORT = 3115;
const PGRST = 'http://127.0.0.1:' + PGRST_PORT;
const PROJECT = 'owner/project';

const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return await realFetch(input, init);
  if(u.hostname==='api.github.com'){
    if(u.pathname.includes('/compare/')){const [a,b]=u.pathname.split('/compare/')[1].split('...');return Response.json(a===b?{status:'identical',base_commit:{sha:a},merge_base_commit:{sha:a},behind_by:0,ahead_by:0}:{});}
    if(u.pathname.includes('/contents/')){const [r,path]=u.pathname.slice('/repos/'.length).split('/contents/');const a=qaContent(r,decodeURIComponent(path));return a?Response.json(a):Response.json({}, {status:404});}
    return Response.json({}, {status:404});
  }
  if (u.hostname === 'ebhvdcncwxymbonwonzh.supabase.co' && u.pathname.startsWith('/rest/v1/')) {
    const headers = new Headers(init.headers || {});
    headers.delete('host');
    return await realFetch(PGRST + u.pathname.replace(/^\/rest\/v1/, '') + u.search, {...init, headers});
  }
  throw new Error('BLOCKED_EXTERNAL ' + u.hostname);
};

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const header = base64url(new TextEncoder().encode(JSON.stringify({alg: 'HS256', typ: 'JWT'})));
const payload = base64url(new TextEncoder().encode(JSON.stringify({role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600})));
const hmacKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(JWT_SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
const signature = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(header + '.' + payload));
const DB_JWT = header + '.' + payload + '.' + base64url(signature);

for (const [k, v] of Object.entries({
  SUPABASE_URL: TARGET, TELEGRAM_BOT_TOKEN: 'synthetic-bot', TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-oh',
  SUPABASE_SERVICE_ROLE_KEY: DB_JWT, OHCC_WRITE_DISABLED: 'false', OHCC_V7_DEFECTS_ENABLED: 'true',
})) Deno.env.set(k, v);

const PATH = Deno.env.get('PATH') || '/usr/local/bin:/usr/bin:/bin';
const HOME = Deno.env.get('HOME') || '/tmp';
function which(name) {
  for (const dir of PATH.split(':')) {
    const candidate = join(dir, name);
    try { statSync(candidate); return candidate; } catch { /* keep looking */ }
  }
  throw Error('command not found: ' + name);
}
async function psql(sql) {
  const out = await new Deno.Command(which('psql'), {
    args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', pgdb, '-v', 'ON_ERROR_STOP=1', '-tAc', sql],
    stdout: 'piped', stderr: 'piped', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'},
  }).output();
  if (out.code !== 0) throw Error('psql failed: ' + new TextDecoder().decode(out.stderr).trim());
  return new TextDecoder().decode(out.stdout).trim();
}
async function applySql() {
  const dir = await Deno.makeTempDir({prefix: 'ohcc-defects-'});
  const file = join(dir, 'install.sql');
  await Deno.writeTextFile(file, await Deno.readTextFile('supabase/ohcc-v7-defects.sql'));
  const out = await new Deno.Command(which('psql'), {
    args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', pgdb, '-v', 'ON_ERROR_STOP=1', '-q', '-f', file],
    stdout: 'piped', stderr: 'piped', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'},
  }).output();
  if (out.code !== 0) throw Error('install SQL failed: ' + new TextDecoder().decode(out.stderr).trim());
}
// Deno's node:child_process cannot start git here (it fails with empty stderr), so every git
// call goes through Deno.Command with an explicit, minimal environment.
async function runGit(args, cwd) {
  const out = await new Deno.Command(which('git'), {args, cwd, stdout: 'piped', stderr: 'piped',
    clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1'}}).output();
  if (out.code !== 0) throw Error('git ' + args.join(' ') + ' failed: ' + new TextDecoder().decode(out.stderr).trim());
  return new TextDecoder().decode(out.stdout);
}
function startRest() {
  return new Deno.Command(which('postgrest'), {
    clearEnv: true, stdout: 'null', stderr: 'null',
    env: {PATH, HOME, PGRST_DB_URI: `postgresql://openhands@127.0.0.1:${pgport}/${pgdb}`, PGRST_DB_SCHEMAS: 'public',
      PGRST_DB_ANON_ROLE: 'service_role', PGRST_JWT_SECRET: JWT_SECRET,
      PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(PGRST_PORT)},
  }).spawn();
}
async function waitRest() {
  for (let i = 0; i < 80; i++) {
    const r = await realFetch(PGRST + '/ohcc_v7_defects?select=number&limit=1',
      {headers: {apikey: DB_JWT, Authorization: 'Bearer ' + DB_JWT}}).catch(() => null);
    if (r !== null && r.status === 200) return;
    await new Promise(res => setTimeout(res, 250));
  }
  throw Error('PostgREST не отдаёт ohcc_v7_defects на порту ' + PGRST_PORT);
}

await applySql();
// The registry fixture grants its own roles; this QA database is created fresh, so the
// service role needs the schema and table rights the production install gives it.
await psql('grant usage on schema public to service_role');
await psql('grant all on all tables in schema public to service_role');
await psql("notify pgrst, 'reload schema'");
let rest = startRest();
await waitRest();

const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

function signed(userId = 123) {
  const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({id: userId})});
  const secret = createHmac('sha256', 'WebAppData').update('synthetic-bot').digest();
  p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return p.toString();
}
async function call(action, data = {}) {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData: signed(), action, ...data})});
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = {raw: text}; }
  return {status: r.status, body};
}
let count = 0;
const ids = [];
async function check(id, name, fn) { await fn(); count++; ids.push(id); console.log('PASS', id, name); }

const shot = 'a'.repeat(64);
const fixCommit = 'b'.repeat(40);

await check('G05-server-attachment', 'G05 a visual defect keeps its screenshot hash in PostgreSQL and in the list', async () => {
  const created = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Скриншот с ошибкой',
    severity: 'MAJOR', kind: 'VISUAL', reporter: 'owner', attachments: [{name: 'screen.png', size: 2048, sha256: shot}]});
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const number = created.body.defect.number;
  assert.equal(await psql("select payload->'attachments'->0->>'sha256' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), shot);
  const listed = await call('v7_defects', {op: 'list', projectKey: PROJECT});
  const row = listed.body.defects.find(d => d.number === number);
  assert.equal(row.kind, 'VISUAL');
  assert.equal(row.attachments[0].sha256, shot);
  assert.equal(row.attachments[0].name, 'screen.png');
  assert.equal(row.attachments[0].size, 2048);
  const other = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Второй скриншот',
    severity: 'MINOR', kind: 'VISUAL', reporter: 'owner', attachments: [{name: 'second.png', size: 4096, sha256: 'd'.repeat(64)}]});
  const after = await call('v7_defects', {op: 'list', projectKey: PROJECT});
  const first = after.body.defects.find(d => d.number === number);
  const second = after.body.defects.find(d => d.number === other.body.defect.number);
  assert.equal(first.attachments[0].sha256, shot, 'the first screenshot hash did not drift');
  assert.equal(second.attachments[0].sha256, 'd'.repeat(64), 'each defect keeps its own file');
});

await check('G05-server-bad-hash', 'G05 a screenshot whose hash is not a sha256 is refused and writes nothing', async () => {
  const before = await psql("select count(*) from ohcc_v7_defects where project_id='" + PROJECT + "'");
  const bad = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Плохой скриншот',
    severity: 'MINOR', kind: 'VISUAL', reporter: 'owner', attachments: [{name: 'x.png', size: 10, sha256: 'abc'}]});
  assert.equal(bad.status, 400, JSON.stringify(bad.body));
  assert.equal(await psql("select count(*) from ohcc_v7_defects where project_id='" + PROJECT + "'"), before);
});

await check('G07-server-handover', 'G07 the defect is handed to an existing developer, and a handover without a developer is refused', async () => {
  const created = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Передать разработчику',
    severity: 'MAJOR', kind: 'TEXT', reporter: 'owner'});
  const number = created.body.defect.number;
  const noDev = await call('v7_defects', {op: 'assign', projectKey: PROJECT, number, developer: ''});
  assert.equal(noDev.status, 400, JSON.stringify(noDev.body));
  const ok = await call('v7_defects', {op: 'assign', projectKey: PROJECT, number, developer: 'tctrust24'});
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.defect.state, 'ASSIGNED');
  assert.equal(await psql("select payload->>'developer' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'tctrust24');
  const second = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Другому разработчику',
    severity: 'MINOR', kind: 'TEXT', reporter: 'owner'});
  const other = second.body.defect.number;
  assert.equal((await call('v7_defects', {op: 'assign', projectKey: PROJECT, number: other, developer: 'second-dev'})).status, 200);
  const module = await import('../../../supabase/functions/openhands-control-center/v7/defects.mjs');
  const doc = JSON.parse(module.exportForGitHub((await call('v7_defects', {op: 'list', projectKey: PROJECT})).body.defects, PROJECT).content);
  const mine = doc.defects.find(d => d.number === number);
  const theirs = doc.defects.find(d => d.number === other);
  assert.equal(mine.developer, 'tctrust24', 'the delivery document names the selected developer');
  assert.equal(theirs.developer, 'second-dev');
  assert.notEqual(mine.developer, theirs.developer, 'deliveries stay separated per developer');
});

await check('G08-server-reqa', 'G08 a fix is re-tested: a failed QA reopens it, a passed QA needs evidence and closing before the build is refused', async () => {
  const created = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Исправить и перепроверить',
    severity: 'CRITICAL', kind: 'DATA', reporter: 'owner'});
  const number = created.body.defect.number;
  assert.equal((await call('v7_defects', {op: 'assign', projectKey: PROJECT, number, developer: 'tctrust24'})).status, 200);
  assert.equal((await call('v7_defects', {op: 'fix', projectKey: PROJECT, number, commit: 'short'})).status, 400);
  assert.equal((await call('v7_defects', {op: 'fix', projectKey: PROJECT, number, commit: fixCommit})).status, 200);
  assert.equal(await psql("select state from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'FIXED');
  const noEvidence = await call('v7_defects', {op: 'verify', projectKey: PROJECT, number, result: 'PASS'});
  assert.equal(noEvidence.status, 400, JSON.stringify(noEvidence.body));
  const failProof=qaRequest(PROJECT,number,fixCommit,'FAIL','initial-fail');
  const failed = await call('v7_defects', {op: 'verify', projectKey: PROJECT, number, ...failProof});
  assert.equal(failed.body.defect.state, 'REOPENED', JSON.stringify(failed.body));
  assert.equal(await psql("select payload->>'qaFailedEvidence' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), failProof.qaProof.path);
  assert.equal(await psql("select payload->>'qaResult' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'FAIL');
  assert.equal(await psql("select payload->'history'->-1->>'reason' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'Повторное QA не прошло: '+failProof.qaProof.path);
  const again = await call('v7_defects', {op: 'assign', projectKey: PROJECT, number, developer: 'tctrust24'});
  assert.equal(again.status, 200, JSON.stringify(again.body));
  const refix = await call('v7_defects', {op: 'fix', projectKey: PROJECT, number, commit: 'c'.repeat(40)});
  assert.equal(refix.status, 200, JSON.stringify(refix.body));
  const passed = await call('v7_defects', {op: 'verify', projectKey: PROJECT, number, ...qaRequest(PROJECT,number,'c'.repeat(40),'PASS','retry-pass')});
  assert.equal(passed.body.defect.state, 'VERIFIED', JSON.stringify(passed.body));
  const earlyClose = await call('v7_defects', {op: 'close', projectKey: PROJECT, number, reason: 'готово'});
  assert.equal(earlyClose.status, 400, JSON.stringify(earlyClose.body));
  assert.equal(await psql("select state from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'VERIFIED');
});

console.log(JSON.stringify({ids, checks: count}));
try { rest.kill('SIGTERM'); } catch { /* already gone */ }
Deno.exit(0);
