// H03 and H04 over the real local handler: a plain-language request and a voice update
// travel through the real Deno HTTP route, the real chat module and real PostgREST.
// Telegram is the only stubbed boundary: no bot token exists here and no message may leave
// the sandbox, so every outbound call is recorded and answered locally instead of sent.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';

const LOCAL = 'http://127.0.0.1:8000';
const PGRST = 'http://127.0.0.1:3000';
const PROJECT_URL = 'https://ebhvdcncwxymbonwonzh.supabase.co';

// The function keeps its own SUPABASE_URL (it refuses to run otherwise), so the routing is
// explicit: /rest/v1 goes to the real loopback PostgREST, Telegram calls are recorded and
// answered locally, and every other host is refused loudly.
const realFetch = globalThis.fetch.bind(globalThis);
const outbound = [];
const blocked = [];
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return await realFetch(input, init);
  if (u.hostname === 'ebhvdcncwxymbonwonzh.supabase.co' && u.pathname.startsWith('/rest/v1/')) {
    const headers = new Headers(init.headers || {});
    headers.delete('host');
    return await realFetch(PGRST + u.pathname.replace(/^\/rest\/v1/, '') + u.search, {...init, headers});
  }
  outbound.push({host: u.hostname, path: u.pathname, body: init.body ? String(init.body).slice(0, 300) : null});
  if (u.hostname === 'api.telegram.org') {
    const method = u.pathname.split('/').pop();
    const result = method === 'getFile' ? {file_path: 'voice/file.ogg'} : {message_id: 900 + outbound.length, date: 0, chat: {id: 123}};
    return new Response(JSON.stringify({ok: true, result}), {status: 200, headers: {'content-type': 'application/json'}});
  }
  blocked.push(u.hostname + u.pathname);
  throw new Error('BLOCKED_EXTERNAL ' + u.hostname);
};

const env = {
  SUPABASE_URL: PROJECT_URL,
  SUPABASE_ANON_KEY: 'local-anon',
  SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
  TELEGRAM_BOT_TOKEN: 'local-bot',
  TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'local-webhook',
  OPENHANDS_API_KEY: 'local-openhands',
  OHCC_GITHUB_READ_TOKEN: '',
  OHCC_WRITE_DISABLED: 'true',
  OHCC_V7_CATALOG_ENABLED: 'true',
  OHCC_LOCAL_API: LOCAL,
};
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

function signed(userId = 123) {
  const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({id: userId})});
  const secret = createHmac('sha256', 'WebAppData').update('local-bot').digest();
  p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return p.toString();
}

async function call(action, data = {}) {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData: signed(), action, ...data})});
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = {raw: text}; }
  return {status: r.status, body};
}

async function webhook(update) {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center/webhook', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'local-webhook'},
    body: JSON.stringify(update),
  });
  return {status: r.status, body: await r.text()};
}

async function rest(path) {
  const r = await realFetch(PGRST + '/' + path, {headers: {Accept: 'application/json'}});
  const text = await r.text();
  return {status: r.status, body: text ? JSON.parse(text) : null};
}

const seen = [];
let count = 0;
async function check(id, name, fn) {
  await fn();
  count++;
  seen.push(id);
  console.log('PASS', id, name);
}

// ---------------------------------------------------------------- H03
await check('H03-http', 'H03 a plain-language request and the menu are answered by the real handler over HTTP, with no technical command and no outbound call', async () => {
  const before = outbound.length;
  const preview = await call('quick_preview', {id: 'a'.repeat(32), command: 'continue'});
  assert.ok(preview.status < 500 && preview.status !== 401, 'the real handler answered the preview: ' + preview.status);
  assert.ok(!JSON.stringify(preview.body).includes('undefined'), 'the answer carries no undefined placeholder');
  const menu = await call('policy_info', {id: 'a'.repeat(32)});
  assert.ok(menu.status < 500 && menu.status !== 401, 'the menu is served over HTTP without a typed command: ' + menu.status);
  assert.equal(typeof menu.body, 'object', 'the menu answer is JSON, not an HTML error page');
  const stored = await rest('ohcc_v7_project_preferences?select=project_key,priority');
  assert.equal(stored.status, 200, 'the menu state is read back from real PostgREST');
  const foreign = outbound.slice(before);
  assert.equal(foreign.filter(c => c.host === 'api.telegram.org').length, 0, 'answering a plain request sent no Telegram message');
  // The handler probes the OpenHands API to describe live sessions; that host is not reachable
  // from this sandbox and every such probe must be refused, never silently answered.
  assert.ok(foreign.every(c => blocked.some(b => b.startsWith(c.host))), 'every foreign probe was refused: ' + JSON.stringify(foreign));
});

await check('H03-foreign', 'H03 a foreign chat is refused over the real webhook and receives no answer', async () => {
  const before = outbound.filter(c => c.path.includes('sendMessage')).length;
  const r = await webhook({update_id: 11, message: {message_id: 1, from: {id: 999}, chat: {id: 999, type: 'private'}, date: Math.floor(Date.now() / 1000), text: '/start'}});
  assert.equal(r.status, 200, 'the webhook accepts the update: ' + r.status);
  const after = outbound.filter(c => c.path.includes('sendMessage')).length;
  assert.equal(after, before, 'a foreign chat gets no answer');
});

// ---------------------------------------------------------------- H04
await check('H04-http', 'H04 a native voice message is refused in Russian over the real webhook and is never downloaded or transcribed', async () => {
  const before = outbound.length;
  const r = await webhook({update_id: 12, message: {message_id: 2, from: {id: 123}, chat: {id: 123, type: 'private'}, date: Math.floor(Date.now() / 1000), voice: {file_id: 'v1', duration: 4, file_size: 20480, mime_type: 'audio/ogg'}}});
  assert.equal(r.status, 200, 'the webhook accepts the voice update: ' + r.status);
  const calls = outbound.slice(before);
  assert.equal(calls.filter(c => c.path.includes('getFile')).length, 0, 'the voice file is never downloaded');
  const sends = calls.filter(c => c.path.includes('sendMessage'));
  assert.equal(sends.length, 1, 'the owner gets exactly one answer');
  assert.match(String(sends[0].body), /Голосовые сообщения требуют подтверждённой бесплатной квоты/, 'the refusal is explained in Russian');
  assert.equal(calls.filter(c => c.host !== 'api.telegram.org').length, 0, 'the voice update touched nothing but the recorded Telegram stub: ' + JSON.stringify(calls));
});

await check('H04-quota', 'H04 a voice message stays refused while the free transcription quota is not confirmed', async () => {
  const before = outbound.length;
  await webhook({update_id: 13, message: {message_id: 3, from: {id: 123}, chat: {id: 123, type: 'private'}, date: Math.floor(Date.now() / 1000), voice: {file_id: 'v2', duration: 1, file_size: 4096, mime_type: 'audio/ogg'}}});
  const sends = outbound.slice(before).filter(c => c.path.includes('sendMessage'));
  assert.equal(sends.length, 1, 'a repeated voice message is answered once more, still refused');
  assert.match(String(sends[0].body), /Голосовые сообщения требуют подтверждённой бесплатной квоты/, 'the second refusal keeps the same reason');
});

console.log(JSON.stringify({ids: [...new Set(seen)], checks: count, outbound: outbound.length, blocked: [...new Set(blocked)]}));
Deno.exit(0);
