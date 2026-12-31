// G05 on real bytes: the server hashes the screenshot it received, so a defect cannot carry a
// digest that does not belong to its file. The real handler, PostgREST and PostgreSQL are used.
import assert from 'node:assert/strict';
import {createHmac, createHash} from 'node:crypto';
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

const ghFiles = new Map();
const claimCommit = 'd'.repeat(40);
const sha256hex = text => createHash('sha256').update(text, 'utf8').digest('hex');
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return await realFetch(input, init);
  if (u.hostname === 'api.github.com') {
    const file = ghFiles.get(u.pathname.replace('/repos/' + PROJECT + '/contents/', '').split('?')[0]);
    if (u.pathname.includes('/contents/')) {
      if (!file) return new Response(JSON.stringify({message: 'Not Found'}), {status: 404});
      return Response.json({type: 'file', encoding: 'base64', size: file.bytes.length,
        content: btoa(String.fromCharCode(...file.bytes))});
    }
    const compare = /\/compare\/([a-f0-9]{40})\.\.\.([a-f0-9]{40})$/.exec(u.pathname);
    if (compare) {
      const [, base, head] = compare;
      const same = base === head;
      return Response.json({status: same ? 'identical' : 'ahead', base_commit: {sha: base},
        merge_base_commit: {sha: base}, behind_by: 0, ahead_by: same ? 0 : 1, files: same ? [] : [{filename: '.ohcc/qa-report.json'}]});
    }
    if (/\/repos\/owner\/project\/branches\/main$/.test(u.pathname)) return Response.json({commit: {sha: 'a'.repeat(40)}});
    return new Response(JSON.stringify({message: 'Not Found'}), {status: 404});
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

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({length: 400}, (_, i) => i % 251)]);
const pngB64 = btoa(String.fromCharCode(...png));
const pngSha = sha256hex(png);
const rowsNow = async () => Number(await psql("select count(*) from ohcc_v7_defects where project_id='" + PROJECT + "'"));

await check('G05-real-bytes', 'G05 the server recomputes the SHA256 of the received screenshot and keeps the bytes', async () => {
  const before = await rowsNow();
  const created = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Скриншот настоящими байтами',
    severity: 'MAJOR', kind: 'VISUAL', reporter: 'owner',
    attachments: [{name: 'screen.png', size: png.length, sha256: pngSha, content: pngB64}]});
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(await rowsNow(), before + 1, 'exactly one row written');
  const number = created.body.defect.number;
  const stored = await psql("select payload->'attachments'->0->>'content' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'");
  assert.equal(sha256hex(Uint8Array.from(atob(stored), c => c.charCodeAt(0))), pngSha, 'the stored bytes hash to the declared digest');
  assert.equal(await psql("select payload->'attachments'->0->>'retained' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'true');
  assert.equal(await psql("select payload->'attachments'->0->>'size' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), String(png.length));
});

await check('G05-real-bytes-hash', 'G05 a screenshot whose bytes do not match the declared SHA256 is refused and writes nothing', async () => {
  const before = await rowsNow();
  const tampered = pngB64.replace(/.$/, c => (c === 'A' ? 'B' : 'A'));
  const refused = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Подменённый скриншот',
    severity: 'MAJOR', kind: 'VISUAL', reporter: 'owner',
    attachments: [{name: 'screen.png', size: png.length, sha256: pngSha, content: tampered}]});
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.match(String(refused.body.error), /DEFECT_ATTACHMENT_(HASH|CONTENT)/, 'the refusal names the byte check');
  assert.equal(await rowsNow(), before, 'no row for a refused screenshot');
});

await check('G05-real-bytes-size', 'G05 a declared size that the received bytes cannot meet is refused', async () => {
  const before = await rowsNow();
  const refused = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Неверный размер',
    severity: 'MAJOR', kind: 'VISUAL', reporter: 'owner',
    attachments: [{name: 'screen.png', size: png.length + 7, sha256: pngSha, content: pngB64}]});
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.match(String(refused.body.error), /DEFECT_ATTACHMENT_SIZE_MISMATCH/, 'the size is compared to the bytes');
  assert.equal(await rowsNow(), before, 'no row for a refused screenshot');
});

await check('G05-metadata-only', 'G05 a digest-only attachment is stored as metadata and says plainly that no bytes were kept', async () => {
  const created = await call('v7_defects', {op: 'create', projectKey: PROJECT, title: 'Только метаданные',
    severity: 'MINOR', kind: 'VISUAL', reporter: 'owner',
    attachments: [{name: 'screen.png', size: 2048, sha256: 'a'.repeat(64)}]});
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const number = created.body.defect.number;
  assert.equal(await psql("select payload->'attachments'->0->>'retained' from ohcc_v7_defects where number='" + number + "' and project_id='" + PROJECT + "'"), 'false');
});

console.log(JSON.stringify({ids, checks: count}));
try { rest.kill('SIGTERM'); } catch { /* already gone */ }
Deno.exit(0);
