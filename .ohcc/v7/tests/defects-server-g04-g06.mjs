// G04 and G06 at server level: a voice defect and the GitHub document are exercised through the
// real Deno handler, real PostgREST and real PostgreSQL, not through module calls alone.
// G06: the server refuses a voice defect without its recording, then stores one with it.
// G04: the registry that PostgreSQL returns exports byte-identically, survives a real git
// commit, and is unchanged after PostgREST restarts (so a lost server loses no defect).
import assert from 'node:assert/strict';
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

await psql("delete from ohcc_v7_defects where project_id='" + PROJECT + "'");
const sha = c => c.repeat(64);
const voice = {projectKey: PROJECT, title: 'Голосовой дефект', severity: 'MAJOR', kind: 'VOICE'};

await check('G06-server-refuse', 'G06 the server refuses a voice defect that has no recording and writes nothing', async () => {
  const r = await call('v7_defects', {op: 'create', ...voice});
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(JSON.stringify(r.body), /DEFECT_VOICE_TRANSCRIPT_REQUIRED/);
  assert.equal(await psql("select count(*) from ohcc_v7_defects where project_id='" + PROJECT + "'"), '0');
});

await check('G06-server-store', 'G06 a voice defect with its recording is stored in PostgreSQL and read back through the server', async () => {
  const created = await call('v7_defects', {op: 'create', ...voice, attachments: [{name: 'voice.ogg', size: 2048, sha256: sha('d')}]});
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.defect.kind, 'VOICE');
  const row = await psql("select payload->>'kind'||'|'||(payload->'attachments'->0->>'sha256') from ohcc_v7_defects where project_id='" + PROJECT + "' and number='" + created.body.defect.number + "'");
  assert.equal(row, 'VOICE|' + sha('d'), 'the database keeps the voice kind and the recording hash');
  const listed = await call('v7_defects', {op: 'list', projectKey: PROJECT});
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.equal(listed.body.defects.length, 1);
  assert.equal(listed.body.defects[0].attachments[0].name, 'voice.ogg');
});

await check('G04-server-export', 'G04 the GitHub document built from the server registry is byte stable and survives a real git commit', async () => {
  const module = await import('../../../supabase/functions/openhands-control-center/v7/defects.mjs');
  const listed = await call('v7_defects', {op: 'list', projectKey: PROJECT});
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  const first = module.exportForGitHub(listed.body.defects, PROJECT);
  const second = module.exportForGitHub((await call('v7_defects', {op: 'list', projectKey: PROJECT})).body.defects, PROJECT);
  assert.equal(first.content, second.content, 'two server reads export the same bytes');
  assert.match(first.path, /^ohcc\/defects\/owner_project\.json$/);
  assert.ok(first.content.includes('"VOICE"'), 'the exported document carries the voice defect');
  assert.ok(!first.content.includes('ghp_'), 'no credential is exported');
  const dir = mkdtempSync(join(tmpdir(), 'ohcc-g04-'));
  try {
    await runGit(['init', '-q'], dir);
    mkdirSync(dirname(join(dir, first.path)), {recursive: true});
    writeFileSync(join(dir, first.path), first.content);
    await runGit(['add', '.'], dir);
    await runGit(['-c', 'user.name=qa', '-c', 'user.email=qa@local', 'commit', '-qm', 'defects'], dir);
    assert.equal(await runGit(['show', 'HEAD:' + first.path], dir), first.content,
      'the committed bytes equal the exported bytes');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

await check('G04-server-durable', 'G04 the exported document is unchanged after PostgREST restarts, so a lost server loses no defect', async () => {
  const module = await import('../../../supabase/functions/openhands-control-center/v7/defects.mjs');
  const before = module.exportForGitHub((await call('v7_defects', {op: 'list', projectKey: PROJECT})).body.defects, PROJECT).content;
  rest.kill('SIGTERM');
  await new Promise(res => setTimeout(res, 1500));
  rest = startRest();
  await waitRest();
  const after = await call('v7_defects', {op: 'list', projectKey: PROJECT});
  assert.equal(after.status, 200, JSON.stringify(after.body));
  const again = module.exportForGitHub(after.body.defects, PROJECT).content;
  assert.equal(again, before, 'the registry survived the restart byte for byte');
  assert.ok(again.includes('Голосовой дефект'), 'the voice defect is still there');
});

console.log(JSON.stringify({ids, checks: count}));
try { rest.kill('SIGTERM'); } catch { /* already gone */ }
Deno.exit(0);
