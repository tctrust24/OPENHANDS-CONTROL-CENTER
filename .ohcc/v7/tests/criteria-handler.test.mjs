// P01 evidence for A04/A05/A08: the launch mechanism, the authorisation contract and
// the legacy client surface are compared between the frozen RC18 baseline and the
// current candidate, request by request, with synthetic upstreams only.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const baseline = new URL('../baseline/RC18/index.ts', import.meta.url);
const candidate = new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url);
const target = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const token = 'synthetic-bot-token';
const env = {SUPABASE_URL: target, TELEGRAM_BOT_TOKEN: token, TELEGRAM_OWNER_ID: '123', TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-openhands', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-db', OHCC_WRITE_DISABLED: 'true'};
const task = {id: 'a'.repeat(32), selected_repository: 'tctrust24/Test', selected_branch: 'main', status: 'FINISHED', sandbox_status: 'PAUSED'};
let handler, writes = [];
globalThis.Deno = {env: {get: k => env[k]}, serve: fn => { handler = fn; }};
globalThis.fetch = async (input, options = {}) => {
  const u = new URL(input), method = options.method ?? 'GET';
  if (method !== 'GET') { writes.push([method, u.hostname, u.pathname]); throw Error('forbidden write ' + method + ' ' + u.pathname); }
  if (u.hostname === 'app.all-hands.dev') {
    if (u.pathname.endsWith('/search')) return Response.json({items: [task]});
    if (u.pathname.endsWith('/app-conversations')) return Response.json([task]);
    if (u.pathname.endsWith('/profiles')) return Response.json({active_profile: 'Default', profiles: [{name: 'Default', model: 'openhands/deepseek-v4.1-flash'}]});
    return Response.json({});
  }
  if (u.hostname === 'api.github.com') return Response.json({commit: {sha: 'c'.repeat(40)}});
  if (u.origin === target) return Response.json([]);
  throw Error('unapproved upstream ' + u.hostname + u.pathname);
};
const signed = (owner = '123', date = Math.floor(Date.now() / 1000)) => {
  const p = new URLSearchParams({auth_date: String(date), user: JSON.stringify({id: Number(owner)})});
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return p.toString();
};
const call = (data, init = {}) => handler(new Request(target + '/functions/v1/openhands-control-center' + (init.path ?? ''), {method: init.method ?? 'POST', headers: init.headers, body: init.method === 'GET' ? undefined : JSON.stringify(data)}));
const api = (action, body = {}) => call({initData: signed(), action, ...body});

const checks = [];
const check = async (id, name, fn) => { await fn(); checks.push(id); console.log('PASS', id, name); };

const probe = async (path, data, init) => {
  const r = await (init?.method === 'GET' ? call(null, {...init, path}) : call(data, init));
  let body = null;
  try { body = await r.json(); } catch { body = null; }
  return {status: r.status, body};
};

// ---- A05/A08: the frozen baseline is loaded first and every legacy request is
// answered identically by the candidate.
await import(baseline.href);
const legacy = [
  ['health', null, {method: 'GET', path: '/health'}],
  ['help', {initData: signed(), action: 'command', command: 'help'}],
  ['no auth', {action: 'command', command: 'help'}],
  ['foreign owner', {initData: signed('124'), action: 'command', command: 'help'}],
  ['stale auth', {initData: signed('123', Math.floor(Date.now() / 1000) - 3601), action: 'command', command: 'help'}],
  ['tampered auth', {initData: signed().replace(/hash=./, 'hash=z'), action: 'command', command: 'help'}],
  ['duplicate auth', {initData: signed() + '&auth_date=1', action: 'command', command: 'help'}],
  ['foreign origin', {initData: signed(), action: 'command', command: 'help'}, {headers: {Origin: 'https://invalid.example'}}],
  ['webhook without secret', {}, {path: '/webhook'}],
  ['create forbidden', {initData: signed(), action: 'command', command: 'create'}],
  ['stop forbidden', {initData: signed(), action: 'command', command: 'stop'}],
  ['list', {initData: signed(), action: 'list'}],
  ['project overview', {initData: signed(), action: 'project_overview', id: task.id}],
];
const rc18 = {};
for (const [name, data, init] of legacy) rc18[name] = await probe(init?.path ?? '', data, init);
await import(candidate.href);
const v7 = {};
for (const [name, data, init] of legacy) v7[name] = await probe(init?.path ?? '', data, init);

await check('A08', 'every legacy request keeps its status and shape on the candidate', async () => {
  for (const [name] of legacy) {
    assert.equal(v7[name].status, rc18[name].status, name + ': ' + rc18[name].status + ' -> ' + v7[name].status);
    if (rc18[name].body && typeof rc18[name].body === 'object') {
      assert.deepEqual(Object.keys(v7[name].body).sort(), Object.keys(rc18[name].body).sort(), name + ' response keys changed');
    }
  }
  assert.equal(v7.health.body.commands, rc18.health.body.commands);
  assert.deepEqual(Object.keys(v7.help.body.commands), Object.keys(rc18.help.body.commands), 'command registry changed');
  assert.equal(v7['create forbidden'].status, 400);
  assert.equal(v7['stop forbidden'].status, 400);
});

await check('A05', 'authorisation contract is unchanged and no credential literal is embedded', async () => {
  for (const name of ['no auth', 'foreign owner', 'stale auth', 'tampered auth', 'duplicate auth', 'webhook without secret']) {
    assert.equal(v7[name].status, 401, name);
    assert.equal(v7[name].status, rc18[name].status, name + ' differs from RC18');
  }
  assert.equal(v7['foreign origin'].status, 403);
  const source = await readFile(candidate, 'utf8');
  for (const pattern of [/\bsk-[A-Za-z0-9_-]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./]) {
    assert.doesNotMatch(source, pattern, 'credential literal in source: ' + pattern);
  }
  const names = new Set([...source.matchAll(/ENV\("([A-Z0-9_]+)"\)/g)].map(m => m[1]));
  for (const name of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_OWNER_ID', 'TELEGRAM_WEBHOOK_SECRET', 'SUPABASE_SERVICE_ROLE_KEY', 'OPENHANDS_API_KEY']) assert.ok(names.has(name), name);
});

// ---- A04: the launch mechanism keeps its single owner-approved path ---------
await check('A04', 'launch stays a single owner-approved path and no new write route appeared', async () => {
  writes = [];
  const source = await readFile(candidate, 'utf8');
  const baselineSource = await readFile(baseline, 'utf8');
  const writeSet = src => new Set([...src.matchAll(/WRITE_COMMANDS = new Set\(\[([^\]]*)\]\)/g)].flatMap(m => m[1].split(',').map(x => x.trim().replace(/['"]/g, '')).filter(Boolean)));
  assert.deepEqual([...writeSet(source)].sort(), [...writeSet(baselineSource)].sort(), 'writable command set changed');
  const withoutApproval = await probe('', {initData: signed(), action: 'quick_launch', id: task.id, command: 'continue', requestId: crypto.randomUUID()});
  assert.equal(withoutApproval.status, 400, 'a launch without explicit owner confirmation is refused');
  assert.equal(writes.length, 0, 'nothing was written upstream');
  const preview = await probe('', {initData: signed(), action: 'quick_preview', id: task.id, command: 'continue'});
  assert.equal(preview.status, 400, 'a preview with management disabled is refused');
  assert.match(preview.body.error, /Управление разработчиками отключено/);
  assert.equal(writes.length, 0, 'a refused preview never writes');
  env.OHCC_WRITE_DISABLED = 'false';
  const unconfirmed = await probe('', {initData: signed(), action: 'quick_preview', id: task.id, command: 'continue'});
  assert.equal(unconfirmed.status, 400, 'a preview without owner-confirmed rules is refused');
  assert.match(unconfirmed.body.error, /подтвердить правила проекта/);
  assert.equal(writes.length, 0, 'a preview before rule confirmation never writes');
  const launch = await probe('', {initData: signed(), action: 'quick_launch', id: task.id, command: 'continue', requestId: crypto.randomUUID()});
  assert.equal(launch.status, 400, 'a launch without explicit approval is refused');
  assert.equal(writes.length, 0);
  env.OHCC_WRITE_DISABLED = 'true';
});

console.log(JSON.stringify({criteria: checks.length, ids: checks}));
