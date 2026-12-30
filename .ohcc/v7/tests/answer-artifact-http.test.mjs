// E07: a long developer answer is kept whole as its own verifiable artifact through the real
// Deno handler and real PostgREST. The display copy stays capped, the artifact carries every
// character, its SHA256 proves identity, and no credential survives the two redaction passes.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {statSync} from 'node:fs';
import {join} from 'node:path';

const LOCAL = 'http://127.0.0.1:8000';
const TARGET = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const pgport = Deno.env.get('PGPORT') || '55432';
// HS256 in PostgREST refuses a key shorter than 32 bytes (JWSInvalidSignature otherwise).
const JWT_SECRET = 'ohcc-local-artifact-secret-0123456789abcdef0123456789abcdef';

// Production answers the handler with a signed service key, so the local run signs one too:
// PostgREST verifies it against the same secret and switches to the service_role role.
function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function serviceKey() {
  const header = base64url(new TextEncoder().encode(JSON.stringify({alg: 'HS256', typ: 'JWT'})));
  const payload = base64url(new TextEncoder().encode(JSON.stringify({role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600})));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(JWT_SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(header + '.' + payload));
  return header + '.' + payload + '.' + base64url(signature);
}
const DB_JWT = await serviceKey();
const PGRST_PORT = 3111;
const PGRST = 'http://127.0.0.1:' + PGRST_PORT;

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

for (const [k, v] of Object.entries({
  SUPABASE_URL: TARGET, TELEGRAM_BOT_TOKEN: 'synthetic-bot', TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-oh',
  SUPABASE_SERVICE_ROLE_KEY: DB_JWT, OHCC_WRITE_DISABLED: 'false',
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
async function psql(sql, database = Deno.env.get('OHCC_QA_DB') || 'ohcc_int') {
  const out = await new Deno.Command(which('psql'), {
    args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', database, '-v', 'ON_ERROR_STOP=1', '-tAc', sql],
    stdout: 'piped', stderr: 'piped', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'},
  }).output();
  const text = new TextDecoder().decode(out.stdout).trim();
  if (out.code !== 0) throw Error('psql failed: ' + new TextDecoder().decode(out.stderr).trim());
  return text;
}

// The artifact table ships in the same install file as the defect registry; applying it twice
// must stay harmless, which is itself the upgrade promise for an existing database.
const sqlFile = await Deno.readTextFile('supabase/ohcc-v7-defects.sql');
const sqlPath = join(await Deno.makeTempDir({prefix: 'ohcc-artifact-'}), 'defects.sql');
await Deno.writeTextFile(sqlPath, sqlFile);
const applied = await new Deno.Command(which('psql'), {
  args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', Deno.env.get('OHCC_QA_DB') || 'ohcc_int', '-v', 'ON_ERROR_STOP=1', '-q', '-f', sqlPath],
  stdout: 'piped', stderr: 'piped', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'},
}).output();
if (applied.code !== 0) throw Error('install SQL failed: ' + new TextDecoder().decode(applied.stderr).trim());
await psql("notify pgrst, 'reload schema'");
await psql('grant usage on schema public to service_role');
const rest = new Deno.Command(which('postgrest'), {
  clearEnv: true, stdout: 'null', stderr: 'null',
  env: {PATH, HOME, PGRST_DB_URI: `postgresql://openhands@127.0.0.1:${pgport}/${Deno.env.get('OHCC_QA_DB') || 'ohcc_int'}`,
    PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'service_role', PGRST_JWT_SECRET: JWT_SECRET,
    PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(PGRST_PORT)},
}).spawn();
let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
  const r = await realFetch(PGRST + '/ohcc_v7_answer_artifacts?select=task_id&limit=1').catch(() => null);
  ready = r !== null && r.status === 200;
  if (!ready) await new Promise(r => setTimeout(r, 250));
}
if (!ready) throw Error('PostgREST не отдаёт ohcc_v7_answer_artifacts на порту ' + PGRST_PORT);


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
async function check(id, name, fn) { await fn(); count++; console.log('PASS', id, name); }

const LONG = 'Ответ разработчика. ' + 'Проверенный текст шага. '.repeat(9000) + ' token=ghp_' + 'B'.repeat(36) + ' конец ответа.';
const taskId = 'c'.repeat(32);

await check('E07-http-full', 'E07 a 250k answer travels in parts and is stored whole: not capped, credential removed, SHA256 pinned', async () => {
  assert.ok(LONG.length > 200000, 'the sample really exceeds the display cap: ' + LONG.length);
  // Parts are cut by UTF-8 bytes: the transport limit counts bytes, not characters.
  const parts = [];
  let buffer = '';
  for (const char of LONG) {
    if (new TextEncoder().encode(buffer + char).length > 40000) { parts.push(buffer); buffer = ''; }
    buffer += char;
  }
  if (buffer) parts.push(buffer);
  let put;
  for (const [index, chunk] of parts.entries()) {
    put = await call('v7_answer_artifact', {op: 'put', taskId, part: index + 1, seq: index + 1, of: parts.length, text: chunk});
    assert.equal(put.status, 200, JSON.stringify(put.body));
    if (index + 1 < parts.length) assert.equal(put.body.pending, true, 'an incomplete answer is reported as pending');
  }
  assert.equal(put.body.pending, undefined, 'the last part completes the answer');
  assert.ok(parts.length >= 6, 'the sample really needs several parts: ' + parts.length);
  assert.ok(put.body.artifact.chars > 200000, 'the artifact keeps every character: ' + put.body.artifact.chars);
  assert.match(put.body.artifact.sha256, /^[a-f0-9]{64}$/);
  assert.ok(put.body.artifact.redactions.length > 0, 'the credential was recorded as a redaction');
  const stored = await psql(`select chars||'|'||sha256||'|'||(body like '%ghp_%') from ohcc_v7_answer_artifacts where task_id='${taskId}'`);
  const [chars, sha, leaked] = stored.split('|');
  assert.equal(Number(chars), put.body.artifact.chars, 'the database holds the same character count');
  assert.equal(sha, put.body.artifact.sha256, 'the database holds the same SHA256');
  assert.equal(leaked, 'false', 'no token pattern reaches the table');
});

await check('E07-http-get', 'E07 the artifact is read back over HTTP byte-identical to its SHA256', async () => {
  const got = await call('v7_answer_artifact', {op: 'get', taskId});
  assert.equal(got.status, 200, JSON.stringify(got.body));
  assert.equal(got.body.artifact.sha256, got.body.artifact.sha256.toLowerCase());
  assert.equal(got.body.text.length, got.body.artifact.chars, 'the whole text comes back');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(got.body.text));
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  assert.equal(hex, got.body.artifact.sha256, 'the returned text hashes to the pinned SHA256');
  assert.doesNotMatch(got.body.text, /ghp_[A-Za-z0-9]{20,}/);
  assert.match(got.body.text, /конец ответа\.$/, 'the tail of the answer survives');
});

await check('E07-http-negative', 'E07 an unknown task, a traversal name, an empty answer and a missing part are refused', async () => {
  const missing = await call('v7_answer_artifact', {op: 'get', taskId: 'f'.repeat(32)});
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
  const traversal = await call('v7_answer_artifact', {op: 'put', taskId: '../../etc/passwd', text: 'x'});
  assert.equal(traversal.status, 400, 'a path-like identifier is refused: ' + JSON.stringify(traversal.body));
  const empty = await call('v7_answer_artifact', {op: 'put', taskId: 'd'.repeat(32), text: '   '});
  assert.equal(empty.status, 400, 'an empty answer is refused');
  const unknownOp = await call('v7_answer_artifact', {op: 'delete', taskId});
  assert.equal(unknownOp.status, 400, 'an unsupported operation is refused');
  const rows = await psql("select count(*) from ohcc_v7_answer_artifacts where task_id like '%..%' or task_id like '%passwd%'");
  assert.equal(rows, '0', 'nothing was written for the refused names');
  const gapTask = 'f'.repeat(31) + 'a';
  await call('v7_answer_artifact', {op: 'put', taskId: gapTask, part: 1, seq: 1, of: 3, text: 'первая часть'});
  const gap = await call('v7_answer_artifact', {op: 'put', taskId: gapTask, part: 3, seq: 3, of: 3, text: 'третья часть'});
  assert.equal(gap.status, 200, 'a gap is accepted as an incomplete upload');
  assert.equal(gap.body.pending, true, 'the answer stays pending while a part is missing');
  const gapRows = await psql("select count(*) from ohcc_v7_answer_artifacts where task_id='" + gapTask + "'");
  assert.equal(gapRows, '0', 'no artifact is produced from an answer with a hole');
});

await check('E07-http-limit', 'E07 an oversized part is refused with 413 and the module refuses a text above the artifact limit', async () => {
  const r = await call('v7_answer_artifact', {op: 'put', taskId: 'e'.repeat(32), part: 1, seq: 1, of: 1, text: 'я'.repeat(30000)});
  assert.equal(r.status, 413, JSON.stringify(r.body));
  const module = await import('../../../supabase/functions/openhands-control-center/v7/answer-artifact.mjs');
  assert.throws(() => module.prepareAnswerArtifact({taskId: 'e'.repeat(32), text: 'y'.repeat(4000001)}), /ANSWER_ARTIFACT_TOO_LARGE/);
  const rows = await psql("select count(*) from ohcc_v7_answer_artifacts where task_id='" + 'e'.repeat(32) + "'");
  assert.equal(rows, '0', 'the oversized answer was not stored');
});

console.log(JSON.stringify({ids: ['E07-http-full', 'E07-http-get', 'E07-http-negative', 'E07-http-limit'], checks: count}));
try { rest.kill('SIGTERM'); } catch { /* already gone */ }
Deno.exit(0);
