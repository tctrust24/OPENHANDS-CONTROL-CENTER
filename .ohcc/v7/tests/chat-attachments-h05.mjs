// H05 at server level: images and documents arrive through the real Telegram webhook route,
// the real Deno handler and the real chat module. Only the Telegram API itself is a local
// recorder, and every other host is refused, so a pass also proves nothing left the sandbox.
import assert from 'node:assert/strict';

const LOCAL = 'http://127.0.0.1:8000';
const realFetch = globalThis.fetch.bind(globalThis);
const calls = [];
let lastBody = '';
const external = [];
const PHOTO = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(url);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return await realFetch(input, init);
  if (u.hostname === 'api.telegram.org') {
    calls.push(u.pathname + u.search);
    if (u.pathname.endsWith('/getFile')) {
      return new Response(JSON.stringify({ok: true, result: {file_path: 'documents/photo.jpg'}}), {headers: {'content-type': 'application/json'}});
    }
    if (u.pathname.includes('/file/bot')) return new Response(PHOTO, {headers: {'content-type': 'image/jpeg'}});
    if (u.pathname.endsWith('/sendMessage')) lastBody = String(init.body || '');
    return new Response(JSON.stringify({ok: true, result: {message_id: calls.length}}), {headers: {'content-type': 'application/json'}});
  }
  external.push(u.hostname);
  throw new Error('BLOCKED_EXTERNAL ' + u.hostname);
};

for (const [k, v] of Object.entries({
  SUPABASE_URL: 'https://ebhvdcncwxymbonwonzh.supabase.co', TELEGRAM_BOT_TOKEN: 'synthetic-bot',
  TELEGRAM_OWNER_ID: '123', TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook',
  OPENHANDS_API_KEY: 'synthetic-oh', OHCC_WRITE_DISABLED: 'true',
})) Deno.env.set(k, v);

const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

async function webhook(update, secret = 'synthetic-webhook') {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center/webhook', {
    method: 'POST', headers: {'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret},
    body: JSON.stringify(update),
  });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = {raw: text}; }
  return {status: r.status, body};
}
const photoUpdate = (size) => ({update_id: 1, message: {message_id: 10, chat: {id: 123, type: 'private'}, from: {id: 123, is_bot: false, first_name: 'Owner'},
  caption: 'Скриншот дефекта', photo: [{file_id: 'small', file_unique_id: 'u1', file_size: 100},
  {file_id: 'photo-1', file_unique_id: 'u2', file_size: size}]}});
const sends = () => calls.filter(c => c.includes('/sendMessage')).length;
const lastSend = async () => { const raw = lastBody; try { return JSON.parse(raw).text ?? raw; } catch { return raw; } };

let count = 0;
async function check(id, name, fn) { await fn(); count++; console.log('PASS', id, name); }

await check('H05-oversized', 'H05 an oversized file is refused before any download', async () => {
  const before = sends();
  const r = await webhook(photoUpdate(6 * 1024 * 1024));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(calls.filter(c => c.includes('/getFile')).length, 0, 'no getFile for an oversized file');
  assert.equal(sends(), before + 1, 'one refusal message is sent');
  assert.match(await lastSend(), /Файл не принят/);
});

await check('H05-accept', 'H05 a real image is downloaded, hashed and offered for confirmation', async () => {
  const r = await webhook(photoUpdate(1234));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(calls.filter(c => c.includes('/getFile')).length, 1, 'exactly one getFile');
  assert.ok(calls.some(c => c.includes('/file/bot')), 'the file body is fetched');
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', PHOTO))].map(b => b.toString(16).padStart(2, '0')).join('');
  const text = await lastSend();
  assert.match(text, /Принято/);
  assert.ok(text.includes(digest), 'the shown SHA256 is the SHA256 of the served bytes');
  assert.match(text, /Скриншот дефекта/, 'the caption becomes the draft text');
});

await check('H05-secret', 'H05 a wrong webhook secret is refused', async () => {
  const r = await webhook(photoUpdate(1234), 'wrong-secret');
  assert.equal(r.status, 401, JSON.stringify(r.body));
});

await check('H05-containment', 'H05 nothing left the sandbox: every non-Telegram host was blocked', async () => {
  assert.deepEqual(external, [], 'blocked hosts: ' + external.join(','));
  assert.ok(calls.every(c => c.startsWith('/bot') || c.startsWith('/file/bot')), 'only Telegram paths: ' + calls.join(','));
});

console.log(JSON.stringify({checks: count, telegramCalls: calls.length, blockedHosts: external.length}));
Deno.exit(0);
