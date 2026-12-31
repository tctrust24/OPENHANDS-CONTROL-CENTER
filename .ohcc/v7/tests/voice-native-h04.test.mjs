// H04 with a genuinely encoded voice file: ffmpeg writes a real Ogg/Opus message, the
// bytes and metadata are measured, and the real local handler receives the update the way
// Telegram would deliver it. Telegram itself stays a recorded stub: no bot token exists
// here and nothing leaves the sandbox.
import assert from 'node:assert/strict';
import {createHash, createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const PY = Deno.env.get('OHCC_PYTHON') || '/usr/local/bin/python3';
const LOCAL = 'http://127.0.0.1:8000';
const PGRST = 'http://127.0.0.1:3000';
const PROJECT_URL = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const work = Deno.makeTempDirSync({prefix: 'ohcc-voice-'});
const voice = join(work, 'voice.ogg');

// libsndfile inside soundfile writes a genuine Ogg/Opus stream; the encoder is real, only
// the Telegram delivery boundary is a recorded stub.
const gen = await new Deno.Command(PY, {clearEnv: true, args: ['-c', `
import soundfile as sf, numpy as np, json
sr = 48000
t = np.arange(sr * 2) / sr
x = (0.2 * np.sin(2 * np.pi * 220 * t) * np.exp(-t)).astype('float32')
sf.write('${voice}', x, sr, format='OGG', subtype='OPUS')
i = sf.info('${voice}')
print(json.dumps({'duration': i.duration, 'samplerate': i.samplerate, 'format': i.format, 'subtype': i.subtype, 'frames': i.frames}))
`]}).output();
assert.equal(gen.code, 0, 'the Opus encoder wrote a real voice file: ' + new TextDecoder().decode(gen.stderr));
const info = JSON.parse(new TextDecoder().decode(gen.stdout).trim());

const bytes = readFileSync(voice);
const sha = createHash('sha256').update(bytes).digest('hex');
const head = bytes.subarray(0, 4).toString('latin1');
const opusHead = bytes.includes(Buffer.from('OpusHead'));
const duration = Math.max(1, Math.round(info.duration));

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
  SUPABASE_URL: PROJECT_URL, SUPABASE_ANON_KEY: 'local-anon', SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
  TELEGRAM_BOT_TOKEN: 'local-bot', TELEGRAM_OWNER_ID: '123', TELEGRAM_WEBHOOK_SECRET: 'local-webhook',
  OPENHANDS_API_KEY: 'local-openhands', OHCC_GITHUB_READ_TOKEN: '', OHCC_WRITE_DISABLED: 'true',
  OHCC_V7_CATALOG_ENABLED: 'true', OHCC_LOCAL_API: LOCAL,
};
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);
const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

const webhook = async (update) => {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center/webhook', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'local-webhook'},
    body: JSON.stringify(update),
  });
  return {status: r.status, body: await r.text()};
};
const seen = [];
let count = 0;
const check = async (id, name, fn) => { await fn(); count++; seen.push(id); console.log('PASS', id, name); };
const update = (voice, extra = {}) => ({update_id: 900 + count, message: {message_id: 10 + count, from: {id: 123},
  chat: {id: 123, type: 'private'}, date: Math.floor(Date.now() / 1000), voice, ...extra}});

await check('H04-native', 'H04 a real encoded Ogg/Opus voice message is refused in Russian, never downloaded, never transcribed', async () => {
  assert.equal(head, 'OggS', 'the file is an Ogg container');
  assert.ok(opusHead, 'the container carries an OpusHead packet');
  assert.equal(info.subtype, 'OPUS', 'the stream is Opus');
  assert.ok(Math.abs(info.duration - 2) < 0.2, 'the voice message is two seconds long: ' + info.duration);
  assert.ok(bytes.length > 1000, 'the file has real audio bytes: ' + bytes.length);
  const before = outbound.length;
  const r = await webhook(update({file_id: 'native-1', duration, file_size: bytes.length, mime_type: 'audio/ogg'}));
  assert.equal(r.status, 200, 'the webhook accepts the real voice update: ' + r.status);
  const calls = outbound.slice(before);
  assert.equal(calls.filter(c => c.path.includes('getFile')).length, 0, 'the real voice file is never downloaded');
  const sends = calls.filter(c => c.path.includes('sendMessage'));
  assert.equal(sends.length, 1, 'the owner gets exactly one answer');
  assert.match(String(sends[0].body), /Голосовые сообщения требуют подтверждённой бесплатной квоты/, 'the refusal is in Russian');
  assert.equal(calls.filter(c => c.host !== 'api.telegram.org').length, 0, 'nothing but the recorded Telegram stub was touched');
  console.log('NOTE voice bytes=' + bytes.length + ' sha256=' + sha + ' duration=' + duration + 's subtype=' + info.subtype + ' rate=' + info.samplerate);
});

await check('H04-native-mime', 'H04 a real voice message with a wrong declared mime is still refused and never downloaded', async () => {
  const before = outbound.length;
  await webhook(update({file_id: 'native-2', duration, file_size: bytes.length, mime_type: 'audio/mpeg'}));
  const calls = outbound.slice(before);
  assert.equal(calls.filter(c => c.path.includes('getFile')).length, 0, 'no download for the wrong mime');
  assert.equal(calls.filter(c => c.path.includes('sendMessage')).length, 1, 'still answered once');
});

await check('H04-native-size', 'H04 a real voice message claiming an oversized file is refused and never downloaded', async () => {
  const before = outbound.length;
  const r = await webhook(update({file_id: 'native-3', duration, file_size: 60 * 1024 * 1024, mime_type: 'audio/ogg'}));
  assert.equal(r.status, 200, 'the webhook survives an oversized claim: ' + r.status);
  const calls = outbound.slice(before);
  assert.equal(calls.filter(c => c.path.includes('getFile')).length, 0, 'the oversized claim triggers no download');
  assert.equal(calls.filter(c => c.path.includes('sendMessage')).length, 1, 'the owner still gets one answer');
});

console.log(JSON.stringify({ids: [...new Set(seen)], checks: count, outbound: outbound.length, blocked: [...new Set(blocked)],
  voice: {bytes: bytes.length, sha256: sha, duration, subtype: info.subtype, durationSeconds: info.duration}}));
Deno.exit(0);
