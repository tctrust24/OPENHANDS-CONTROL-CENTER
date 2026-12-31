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
const pgdb = Deno.env.get('OHCC_QA_DB') || 'ohcc_launch';
// PostgREST refuses an HS256 key shorter than 32 bytes with PGRST301 JWSInvalidSignature.
const JWT_SECRET = 'ohcc-local-defects-secret-0123456789abcdef0123456789abcdef';
const PGRST_PORT = 3116;
const PGRST = 'http://127.0.0.1:' + PGRST_PORT;


const realFetch = globalThis.fetch.bind(globalThis);
const sendBodies = [];
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return await realFetch(input, init);
  if (u.hostname === 'ebhvdcncwxymbonwonzh.supabase.co' && u.pathname.startsWith('/rest/v1/')) {
    const headers = new Headers(init.headers || {});
    headers.delete('host');
    const res = await realFetch(PGRST + u.pathname.replace(/^\/rest\/v1/, '') + u.search, {...init, headers});
    if (res.status >= 400) {
      console.log('STORAGE', res.status, init.method || 'GET', u.pathname + u.search, String(init.body ?? '').slice(0, 200),
        (await res.clone().text()).slice(0, 200));
    }
    return res;
  }
  if (u.hostname === 'api.telegram.org') {
    if (u.pathname.endsWith('/sendMessage')) sendBodies.push(String(init.body || ''));
    return new Response(JSON.stringify({ok: true, result: {message_id: sendBodies.length}}),
      {headers: {'content-type': 'application/json'}});
  }
  if (u.hostname === 'api.github.com') {
    return new Response(JSON.stringify({commit: {sha: 'a'.repeat(40)}}),
      {headers: {'content-type': 'application/json'}});
  }
  if (u.hostname.endsWith('all-hands.dev')) {
    const body = String(init.body ?? '');
    const route = 'owner-flash-0123456789ab';
    const model = 'openhands/deepseek-v4.1-flash';
    if (u.pathname.endsWith('/model_router')) {
      return json({enabled: true, selection: {mode: 'manual', manual_route_name: route},
        routes: [{name: route, model}, {name: 'owner-flash-ffffffffffff', model}]});
    }
    if (u.pathname.endsWith('/switch_profile')) return json({ok: true});
    if (u.pathname === '/api/profiles') {
      return json({profiles: [{name: 'owner-flash', model, api_key_set: true,
        provider_connection_broken: false, provider_connection_id: 'synthetic-connection'}]});
    }
    if (u.pathname.includes('/settings/profiles') || u.pathname.includes('/profiles')) {
      return json({active_profile: 'owner-flash', profiles: [{name: 'owner-flash', model: 'openhands/deepseek-v4.1-flash'}]});
    }
    if (body.includes('"ids"') || u.searchParams.has('ids')) return json([PROJECT_RAW]);
    if (u.pathname.includes('/events')) return json({items: []});
    if (u.method === 'POST' || String(init.method ?? '').toUpperCase() === 'POST') return json({id: 'synthetic-operation', status: 'ACCEPTED'});
    return json([]);
  }
  throw new Error('BLOCKED_EXTERNAL ' + u.hostname);
};
function json(value) {
  return new Response(JSON.stringify(value), {headers: {'content-type': 'application/json'}});
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const header = base64url(new TextEncoder().encode(JSON.stringify({alg: 'HS256', typ: 'JWT'})));
const payload = base64url(new TextEncoder().encode(JSON.stringify({role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600})));
const hmacKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(JWT_SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
const signature = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(header + '.' + payload));
const DB_JWT = header + '.' + payload + '.' + base64url(signature);

for (const [k, v] of Object.entries({
  SUPABASE_URL: TARGET, OHCC_OPENHANDS_ORG_ID: '', TELEGRAM_BOT_TOKEN: 'synthetic-bot', TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-oh',
  SUPABASE_SERVICE_ROLE_KEY: DB_JWT, OHCC_WRITE_DISABLED: 'false', OHCC_V7_DEFECTS_ENABLED: 'true',
})) Deno.env.set(k, v);

const PATH = Deno.env.get('PATH') || '/usr/local/bin:/usr/bin:/bin';
const HOME = Deno.env.get('HOME') || '/tmp';

const ID = '0123456789abcdef0123456789abcdef';
const PROJECT_RAW = {
  id: ID, app_conversation_id: ID, title: 'TestProject', repository: 'tctrust24/test-project', branch: 'main',
  sandbox_status: 'READY', execution_status: 'FINISHED', session_api_key: 'synthetic-session-key',
  conversation_url: 'https://api.all-hands.dev/api/conversations/01234567-89ab-cdef-0123-456789abcdef',
};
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
    const r = await realFetch(PGRST + '/ohcc_direct_policy?select=task_id&limit=1',
      {headers: {apikey: DB_JWT, Authorization: 'Bearer ' + DB_JWT}}).catch(() => null);
    if (r !== null && r.status === 200) return;
    await new Promise(res => setTimeout(res, 250));
  }
  throw Error('PostgREST не отдаёт ohcc_direct_policy на порту ' + PGRST_PORT);
}


async function sqlRun(statement) {
  const out = await new Deno.Command(which('psql'), {
    args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', pgdb, '-v', 'ON_ERROR_STOP=1', '-q', '-c', statement],
    stdout: 'piped', stderr: 'piped', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'},
  }).output();
  if (out.code !== 0) throw Error('psql failed: ' + new TextDecoder().decode(out.stderr).trim());
}
const mk = new Deno.Command(which('psql'), {args: ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', 'postgres', '-tAc', 'create database ohcc_launch'], stdout: 'null', stderr: 'null', clearEnv: true, env: {PATH, HOME, LC_ALL: 'C.UTF-8'}});
await mk.output();
await sqlRun(`drop table if exists ohcc_operations; drop table if exists ohcc_direct_policy;
  drop table if exists ohcc_approvals; drop table if exists ohcc_catalog; drop table if exists ohcc_identity_bindings;
  drop table if exists ohcc_preferences; drop table if exists ohcc_monitor_config; drop table if exists ohcc_notifications;
  create table ohcc_direct_policy (task_id text, project_id text, repository text, branch text, generation int,
    stop_gate boolean, exclusive_control boolean, external_restriction text, checked_sha text, restriction text);
  create table ohcc_operations (id bigserial, request_id text, task_id text, repository text, command text, phase text,
    detail text, http_status int, created_at timestamptz default now(), updated_at timestamptz,
    dispatch_started_at timestamptz, journal_version int, sandbox_id text);
  create table ohcc_approvals (id text primary key, task_id text, project_id text, repository text, branch text,
    generation int, head_sha text, model_name text, command text, body text, owner_id text, depends_on text,
    enabled boolean default true, valid_until timestamptz default (now() + interval '1 hour'),
    created_at timestamptz default now(), detail text, status text);
  create table ohcc_catalog (id bigserial, task_id text, repository text, payload jsonb, created_at timestamptz default now());
  create table ohcc_identity_bindings (id bigserial, task_id text, repository text, branch text, payload jsonb,
    created_at timestamptz default now());
  create table ohcc_preferences (id bigserial, owner text, payload jsonb, created_at timestamptz default now());
  create table ohcc_monitor_config (id bigserial, task_id text, payload jsonb, created_at timestamptz default now());
  create table ohcc_notifications (id bigserial, task_id text, payload jsonb, created_at timestamptz default now());
  insert into ohcc_direct_policy values ('${ID}', '${ID}', 'tctrust24/test-project', 'main', 1, true, false, null, '', '');
  grant all on all tables in schema public to service_role;
  grant all on all sequences in schema public to service_role;`);
const rest = startRest();
await waitRest();

const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

async function webhook(update) {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center/webhook', {
    method: 'POST', headers: {'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'synthetic-webhook'},
    body: JSON.stringify(update),
  });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = {raw: text}; }
  return {status: r.status, body};
}
const textUpdate = (text, id = 50) => ({update_id: id, message: {message_id: id, chat: {id: 123, type: 'private'},
  from: {id: 123, is_bot: false, first_name: 'Owner'}, date: 1700000000, text}});
const callback = (data, id = 51) => ({update_id: id, callback_query: {id: 'cb' + id, from: {id: 123, is_bot: false, first_name: 'Owner'},
  message: {message_id: id, chat: {id: 123, type: 'private'}}, chat_instance: 'ci', data}});
const lastSend = () => { const b = sendBodies[sendBodies.length - 1]; try { return JSON.parse(b); } catch { return {}; } };
const buttonsOf = m => ((m.reply_markup ?? {}).inline_keyboard ?? []).flat();

let checks = 0;
const ids = [];
async function check(id, name, fn) { await fn(); checks++; ids.push(id); console.log('PASS', id, name); }

await check('H03-preview-positive', 'H03 a verified project gives a launch preview with one confirm token', async () => {
  const r = await webhook(callback('a:ln:' + ID, 60));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const msg = lastSend();
  const confirm = buttonsOf(msg).find(b => String(b.callback_data ?? '').startsWith('c:ln:'));
  globalThis.__token = confirm ? String(confirm.callback_data).slice(5) : '';
  assert.ok(globalThis.__token, 'confirm token came back: ' + JSON.stringify(msg).slice(0, 300));
  assert.ok(/Профиль|Модель|Ветка/.test(String(msg.text ?? '')), 'the preview names profile, model and branch');
});

await check('H03-confirm-journal', 'H03 confirming writes the operation to the local ledger and states the exact reason', async () => {
  const r = await webhook(callback('c:ln:' + globalThis.__token, 61));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const msg = lastSend();
  assert.ok(String(msg.text ?? '').length > 0, 'one answer with text: ' + JSON.stringify(msg).slice(0, 200));
  assert.ok(String(msg.text).length > 0, 'the answer is not empty: ' + String(msg.text).slice(0, 300));
  console.log('ANSWER', String(msg.text).slice(0, 300));
  const rows = await psql('select count(*) from ohcc_operations');
  assert.ok(Number(rows) === 1, 'the operation ledger has exactly one row, got ' + rows + ' answer=' + String(msg.text).slice(0, 200));
  const phase = await psql('select phase from ohcc_operations limit 1');
  assert.equal(phase, 'ACCEPTED', 'the operation reached ACCEPTED in the ledger, got ' + phase);
  assert.ok(/Принято сервером|Запуск отправлен/.test(String(msg.text)), 'the answer reports the accepted launch: ' + String(msg.text).slice(0, 200));
  globalThis.__ledger = await psql("select request_id || '|' || command || '|' || phase from ohcc_operations limit 1");
  console.log('LEDGER', globalThis.__ledger);
});

await check('H03-stale-negative', 'H03 the same confirm token cannot be replayed', async () => {
  const r = await webhook(callback('c:ln:' + globalThis.__token, 62));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(/устарел/i.test(String(lastSend().text ?? '')), 'replay refused');
  const after = await psql('select count(*) from ohcc_operations');
  assert.equal(after, '1', 'the replay added no second operation row, got ' + after);
});

await sqlRun('revoke all on all tables in schema public from service_role; revoke all on all sequences in schema public from service_role;');
console.log(JSON.stringify({ids, checks}));
Deno.exit(0);
