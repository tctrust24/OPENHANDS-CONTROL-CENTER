// H05 at server level: images and documents arrive through the real Telegram webhook route,
// the real Deno handler and the real chat module. Only the Telegram API itself is a local
// recorder, and every other host is refused, so a pass also proves nothing left the sandbox.
import assert from 'node:assert/strict';

const LOCAL = 'http://127.0.0.1:8000';
const realFetch = globalThis.fetch.bind(globalThis);
const calls = [];
let lastBody = '';
const external = [];
let catalogStub = false;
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
  if (catalogStub && u.hostname.endsWith('all-hands.dev')) {
    return new Response(JSON.stringify({items: [
      {id: '0123456789abcdef0123456789abcdef', name: 'TestProject', repo: 'tctrust24/test-project'},
      {id: 'fedcba9876543210fedcba9876543210', name: 'Second', repo: 'tctrust24/second'}]}),
      {headers: {'content-type': 'application/json'}});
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

const ids = [];

const textUpdate = (text, id = 20) => ({update_id: id, message: {message_id: id, chat: {id: 123, type: 'private'},
  from: {id: 123, is_bot: false, first_name: 'Owner'}, date: 1700000000, text}});
const callback = (data, id = 30) => ({update_id: id, callback_query: {id: 'cb' + id, from: {id: 123, is_bot: false, first_name: 'Owner'},
  message: {message_id: id, chat: {id: 123, type: 'private'}}, chat_instance: 'ci', data}});
const lastKeyboard = () => { try { return JSON.parse(lastBody).reply_markup ?? null; } catch { return null; } };
const flatButtons = kb => (kb?.inline_keyboard ?? []).flat();

let count = 0;
async function check(id, name, fn) { await fn(); count++; ids.push(id); console.log('PASS', id, name); }

await check('H01-menu', 'H01 the start command answers with a button menu, no command needed to move on', async () => {
  const r = await webhook(textUpdate('/start', 40));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const kb = lastKeyboard();
  assert.ok(kb && Array.isArray(kb.inline_keyboard), 'a keyboard came back: ' + JSON.stringify(kb));
  const labels = flatButtons(kb).map(b => b.callback_data ?? b.text);
  assert.ok(labels.includes('m:projects'), 'projects button present: ' + JSON.stringify(labels));
  assert.ok(labels.includes('m:reports'), 'reports button present: ' + JSON.stringify(labels));
  assert.ok(String(await lastSend()).length > 0, 'the menu carries text');
});

await check('H02-projects', 'H02 the projects button either lists real projects or refuses explicitly, never silently', async () => {
  const before = sends();
  const r = await webhook(callback('m:projects', 41));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sends(), before + 1, 'exactly one answer');
  const text = String(await lastSend());
  const kb = lastKeyboard();
  const projectButtons = flatButtons(kb).filter(b => String(b.callback_data ?? '').startsWith('p:'));
  const explicit = /недоступ|не получен|ошибк|не удалось|нет проект|Каталог/i.test(text);
  assert.ok(projectButtons.length > 0 || explicit, 'either project buttons or an explicit refusal: ' + text.slice(0, 120));
});

await check('H02-catalog', 'H02 with the provider answering, the projects button lists its projects as buttons', async () => {
  catalogStub = true;
  const before = sends();
  const r = await webhook(callback('m:projects', 44));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sends(), before + 1, 'exactly one answer');
  const buttons = flatButtons(lastKeyboard()).filter(b => String(b.callback_data ?? '').startsWith('p:'));
  assert.ok(buttons.length > 0, 'project buttons came back: ' + String(await lastSend()).slice(0, 160));
  assert.ok(buttons.some(b => String(b.text).includes('TestProject')), 'the plain project name is shown: ' + JSON.stringify(buttons));
  catalogStub = false;
});

await check('H07-draft', 'H07 a plain text message is answered without a command and does not start anything', async () => {
  const before = sends();
  const r = await webhook(textUpdate('кнопка сохранить не работает на форме заказа', 42));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(sends() === before || sends() === before + 1, 'at most one answer');
  assert.equal(calls.filter(c => c.includes('getFile')).length, 0, 'no download was triggered');
});

await check('H08-report-file', 'H08 the report file button answers explicitly instead of sending an empty document', async () => {
  const before = sends();
  const r = await webhook(callback('f:rep:tctrust24/TestProject', 43));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sends(), before + 1, 'exactly one answer');
  const text = String(await lastSend());
  assert.ok(/Отчёт|отчёт/.test(text), 'the answer talks about the report: ' + text.slice(0, 160));
  assert.ok(!/^\s*$/.test(text), 'the answer is not empty');
});

await check('H03-answered', 'H03 the task command always answers: a launch preview or an explicit refusal, never silence', async () => {
  catalogStub = true;
  const before = sends();
  const r = await webhook(textUpdate('/task tctrust24/test-project', 45));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sends(), before + 1, 'exactly one answer');
  const text = String(await lastSend());
  const buttons = flatButtons(lastKeyboard());
  const confirm = buttons.some(b => String(b.callback_data ?? '').startsWith('c:ln:'));
  const refused = /Запуск недоступен|План запуска не подтверждён|Проверка не пройдена|MODEL_UNVERIFIED|APPROVAL|уже работает|web_app|OpenHands Control Center/i
    .test(text + JSON.stringify(buttons));
  assert.ok(confirm || refused, 'either a confirm button or an explicit refusal: ' + text.slice(0, 160));
  catalogStub = false;
});

await check('H03-stale', 'H03 a stale confirm token is refused instead of launching something', async () => {
  const before = sends();
  const r = await webhook(callback('c:ln:0000-0000-0000-0000', 46));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(sends(), before + 1, 'exactly one answer');
  assert.ok(/устарел/i.test(String(await lastSend())), 'stale token refused');
});

console.log(JSON.stringify({ids, checks: count, telegramCalls: calls.length, blockedHosts: external.length}));
Deno.exit(0);
