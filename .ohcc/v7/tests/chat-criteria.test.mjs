// H01-H03, H05, H07, H08: the chat surface driven by the exact update payloads
// Telegram sends, with every outgoing API call captured instead of sent.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {
  handleUpdate, newChatState, MENU, callbackData, CALLBACK_LIMIT, DOCUMENT_LIMIT, PENDING_TTL_MS,
} from '../../../supabase/functions/openhands-control-center/v7/chat.mjs';

const OWNER = '700000001';
const PROJECT = '11111111-2222-3333-4444-555555555555';
const ids = [];
const check = (id, title, fn) => {
  try {
    fn();
    ids.push(id);
    console.log('PASS ' + id + ' ' + title);
  } catch (error) {
    console.error('FAIL ' + id + ' ' + title);
    console.error(error);
    process.exitCode = 1;
    throw error;
  }
};

const sha256 = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');
const bytesOf = text => new TextEncoder().encode(text);

function harness(overrides = {}) {
  const calls = {messages: [], answers: [], files: [], runs: [], previews: [], launches: [], downloads: []};
  const io = {
    ownerId: OWNER,
    writeCommands: new Set(['continue', 'fix', 'build']),
    send: async (chatId, text, buttons) => { calls.messages.push({chatId, text, buttons}); return {message_id: calls.messages.length}; },
    answer: async (id, text) => { calls.answers.push({id, text}); },
    projects: async () => ({ok: true, projects: [{id: PROJECT, name: 'OPENHANDS-CONTROL-CENTER'}]}),
    run: async (command, arg) => { calls.runs.push({command, arg}); return {ok: true, command, arg}; },
    reportText: data => 'REPORT ' + JSON.stringify(data),
    report: async id => ({ok: true, text: '# Отчёт ' + id + '\nстроки отчёта'}),
    preview: async (id, command) => { calls.previews.push({id, command}); return {ok: true, alreadyRunning: false, binding: {profileName: 'Default', model: 'deepseek-v4.1-flash', branch: 'cc7-independent-engineering'}}; },
    launch: async (id, payload) => { calls.launches.push({id, payload}); return {ok: true, text: 'Запуск принят: ' + id}; },
    download: async fileId => { calls.downloads.push(fileId); return {name: 'spec.md', bytes: bytesOf('вложение')}; },
    sendFile: async (chatId, file) => { calls.files.push({chatId, ...file}); },
    sha256,
    uuid: () => 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    ...overrides,
  };
  return {io, calls};
}

const message = (extra) => ({
  update_id: 1,
  message: {
    message_id: 10,
    from: {id: Number(OWNER), is_bot: false, first_name: 'Owner'},
    chat: {id: Number(OWNER), type: 'private'},
    date: 1767000000,
    ...extra,
  },
});

const callback = (data, extra = {}) => ({
  update_id: 2,
  callback_query: {
    id: 'cb-1',
    from: {id: Number(OWNER), is_bot: false, first_name: 'Owner'},
    message: {message_id: 11, chat: {id: Number(OWNER), type: 'private'}, date: 1767000000},
    chat_instance: 'x',
    data,
    ...extra,
  },
});

const last = calls => calls.messages[calls.messages.length - 1];
const buttonData = msg => (msg.buttons?.inline_keyboard || []).flat().map(b => b.callback_data);

async function main() {
  await check('H01-menu', 'H01 start shows a button menu and every callback fits the Telegram limit', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const result = await handleUpdate(message({text: '/start'}), io, state);
    assert.equal(result.action, 'menu');
    assert.equal(calls.messages.length, 1);
    const data = buttonData(last(calls));
    assert.deepEqual(data, ['m:projects', 'm:reports', 'm:status', 'm:help']);
    for (const item of [...data, 'p:' + PROJECT, 'a:st:' + PROJECT, 'a:rep:' + PROJECT, 'a:ln:' + PROJECT, 'f:rep:' + PROJECT, 'c:ln:kk1abcdef', 'k:kk1abcdef', 'e:kk1abcdef']) {
      assert.ok(Buffer.byteLength(item, 'utf8') <= CALLBACK_LIMIT, item + ' exceeds ' + CALLBACK_LIMIT);
    }
    assert.deepEqual(callbackData(MENU), data);
    assert.match(last(calls).text, /кнопкой/);
  });

  await check('H02-projects', 'H02 the project picker is a real keyboard built from the catalog', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const result = await handleUpdate(message({text: '/projects'}), io, state);
    assert.equal(result.action, 'projects');
    assert.deepEqual(buttonData(last(calls)), ['p:' + PROJECT, 'm:help']);
    assert.equal(last(calls).buttons.inline_keyboard[0][0].text, 'OPENHANDS-CONTROL-CENTER');

    const card = await handleUpdate(callback('p:' + PROJECT), io, state);
    assert.equal(card.action, 'project-card');
    assert.deepEqual(buttonData(last(calls)), ['a:st:' + PROJECT, 'a:rep:' + PROJECT, 'a:ln:' + PROJECT, 'm:projects']);
    assert.deepEqual(calls.runs, [{command: 'status', arg: PROJECT}]);
    assert.deepEqual(calls.answers.map(a => a.id), ['cb-1']);
  });

  await check('H02b-projects-empty', 'H02 an empty or failed catalog is reported, not faked', async () => {
    const {io, calls} = harness({projects: async () => ({ok: false, projects: [], catalogError: 'HTTP 502'})});
    await handleUpdate(message({text: '/projects'}), io, newChatState());
    assert.match(last(calls).text, /HTTP 502/);
    assert.equal(last(calls).buttons, undefined);
  });

  await check('H03-launch-two-step', 'H03 launch without commands needs a preview and an explicit button confirmation', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const preview = await handleUpdate(callback('a:ln:' + PROJECT), io, state);
    assert.equal(preview.action, 'project-action-ln');
    assert.deepEqual(calls.previews, [{id: PROJECT, command: 'continue'}]);
    assert.equal(calls.launches.length, 0, 'no launch before confirmation');
    const confirmData = buttonData(last(calls))[0];
    assert.match(confirmData, /^c:ln:/);
    assert.match(last(calls).text, /Подтвердить запуск|Профиль/);

    const confirmed = await handleUpdate(callback(confirmData), io, state);
    assert.equal(confirmed.action, 'launch-confirmed');
    assert.equal(calls.launches.length, 1);
    assert.equal(calls.launches[0].id, PROJECT);
    assert.equal(calls.launches[0].payload.requestId, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
    assert.deepEqual(calls.launches[0].payload.binding, {profileName: 'Default', model: 'deepseek-v4.1-flash', branch: 'cc7-independent-engineering'});
    assert.match(last(calls).text, /Запуск принят/);

    const replay = await handleUpdate(callback(confirmData), io, state);
    assert.equal(replay.action, 'launch-confirmed');
    assert.equal(calls.launches.length, 1, 'a replayed token must not launch twice');
    assert.match(last(calls).text, /устарело/);
  });

  await check('H03b-launch-refused', 'H03 STOP-GATE and running projects are refused without a launch button', async () => {
    const denied = harness({preview: async () => ({ok: false, error: 'STOP-GATE активен'})});
    await handleUpdate(callback('a:ln:' + PROJECT), denied.io, newChatState());
    assert.equal(denied.calls.launches.length, 0);
    assert.equal(last(denied.calls).buttons, undefined);
    assert.match(last(denied.calls).text, /STOP-GATE/);

    const running = harness({preview: async () => ({ok: true, alreadyRunning: true, binding: {}})});
    await handleUpdate(callback('a:ln:' + PROJECT), running.io, newChatState());
    assert.equal(running.calls.launches.length, 0);
    assert.match(last(running.calls).text, /уже работает/);

    const unbound = harness({preview: async () => ({ok: true, alreadyRunning: false, binding: null})});
    await handleUpdate(callback('a:ln:' + PROJECT), unbound.io, newChatState());
    assert.equal(unbound.calls.launches.length, 0);
    assert.match(last(unbound.calls).text, /План запуска не подтверждён/);
  });

  await check('H03c-launch-expired', 'H03 an expired confirmation token cannot launch', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const start = Date.now();
    await handleUpdate(callback('a:ln:' + PROJECT), io, state, start);
    const confirmData = buttonData(last(calls))[0];
    await handleUpdate(callback(confirmData), io, state, start + PENDING_TTL_MS + 1);
    assert.equal(calls.launches.length, 0);
    assert.match(last(calls).text, /устарело/);
  });

  await check('H05-attachment', 'H05 a document is size-checked, downloaded and hashed before anything is confirmed', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const result = await handleUpdate(message({
      document: {file_id: 'file-1', file_unique_id: 'u1', file_name: 'spec.md', mime_type: 'text/markdown', file_size: 16},
    }), io, state);
    assert.equal(result.action, 'attachment-draft');
    assert.deepEqual(calls.downloads, ['file-1']);
    assert.equal(result.hash, sha256(bytesOf('вложение')));
    assert.match(last(calls).text, /Принято: spec\.md/);
    assert.match(last(calls).text, /SHA256: [a-f0-9]{64}/);
    assert.deepEqual(buttonData(last(calls)).map(d => d.split(':')[0]), ['k', 'e']);
  });

  await check('H05b-attachment-limits', 'H05 an oversized or empty document is refused before download', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    const big = await handleUpdate(message({document: {file_id: 'f', file_name: 'big.zip', file_size: DOCUMENT_LIMIT + 1}}), io, state);
    assert.equal(big.action, 'attachment-too-large');
    const empty = await handleUpdate(message({document: {file_id: 'f', file_name: 'zero', file_size: 0}}), io, state);
    assert.equal(empty.action, 'attachment-too-large');
    assert.equal(calls.downloads.length, 0);
  });

  await check('H07-confirm-and-edit', 'H07 the draft text is confirmed or replaced by the next message', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    await handleUpdate(message({document: {file_id: 'file-1', file_name: 'spec.md', file_size: 16}}), io, state);
    const [confirmData, editData] = buttonData(last(calls));

    const asked = await handleUpdate(callback(editData), io, state);
    assert.equal(asked.action, 'draft-edit-requested');
    assert.match(last(calls).text, /исправленный текст/);

    const edited = await handleUpdate(message({text: 'Новый текст поручения'}), io, state);
    assert.equal(edited.action, 'draft-edited');
    assert.match(last(calls).text, /Черновик обновлён/);
    const freshConfirm = buttonData(last(calls))[0];

    const confirmed = await handleUpdate(callback(freshConfirm), io, state);
    assert.equal(confirmed.action, 'draft-confirmed');
    assert.match(last(calls).text, /Новый текст поручения/);
    assert.match(last(calls).text, /SHA256: [a-f0-9]{64}/);

    const again = await handleUpdate(callback(freshConfirm), io, state);
    assert.match(last(calls).text, /устарел/, 'a confirmed draft cannot be confirmed twice');
  });

  await check('H08-report-file', 'H08 the report is shown in chat and can be sent as a document', async () => {
    const {io, calls} = harness();
    const state = newChatState();
    await handleUpdate(callback('a:rep:' + PROJECT), io, state);
    assert.match(last(calls).text, /# Отчёт/);
    const fileButton = buttonData(last(calls))[0];
    assert.equal(fileButton, 'f:rep:' + PROJECT);

    const sent = await handleUpdate(callback(fileButton), io, state);
    assert.equal(sent.action, 'report-file-sent');
    assert.equal(calls.files.length, 1);
    assert.equal(calls.files[0].name, 'report-' + PROJECT + '.md');
    assert.match(calls.files[0].content, /# Отчёт/);
    assert.equal(calls.files[0].chatId, OWNER);
    assert.match(last(calls).text, /отправлен файлом/);
  });

  await check('H-guards', 'a foreign chat, a foreign user, a voice note and an unknown button are all handled safely', async () => {
    const {io, calls} = harness();
    const state = newChatState();

    const foreign = await handleUpdate({update_id: 3, message: {message_id: 1, from: {id: 42}, chat: {id: 42, type: 'private'}, date: 1, text: '/start'}}, io, state);
    assert.equal(foreign.action, 'ignored-foreign-chat');
    assert.equal(calls.messages.length, 0);

    const group = await handleUpdate({update_id: 4, message: {message_id: 2, from: {id: Number(OWNER)}, chat: {id: -100, type: 'group'}, date: 1, text: '/start'}}, io, state);
    assert.equal(group.action, 'ignored-foreign-chat');

    const voice = await handleUpdate(message({voice: {file_id: 'v', duration: 3, file_size: 100}}), io, state);
    assert.equal(voice.action, 'voice-refused');
    assert.match(last(calls).text, /квоты распознавания/);

    const unknown = await handleUpdate(callback('zzz:1:2'), io, state);
    assert.equal(unknown.action, 'callback-unknown');
    assert.match(last(calls).text, /не распознана/);

    const foreignCallback = await handleUpdate(callback('m:projects', {from: {id: 42}}), io, state);
    assert.equal(foreignCallback.action, 'callback-ignored');
    assert.equal(calls.messages.length, 2, 'only the owner reaches the chat surface');

    const write = await handleUpdate(message({text: '/continue ' + PROJECT}), io, state);
    assert.equal(write.action, 'write-command-gated');
    assert.match(last(calls).text, /STOP-GATE и APPROVED_ONLY/);
    assert.equal(calls.runs.length, 0, 'a text write command never reaches the executor');

    const notUpdate = await handleUpdate({update_id: 5}, io, state);
    assert.equal(notUpdate.handled, false);
  });

  console.log(JSON.stringify({criteria: 6, ids: ["H01", "H02", "H03", "H05", "H07", "H08"], checks: ids}));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
