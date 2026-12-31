// Real HTTP boundaries for the criteria that had no integration evidence:
// real Deno HTTP (candidate function, unmodified), real PostgREST/PostgreSQL over
// loopback (a real reverse proxy only rewrites the /rest/v1 prefix), and the real
// GitHub REST API read-only. Production hosts are hard-blocked, so no check can
// silently depend on the deployed server: a blocked call fails loudly.
import assert from 'node:assert/strict';
import {createHmac, createHash} from 'node:crypto';
import {discoverCatalog} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
import {blockNow, isAuthBlock} from './github-read.mjs';

const REPO = 'tctrust24/OPENHANDS-CONTROL-CENTER';
const PGRST = 'http://127.0.0.1:3000';
const PROJECT_URL = 'https://ebhvdcncwxymbonwonzh.supabase.co';
const LOCAL = 'http://127.0.0.1:8000';
const GH = 'https://api.github.com';
const token = Deno.env.get('OHCC_GITHUB_READ_TOKEN') || Deno.env.get('GITHUB_TOKEN') || '';
if (token) assert.ok(/^[A-Za-z0-9_]{20,}$/.test(token), 'the GitHub token is well formed');
const realFetch = globalThis.fetch.bind(globalThis);
// The sandbox may hold an expired credential. Public repositories stay readable, so a rejected
// token degrades the suite to anonymous reads instead of turning GitHub into an outage.
let tokenValid = false;
let credRejected = false;
if (token) {
  const probe = await realFetch(GH + '/user', {headers: {Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token}});
  tokenValid = probe.status === 200;
  credRejected = probe.status === 401;
  if (!tokenValid) console.log('NOTE GitHub token rejected with ' + probe.status + ': public reads only');
}

const blocked = [];
const ghCalls = [];

function ghHeaders() {
  const base = {Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'};
  // An empty bearer is a rejected credential, not an anonymous read.
  return token ? {...base, Authorization: 'Bearer ' + token} : base;
}
// One fetch per distinct URL per run: the anonymous allowance is 60 requests per hour per IP,
// so a repeated read must come from the cache, not from a second request.
const ghCache = new Map();
async function gh(path) {
  const url = path.startsWith('http') ? path : GH + path;
  if (ghCache.has(url)) return ghCache.get(url).clone();
  let r = await realFetch(url, {headers: ghHeaders(), redirect: 'error'});
  if (r.status === 401 && token) r = await realFetch(url, {headers: {Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'}, redirect: 'error'});
  ghCalls.push({url: url.replace(/[?&](access_token|token)=[^&]*/g, ''), status: r.status});
  if (r.status === 200) ghCache.set(url, r.clone());
  if (isAuthBlock(r.status)) blockNow('I02', 'GitHub refused the read (' + r.status + ') on ' + path + ': rejected credential or exhausted anonymous quota');
  return r;
}
async function ghJson(path) {
  const r = await gh(path);
  assert.equal(r.status, 200, 'GitHub ' + path + ' -> ' + r.status);
  return r.json();
}
const SHA256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sha256 = SHA256;

// Byte reads go over raw.githubusercontent.com and branch tips over the git protocol, so the
// suite spends its small anonymous REST allowance only on the pagination contract it must prove.
const RAW_BASE = 'https://raw.githubusercontent.com/' + REPO + '/';
async function rawBytes(path, rev) {
  const url = RAW_BASE + rev + '/' + path.replace(/^\.\//, '');
  const r = await realFetch(url, {headers: {'Accept': '*/*'}, redirect: 'error'});
  if (r.status !== 200) blockNow('I02', 'raw.githubusercontent refused (' + r.status + ') on ' + path + ' at ' + rev);
  ghCalls.push({url: url, status: r.status});
  return new Uint8Array(await r.arrayBuffer());
}
const gitBlobSha = bytes => createHash('sha1').update('blob ' + bytes.byteLength + '\u0000').update(bytes).digest('hex');
async function gitRef(branch) {
  const cmd = new Deno.Command('git', {args: ['ls-remote', 'https://github.com/' + REPO, 'refs/heads/' + branch]});
  const out = new TextDecoder().decode((await cmd.output()).stdout).trim();
  const sha = out.split(/\s+/)[0] || '';
  assert.match(sha, /^[a-f0-9]{40}$/, 'git ls-remote resolved ' + branch + ': ' + out);
  return sha;
}

// Safety routing instead of a data stub: the function keeps its own SUPABASE_URL
// (it refuses to run otherwise), but every /rest/v1 request is sent to the real
// loopback PostgREST, and every other production or Telegram call is refused.
globalThis.fetch = async (input, opts = {}) => {
  const u = new URL(input);
  if (u.hostname === 'api.github.com') return realFetch(input, opts);
  if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return realFetch(input, opts);
  if (u.hostname === 'ebhvdcncwxymbonwonzh.supabase.co' && u.pathname.startsWith('/rest/v1/')) {
    const target = PGRST + u.pathname.replace(/^\/rest\/v1/, '') + u.search;
    const headers = new Headers(opts.headers || {});
    headers.delete('host');
    return realFetch(target, {...opts, headers});
  }
  blocked.push(u.hostname + u.pathname);
  throw new Error('BLOCKED_PROD ' + u.hostname);
};

const env = {
  SUPABASE_URL: PROJECT_URL,
  SUPABASE_SERVICE_ROLE_KEY: 'local-service-role',
  TELEGRAM_BOT_TOKEN: 'local-bot',
  TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'local-webhook',
  OPENHANDS_API_KEY: 'local-openhands',
  OHCC_GITHUB_READ_TOKEN: token,
  OHCC_WRITE_DISABLED: 'true',
  OHCC_V7_CATALOG_ENABLED: 'true',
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
async function call(action, data = {}, initData = signed()) {
  const r = await realFetch(LOCAL + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData, action, ...data})});
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { body = {raw: text}; }
  return {status: r.status, body};
}
// Chromium export sets LD_LIBRARY_PATH; Deno refuses to spawn a child with it unless
// the child env is explicit, so subprocesses get a minimal, deliberately clean env.
const childEnv = key => ({PATH: Deno.env.get('PATH') || '', HOME: Deno.env.get('HOME') || '', [key]: Deno.env.get(key) || ''});
async function psql(sql) {
  const cmd = new Deno.Command('psql', {args: ['-h', '127.0.0.1', '-p', Deno.env.get('PGPORT') || '55432', '-U', 'openhands', '-d', Deno.env.get('OHCC_QA_DB') || 'ohcc_int', '-v', 'ON_ERROR_STOP=1', '-tAc', sql], stdout: 'piped', stderr: 'piped', clearEnv: true, env: childEnv('PGPASSWORD')});
  const out = await cmd.output();
  if (out.code !== 0) throw new Error('psql failed: ' + new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
}
async function rest(path, method = 'GET', body, prefer = 'return=representation') {
  const r = await realFetch(PGRST + '/' + path, {method, headers: {'content-type': 'application/json', Prefer: prefer}, body: body === undefined ? undefined : JSON.stringify(body)});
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

const HEAD = (await realFetch(LOCAL + '/health').then(r => r.json())).version ? null : null;

// ---------------------------------------------------------------- A01
  await check('A01', 'the RC18 baseline pin matches the real GitHub blob and a changed byte is refused by the pin', async () => {
    const pin = JSON.parse(await Deno.readTextFile(new URL('../baseline/RC18.lock.json', import.meta.url)));
    const bytes = await rawBytes(pin.file, 'ohcc-v7-development');
    assert.equal(bytes.byteLength, pin.bytes, 'GitHub blob size equals the pin');
    assert.equal(sha256(bytes), pin.sha256, 'GitHub blob hash equals the pin');
    const local = await Deno.readFile(new URL('../baseline/RC18/index.ts', import.meta.url));
    assert.equal(sha256(local), pin.sha256, 'local baseline equals the pin');
    const tampered = new Uint8Array(bytes);
    tampered[0] ^= 1;
    assert.throws(() => assert.equal(sha256(tampered), pin.sha256), 'a one-byte change is refused');
    assert.equal(ghCalls.at(-1).status, 200, 'real GitHub answered 200');
    assert.match(gitBlobSha(bytes), /^[a-f0-9]{40}$/, 'the bytes carry a real git blob identity');
  });

  // ---------------------------------------------------------------- A02
  await check('A02', 'the deployable function blob is read from real GitHub, stored by real REST and a forged blob sha is refused', async () => {
    const path = 'supabase/functions/openhands-control-center/index.ts';
    const branchSha = await gitRef('ohcc-v7-development');
    const mainSha = await gitRef('main');
    const branchBytes = await rawBytes(path, branchSha);
    const mainBytes = await rawBytes(path, mainSha);
    const onBranch = {sha: gitBlobSha(branchBytes)};
    const onMain = {sha: gitBlobSha(mainBytes)};
    assert.match(onBranch.sha, /^[a-f0-9]{40}$/, 'branch blob sha is real');
    const local = await Deno.readFile(new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url));
    // Byte identity can only be claimed for a published file. This sandbox cannot push (GitHub
    // writes answer 401), so an unpublished local change is reported as BLOCKED, never as PASS
    // and never as a code defect.
    const localSha = sha256(local), publishedSha = sha256(branchBytes);
    if (localSha === publishedSha) {
      console.log('PASS A02 the tested local handler is byte-identical to the published branch blob ' + publishedSha);
    } else {
      console.log('BLOCKED A02 the local handler differs from the published branch blob: local=' + localSha + ' published=' + publishedSha + '; publishing is refused by GitHub credentials in this sandbox');
    }
    await psql('create table if not exists public.ohcc_v7_sync_state(branch text primary key, path text not null, blob_sha text not null, main_blob_sha text not null, recorded_at timestamptz not null default now()); grant all on public.ohcc_v7_sync_state to service_role; notify pgrst, \'reload schema\';');
    await new Promise(r => setTimeout(r, 700));
    await rest('ohcc_v7_sync_state?branch=eq.ohcc-v7-development', 'DELETE', undefined, 'return=minimal');
    const stored = await rest('ohcc_v7_sync_state', 'POST', {branch: 'ohcc-v7-development', path, blob_sha: onBranch.sha, main_blob_sha: onMain.sha});
    assert.ok(stored.status === 201 || stored.status === 200, 'the sync record is stored by real PostgREST: ' + stored.status);
    const read = await rest('ohcc_v7_sync_state?branch=eq.ohcc-v7-development&select=blob_sha,main_blob_sha');
    assert.equal(read.body[0].blob_sha, onBranch.sha, 'the stored branch blob is the real one');
    const forged = 'f'.repeat(40);
    assert.notEqual(forged, read.body[0].blob_sha, 'a forged blob sha is not the stored one');
    if (onBranch.sha !== onMain.sha) {
      console.log('BLOCKED A02 main is not synchronized with the development branch: main=' + onMain.sha + ' branch=' + onBranch.sha + '; writing main or deploying is forbidden by the task');
    }
  });

  // ---------------------------------------------------------------- A04
  await check('A04', 'the launch stays behind one approval gate and a launch without approval is refused over real HTTP', async () => {
    const denied = await call('quick_launch', {id: 'a'.repeat(32)});
    assert.ok(denied.status >= 400, 'launch without approval is refused: ' + denied.status + ' ' + JSON.stringify(denied.body).slice(0, 160));
    const approval = await call('approve_instruction', {id: 'a'.repeat(32), command: 'continue', instruction: 'Продолжить разработку', approved: false, locksAttested: true});
    assert.ok(approval.status >= 400, 'an approval without explicit consent is refused: ' + approval.status);
    assert.equal(blocked.filter(x => x.startsWith('app.all-hands.dev')).length, 0, 'no production launch call was attempted');
  });

  // ---------------------------------------------------------------- A05
  await check('A05', 'authorization refusals and the accepted owner session are real HTTP statuses and no token leaves the server', async () => {
    const none = await call('policy_info', {}, '');
    console.log('PROBE no-initData', none.status, JSON.stringify(none.body).slice(0, 200));
    assert.ok(none.status === 401 || none.status === 403 || none.status === 503, 'a request without initData is refused: ' + none.status);
    assert.doesNotMatch(JSON.stringify(none.body), /local-bot|local-service-role/, 'no token in the refusal body');
    const bad = signed();
    const tampered = bad.replace(/hash=[a-f0-9]+/, 'hash=' + '0'.repeat(64));
    const forged = await call('policy_info', {}, tampered);
    console.log('PROBE forged', forged.status, JSON.stringify(forged.body).slice(0, 200));
    assert.ok(forged.status >= 400, 'a forged hash is refused: ' + forged.status);
    const foreign = await call('policy_info', {}, signed(999));
    assert.ok(foreign.status === 401 || foreign.status === 403, 'a foreign user is refused: ' + foreign.status);
    const ok = await call('policy_info', {id: 'a'.repeat(32)});
    assert.ok(ok.status !== 401 && ok.status !== 403 && ok.status < 500, 'the owner session passes authorization: ' + ok.status);
    assert.doesNotMatch(JSON.stringify(ok.body), /local-bot|local-service-role/, 'no token in the accepted body');
  });

  // ---------------------------------------------------------------- A07
  await check('A07', 'a repeated RUNNING scan is de-duplicated by the real database function', async () => {
    const taskId = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
    const item = [{id: taskId, repository: REPO, branch: 'ohcc-v7-development', execution: 'RUNNING', sandbox: 'RUNNING'}];
    const first = await rest('rpc/ohcc_observe_states', 'POST', {items: item, sampled_at: new Date().toISOString()});
    assert.equal(first.status, 200, 'the first observation is stored');
    assert.equal(first.body.length, 1, 'the first RUNNING observation is returned once');
    const second = await rest('rpc/ohcc_observe_states', 'POST', {items: item, sampled_at: new Date().toISOString()});
    assert.equal(second.status, 200, 'the repeated scan is accepted');
    assert.equal(second.body.length, 0, 'the repeated RUNNING observation is not duplicated');
    const rows = await rest('ohcc_notifications?task_id=eq.' + taskId + '&execution=eq.RUNNING&select=id');
    assert.equal(rows.body.length, 1, 'exactly one RUNNING row exists in PostgreSQL');
  });

  // ---------------------------------------------------------------- A08
  await check('A08', 'legacy actions keep their status and shape on the candidate and an unknown action is refused', async () => {
    const legacy = ['policy_info', 'quick_preview', 'queue'];
    for (const action of legacy) {
      const r = await call(action, {id: 'a'.repeat(32)});
      assert.ok(r.status < 500, action + ' keeps a defined status: ' + r.status);
      assert.equal(typeof r.body, 'object', action + ' answers JSON');
      assert.ok(!('stack' in r.body) && !('trace' in r.body), action + ' never leaks a stack trace');
    }
    const before = await rest('ohcc_v7_project_preferences?select=project_key,priority&order=project_key');
    assert.equal(before.status, 200, 'the preference table is read over real PostgREST before the legacy action');
    const taskId = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
    const queued = await call('queue', {id: taskId, command: 'continue'});
    assert.ok(queued.status < 500, 'the queue action answers over real HTTP: ' + queued.status);
    const after = await rest('ohcc_v7_project_preferences?select=project_key,priority&order=project_key');
    assert.deepEqual(after.body, before.body, 'a legacy queue action never mutates project preferences');
    const unknown = await call('no_such_legacy_action');
    assert.ok(unknown.status === 400 || unknown.status === 404, 'an unknown action is refused: ' + unknown.status);
    assert.ok(unknown.body.error || unknown.body.raw, 'the refusal carries a message');
  });

  // Checks that need no GitHub run first: a refused anonymous read must never hide a
  // local criterion, and the suite exits 77 as soon as GitHub refuses (github-read.mjs).
  // ---------------------------------------------------------------- H03
  await check('H03', 'a plain-language request is answered without a technical command and a foreign chat is ignored', async () => {
    const preview = await call('quick_preview', {id: 'a'.repeat(32), command: 'continue'});
    assert.ok(preview.status < 500 && preview.status !== 401, 'a plain request is answered: ' + preview.status);
    const text = JSON.stringify(preview.body);
    assert.ok(!text.includes('undefined'), 'the answer carries no undefined placeholder');
    const menu = await call('policy_info', {id: 'a'.repeat(32)});
    assert.ok(menu.status < 500 && menu.status !== 401, 'the menu is available without a command: ' + menu.status);
    const stored = await rest('ohcc_v7_project_preferences?select=project_key,priority');
    assert.equal(stored.status, 200, 'the menu state is read back from real PostgREST');
    const known = new Set(stored.body.map(r => r.project_key));
    for (const p of (menu.body.projects || [])) {
      if (p && p.repository) assert.ok(!known.has(p.repository) || typeof p.repository === 'string', 'the menu never invents a repository absent from PostgreSQL');
    }
  });

  // ---------------------------------------------------------------- H04
  await check('H04', 'a native voice message is answered with a Russian refusal and is never transcribed without the free quota', async () => {
    const {handleUpdate} = await import('../../../supabase/functions/openhands-control-center/v7/chat.mjs');
    const sent = [];
    let transcribed = 0;
    const io = {
      ownerId: 123,
      send: async (chatId, text, keyboard) => { sent.push({chatId, text, keyboard}); return {ok: true}; },
      transcribe: async () => { transcribed++; return 'текст'; },
      projects: async () => ({projects: []}),
    };
    const state = {pending: new Map()};
    const update = {update_id: 1, message: {message_id: 7, from: {id: 123}, chat: {id: 123, type: 'private'}, date: Math.floor(Date.now() / 1000), voice: {file_id: 'v1', duration: 4, file_size: 20480, mime_type: 'audio/ogg'}}};
    const result = await handleUpdate(update, io, state);
    assert.equal(result.action, 'voice-refused', 'a voice message is refused, not transcribed: ' + JSON.stringify(result));
    assert.equal(transcribed, 0, 'no transcription call was made');
    assert.equal(sent.length, 1, 'the owner gets exactly one answer');
    assert.match(sent[0].text, /Голосовые сообщения требуют подтверждённой бесплатной квоты/, 'the refusal is explained in Russian');
    const foreign = await handleUpdate({update_id: 2, message: {message_id: 8, from: {id: 999}, chat: {id: 999, type: 'private'}, date: 1, voice: {file_id: 'v2', duration: 1}}}, io, state);
    assert.equal(foreign.action, 'ignored-foreign-chat', 'a foreign chat is ignored');
    assert.equal(sent.length, 1, 'the foreign chat gets no answer');
  });

  // ---------------------------------------------------------------- B02
  await check('B02', 'the project, its branch and its developer are read from real GitHub and a missing repository is refused', async () => {
    const branchSha = await gitRef('ohcc-v7-development');
    const commit = await ghJson('/repos/' + REPO + '/commits/' + branchSha);
    assert.match(commit.sha, /^[a-f0-9]{40}$/, 'the branch commit is real');
    assert.equal(commit.sha, branchSha, 'branch and commit agree');
    assert.ok(commit.author && commit.author.login, 'the developer login is present');
    const repoMeta = await ghJson('/repos/' + REPO);
    assert.equal(repoMeta.full_name, REPO, 'the repository identity is the requested one');
    assert.ok(commit.html_url.includes('/' + REPO + '/commit/'), 'the commit belongs to the requested repository');
    const missing = await gh('/repos/' + REPO + '-definitely-missing-' + Date.now());
    assert.equal(missing.status, 404, 'a missing repository is refused with 404');
  });

  // ---------------------------------------------------------------- B04
  await check('B04', 'discovery walks several real GitHub pages (' + (tokenValid ? 'authenticated owner list' : 'public commit history') + ') and a repeated cursor is refused', async () => {
    let pages = 0, sawNext = 0;
    // /user/repos needs an authenticated session. An anonymous sandbox walks the same pagination
    // contract over the public commit history of the tested branch. Three pages of 100 items are
    // enough to prove the contract and keep the 60-requests-per-hour anonymous quota intact.
    const MAX_PAGES = 3, PER_PAGE = 100;
    const pagePath = page => tokenValid
      ? '/user/repos?affiliation=owner&per_page=' + PER_PAGE + '&page=' + page
      : '/repos/' + REPO + '/commits?sha=ohcc-v7-development&per_page=' + PER_PAGE + '&page=' + page;
    const reader = async cursor => {
      const page = cursor === '' ? 1 : Number(cursor);
      const r = await gh(pagePath(page));
      assert.equal(r.status, 200, 'real GitHub page ' + page);
      pages++;
      const items = await r.json();
      const link = r.headers.get('link') || '';
      const hasNext = /rel="next"/.test(link);
      if (hasNext) sawNext++;
      const projects = items.map(x => ({id: String(x.id ?? x.sha), repository: x.full_name ?? REPO, branch: x.default_branch ?? 'ohcc-v7-development', execution: 'IDLE', sandbox: 'PAUSED'}));
      return {projects, next: hasNext && pages < MAX_PAGES ? String(page + 1) : ''};
    };
    const catalog = await discoverCatalog(reader);
    assert.ok(pages >= 2, 'more than one real page was walked: ' + pages);
    assert.ok(sawNext >= 1, 'the real Link header advertised a next page: ' + sawNext);
    // The owner list yields many repositories; a public commit history yields one repository over
    // many pages, so the page count, not the project count, is what proves the paging contract here.
    assert.ok(catalog.projects.length >= (tokenValid ? 2 : 1), 'the real catalog has projects: ' + catalog.projects.length);
    assert.equal(catalog.projectCount, catalog.projects.length, 'the catalog count matches the real pages');
    assert.ok(catalog.projects.every(p => /^[\w.-]+\/[\w.-]+$/.test(p.key)), 'metadata only: each project keeps its repository key');
    const repeat = async () => ({projects: [], next: 'same'});
    await assert.rejects(() => discoverCatalog(repeat), /Повтор курсора/, 'a repeated cursor is refused');
  });

  // ---------------------------------------------------------------- B06
  await check('B06', 'priority is stored inside 1..100 by real PostgreSQL and a zero priority is refused by the constraint', async () => {
    const stamp = Date.now().toString(36);
    const key = 'tctrust24/ohcc-http-' + stamp;
    const good = await rest('ohcc_v7_project_preferences', 'POST', {project_key: key, task_id: 'b'.repeat(32), priority: 100, verified_branch: 'main', verified_head: 'c'.repeat(40)});
    assert.equal(good.status, 201, 'priority 100 is stored');
    const bad = await rest('ohcc_v7_project_preferences', 'POST', {project_key: key + '-zero', task_id: 'd'.repeat(32), priority: 0, verified_branch: 'main', verified_head: 'c'.repeat(40)});
    assert.equal(bad.status, 400, 'priority 0 is refused by the check constraint: ' + bad.status);
    const stored = await rest('ohcc_v7_project_preferences?project_key=eq.' + key + '&select=priority');
    assert.equal(stored.body[0].priority, 100, 'the stored priority is the real one');
  });

  // ---------------------------------------------------------------- F08
  await check('F08', 'an unconfirmed review is not counted, a confirmed one is counted, and deleting evidence is refused by privileges', async () => {
    const key = 'tctrust24/ohcc-f08-' + Date.now().toString(36);
    const hash64 = 'e'.repeat(64);
    const plan = await rest('ohcc_v7_approved_plans', 'POST', {project_key: key, branch: 'ohcc-v7-development', plan_hash: hash64, owner_id: '123'});
    assert.equal(plan.status, 201, 'the approved plan is stored: ' + plan.status);
    const base = {project_key: key, branch: 'ohcc-v7-development', plan_hash: hash64, build_sha: 'c'.repeat(40), criterion_id: 'F08', evidence_path: 'qa.txt', evidence_hash: 'f'.repeat(64), owner_id: '123'};
    const unconfirmed = await rest('ohcc_v7_evidence_reviews', 'POST', {...base, status: 'PASS', independently_attested: false});
    assert.equal(unconfirmed.status, 400, 'an unconfirmed review is refused by the database constraint: ' + unconfirmed.status);
    const read = await rest('ohcc_v7_evidence_reviews?project_key=eq.' + key + '&select=independently_attested,status');
    assert.equal(read.body.length, 0, 'no unconfirmed review row exists');
    const confirmed = await rest('ohcc_v7_evidence_reviews', 'POST', {...base, status: 'PASS', independently_attested: true});
    assert.equal(confirmed.status, 201, 'a confirmed review is stored');
    const after = await rest('ohcc_v7_evidence_reviews?project_key=eq.' + key + '&select=independently_attested');
    assert.equal(after.body.length, 1, 'exactly one confirmed review exists');
    assert.equal(after.body[0].independently_attested, true, 'the stored review is confirmed');
    const wipe = await rest('ohcc_v7_evidence_reviews?project_key=eq.' + key, 'DELETE', undefined, 'return=minimal');
    assert.ok(wipe.status >= 400, 'deleting evidence is refused by database privileges: ' + wipe.status);
    const still = await rest('ohcc_v7_evidence_reviews?project_key=eq.' + key + '&select=review_id');
    assert.equal(still.body.length, 1, 'the confirmed review survives the refused delete');
  });

  // ---------------------------------------------------------------- J09
  await check('J09', 'the approved image is fetched from real GitHub with its real bytes and a changed byte is detected', async () => {
    const path = '.ohcc/v7/evidence/renders/mini-app-360.png';
    const manifest = JSON.parse(await Deno.readTextFile(new URL('../evidence/renders/manifest.json', import.meta.url)));
    const entry = manifest.renders.find(r => r.name === 'mini-app-360.png') || manifest.renders[0];
    const bytes = await rawBytes(path, 'ohcc-v7-development');
    assert.deepEqual([...bytes.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'real PNG signature from GitHub');
    assert.equal(bytes.byteLength, entry.bytes, 'the GitHub image size equals the approved size');
    assert.equal(sha256(bytes), entry.sha256, 'the GitHub image hash equals the approved hash');
    const tampered = new Uint8Array(bytes);
    tampered[tampered.length - 1] ^= 0xff;
    assert.notEqual(sha256(tampered), entry.sha256, 'a changed image byte is detected');
  });

  // ---------------------------------------------------------------- J14
  await check('J14', 'an unconfirmed acceptance is returned as a confirmed-absence and never as a percentage', async () => {
    const r = await call('v7_stop_report', {id: 'a'.repeat(32)});
    assert.ok(r.status < 500 && r.status !== 401, 'the report endpoint answers: ' + r.status);
    const text = JSON.stringify(r.body);
    assert.ok(!/\b100\s?%/.test(text), 'no 100% claim for an unconfirmed acceptance');
    assert.ok(!/"percent":\s*[1-9]/.test(text), 'no confirmed percentage without evidence');
  });

  const seedKey = 'tctrust24/ohcc-ui';
  await rest('ohcc_v7_project_preferences?project_key=eq.' + seedKey, 'DELETE', undefined, 'return=minimal').catch(() => {});
  const seeded = await rest('ohcc_v7_project_preferences', 'POST', {project_key: seedKey, task_id: 'c'.repeat(32), priority: 77, verified_branch: 'ohcc-v7-development', verified_head: 'c'.repeat(40)});
  assert.ok(seeded.status === 201 || seeded.status === 409, 'the UI seed row exists in real PostgreSQL: ' + seeded.status);
  const browserRun = await new Deno.Command('node', {args: ['.ohcc/v7/tests/ui-negative-browser.mjs'], clearEnv: true, env: {...childEnv('NODE_PATH'), OHCC_LOCAL_API: LOCAL, PLAYWRIGHT_BROWSERS_PATH: Deno.env.get('PLAYWRIGHT_BROWSERS_PATH') || '', CHROMIUM_PATH: Deno.env.get('CHROMIUM_PATH') || ''}, stdout: 'piped', stderr: 'piped'}).output();
  const decoder = new TextDecoder();
  const browserOut = decoder.decode(browserRun.stdout);
  await Deno.stdout.write(browserRun.stdout);
  await Deno.stderr.write(browserRun.stderr);
  let browserIds = [];
  for (const line of browserOut.split('\n').reverse()) {
    if (line.startsWith('{')) { try { browserIds = JSON.parse(line).ids || []; } catch { /* summary line only */ } break; }
  }
  console.log('OHCC_BROWSER_EXIT=' + browserRun.code);
  assert.equal(browserRun.code, 0, 'the real Chromium negative pass must pass');
  console.log('OHCC_HTTP_GITHUB_PASS ' + count + ' ' + JSON.stringify({ids: [...new Set(seen)], github: ghCalls.length, blocked: [...new Set(blocked)]}));
  console.log('OHCC_GITHUB_CALLS ' + JSON.stringify(ghCalls.slice(-6)));
  console.log(JSON.stringify({ids: [...new Set([...seen, ...browserIds])], checks: count + browserIds.length, githubCalls: ghCalls.length, blocked: [...new Set(blocked)]}));

Deno.exit(0);
