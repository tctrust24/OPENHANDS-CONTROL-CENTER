// G02/G03/G07/G08/G09/G10 through the real handler over real HTTP, real PostgREST and real
// PostgreSQL: a defect is created, handed to the existing developer, fixed, verified, included in
// a real build archive and closed/reopened, and every state is read back from the database.
import assert from 'node:assert/strict';
import {qaRequest,qaContent} from './fixtures/defect-qa-fixture.mjs';
import {createHmac} from 'node:crypto';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {createHash} from 'node:crypto';

const target = 'https://ebhvdcncwxymbonwonzh.supabase.co';
let root = 'http://127.0.0.1:0';
const local = 'http://127.0.0.1:8000';
const bot = 'synthetic-bot';
const fixture=JSON.parse(readFileSync('.ohcc/v7/tests/fixtures/cc7-published-build-pins.json','utf8'));
const repo=fixture.repository,fixCommit=fixture.source,buildCommit=fixture.source,artifactCommit=fixture.artifact;
const pgport = Deno.env.get('PGPORT') || '55432';
const pgdb = Deno.env.get('OHCC_QA_DB') || 'ohcc_int';

const env = {
  SUPABASE_URL: target, TELEGRAM_BOT_TOKEN: bot, TELEGRAM_OWNER_ID: '123',
  TELEGRAM_WEBHOOK_SECRET: 'synthetic-webhook', OPENHANDS_API_KEY: 'synthetic-oh',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-db', OHCC_V7_DEFECTS_ENABLED: 'true',
  OHCC_WRITE_DISABLED: 'false',
};
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);

// Deno 2.9 cannot spawn through node:child_process here, so every child runs via Deno.Command
// with an explicit, minimal environment and an absolute path.
const PATH = Deno.env.get('PATH') || '/usr/local/bin:/usr/bin:/bin';
const HOME = Deno.env.get('HOME') || '/tmp';
function which(name) {
  for (const dir of PATH.split(':')) {
    const candidate = join(dir, name);
    try { statSync(candidate); return candidate; } catch { /* keep looking */ }
  }
  throw Error('command not found: ' + name);
}
async function run(name, args) {
  const out = await new Deno.Command(which(name), {args, stdout: 'piped', stderr: 'piped', clearEnv: true,
    env: {PATH, HOME, LC_ALL: 'C.UTF-8'}}).output();
  return {code: out.code, stdout: new TextDecoder().decode(out.stdout), stderr: new TextDecoder().decode(out.stderr)};
}
async function psql(sql, database = pgdb) {
  const r = await run('psql', ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', database, '-v', 'ON_ERROR_STOP=1', '-tAc', sql]);
  if (r.code !== 0) throw Object.assign(Error('psql failed: ' + r.stderr.trim()), {stderr: r.stderr});
  return r.stdout.trim();
}

// Use the original published ZIP at the actual artifact commit, never a 3-file
// local fixture or the later stale branch HEAD. Git blobs and compare pins were
// captured from read-only GitHub; the handler revalidates all bytes against them.
const dir=mkdtempSync(join(tmpdir(),'ohcc-g09-db-'));
async function gitBytes(path){
 const arg=artifactCommit+':'+path;
 const r=await new Deno.Command(which('git'),{args:['show',arg],stdout:'piped',stderr:'piped',clearEnv:true,env:{PATH,HOME}}).output();
 if(r.code!==0)throw Error('Missing published artifact commit in Git checkout: '+artifactCommit);
 return r.stdout;
}
const manifestBytes=await gitBytes('dist/manifest.json'),bytes=await gitBytes('dist/ohcc-test.zip');
const entry=JSON.parse(new TextDecoder().decode(manifestBytes));
assert.equal(entry.testedCommit,buildCommit);
const blobs=new Map([[fixture.artifactTree.tree.find(x=>x.path==='dist/manifest.json').sha,manifestBytes],[fixture.artifactTree.tree.find(x=>x.path==='dist/ohcc-test.zip').sha,bytes]]);
for(const [sha,raw] of blobs)assert.equal(createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex'),sha);
const buildRequest={artifactCommit,buildSha:buildCommit,version:entry.version,artifactSha256:entry.sha256};
let compare = 'identical',qaMode='normal';
const upstreamFetch = globalThis.fetch.bind(globalThis);
const response = x => Response.json(x);
const json = x => ({...x, contentType: 'application/json'});
globalThis.fetch = async (input, opts = {}) => {
  const u = new URL(input);
  if (u.origin === local) return upstreamFetch(input, opts);
  if (u.hostname === 'api.github.com' && opts.method !== 'POST') {
    if(u.pathname.includes('/contents/')){const [r,path]=u.pathname.slice('/repos/'.length).split('/contents/');const a=u.searchParams.get('ref')===fixture.artifact?qaContent(r,decodeURIComponent(path),qaMode):null;return a?response(a):Response.json({}, {status:404});}
    if(u.pathname.includes('/git/trees/')){
      const sha=u.pathname.split('/').pop();const tree=sha===fixture.source?fixture.sourceTree:sha===fixture.artifact?fixture.artifactTree:sha===fixture.stale?fixture.staleTree:null;
      return tree?response(tree):Response.json({}, {status: 404});
    }
    if(u.pathname.includes('/git/blobs/')){
      const sha=u.pathname.split('/').pop(),raw=blobs.get(sha);if(!raw)return Response.json({}, {status:404});
      const content=Buffer.from(raw).toString('base64');return response({sha,size:raw.length,encoding:'base64',content});
    }
    if (u.pathname.includes('/compare/')) {
      const [base, head] = u.pathname.split('/compare/')[1].split('...');
      if (compare === 'behind') return response({status: 'behind', base_commit: {sha: head}, merge_base_commit: {sha: head}, behind_by: 1, ahead_by: 0});
      const data=base===fixture.source&&head===fixture.artifact?fixture.sourceArtifact:base===fixture.source&&head===fixture.source?fixture.sourceSame:base===fixture.source&&head===fixture.stale?fixture.sourceStale:null;
      return data?response(data):Response.json({}, {status:404});
    }
    return Response.json({}, {status: 404});
  }
  if (u.origin === target && u.pathname.startsWith('/rest/v1/')) {
    const headers = new Headers(opts.headers);
    headers.delete('authorization');
    headers.delete('apikey');
    return upstreamFetch(root + u.pathname.slice('/rest/v1'.length) + u.search, {...opts, headers});
  }
  throw Error('Forbidden upstream: ' + (opts.method || 'GET') + ' ' + u.hostname + u.pathname);
};

const serve = Deno.serve.bind(Deno);
Deno.serve = fn => serve({hostname: '127.0.0.1', port: 8000}, fn);
await import('../../../supabase/functions/openhands-control-center/index.ts');

function signed() {
  const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({id: 123})});
  const secret = createHmac('sha256', 'WebAppData').update(bot).digest();
  p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return p.toString();
}
async function call(action, data = {}) {
  const r = await upstreamFetch(local + '/functions/v1/openhands-control-center', {
    method: 'POST', body: JSON.stringify({initData: signed(), action, id: 'a'.repeat(32), ...data}),
  });
  return {status: r.status, ...(await r.json())};
}

let restPid = 0;
async function freePort() {
  const listener = Deno.listen({hostname: '127.0.0.1', port: 0});
  const port = listener.addr.port;
  listener.close();
  return port;
}

let count = 0;
async function check(id, name, fn) {
  await fn();
  count++;
  console.log('PASS', id, name);
}

await psql('create schema if not exists public', 'postgres');
{
  const r = await run('psql', ['-h', '127.0.0.1', '-p', pgport, '-U', 'openhands', '-d', pgdb, '-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/ohcc-v7-defects.sql']);
  if (r.code !== 0) throw Error('schema load failed: ' + r.stderr.slice(0, 300));
}
await psql('grant usage on schema public to service_role');
await psql('grant all on ohcc_v7_defects to service_role');
await psql("notify pgrst, 'reload schema'");
await psql('delete from ohcc_v7_defects');
await psql('delete from ohcc_v7_defect_counters');

try {
// The suite owns its PostgREST instance: a shared one can point at another database and answer
// 404 for a table that lives here, which would look like a handler fault.
const restPort = await freePort();
root = 'http://127.0.0.1:' + restPort;
const rest = new Deno.Command(which('postgrest'), {
  clearEnv: true, stdout: 'null', stderr: 'null',
  env: {PATH, HOME, PGRST_DB_URI: `postgresql://openhands@127.0.0.1:${pgport}/${pgdb}`, PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_ANON_ROLE: 'service_role', PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(restPort)},
}).spawn();
restPid = rest.pid;
let ready = false;
for (let i = 0; i < 60 && !ready; i++) {
  const r = await upstreamFetch(root + '/ohcc_v7_defects?select=number&limit=1').catch(() => null);
  ready = r !== null && r.status === 200;
  if (!ready) await new Promise(r => setTimeout(r, 250));
}
if (!ready) throw Error('PostgREST не отдаёт ohcc_v7_defects на порту ' + restPort);

await check('G02', 'the defect registry answers over real HTTP for one project only', async () => {
    const empty = await call('v7_defects', {projectKey: repo, op: 'list'});
    assert.equal(empty.status, 200, JSON.stringify(empty));
    assert.deepEqual(empty.defects, []);
    assert.equal(await psql("select count(*) from ohcc_v7_defects"), '0');
  });

  await check('G03', 'numbers are per project, monotonic and stored in PostgreSQL', async () => {
    const first = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'TEXT', reporter: 'owner'});
    assert.equal(first.status, 200, JSON.stringify(first));
    assert.equal(first.defect.number, '0001');
    assert.equal(first.defect.state, 'OPEN');
    const other = await call('v7_defects', {projectKey: 'tctrust24/Other', op: 'create', title: 'Другой проект', severity: 'MINOR', reporter: 'owner'});
    assert.equal(other.defect.number, '0001', 'each project has its own counter');
    const second = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Второй дефект', severity: 'MINOR', reporter: 'owner'});
    assert.equal(second.defect.number, '0002');
    assert.equal(await psql("select count(*) from ohcc_v7_defects where project_id='" + repo + "'"), '2');
    assert.equal(await psql("select state from ohcc_v7_defects where project_id='" + repo + "' and number='0002'"), 'OPEN');
  });

  await check('G05', 'an attachment is kept with its hash and a voice defect without a transcript is refused', async () => {
    const shot = 'a'.repeat(64);
    const withFile = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Скриншот с ошибкой', severity: 'MINOR', kind: 'VISUAL', reporter: 'owner',
      attachments: [{name: 'screen.png', size: 1024, sha256: shot}]});
    assert.equal(withFile.status, 200, JSON.stringify(withFile));
    assert.equal(await psql("select payload->'attachments'->0->>'sha256' from ohcc_v7_defects where number='" + withFile.defect.number + "'"), shot);
    const voice = await call('v7_defects', {projectKey: repo, op: 'create', title: 'Голосовой дефект', severity: 'MINOR', kind: 'VOICE', reporter: 'owner'});
    assert.equal(voice.status, 400);
    assert.equal(await psql("select count(*) from ohcc_v7_defects where number='0004'"), '0');
  });

  await check('G07', 'the defect is handed to the named existing developer and a second assignment is refused', async () => {
    const handed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'owner-777'});
    assert.equal(handed.status, 200, JSON.stringify(handed));
    assert.equal(handed.defect.state, 'ASSIGNED');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'ASSIGNED');
    assert.equal(await psql("select payload->>'developer' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'owner-777');
    const again = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'other'});
    assert.equal(again.status, 400);
    assert.equal(await psql("select payload->>'developer' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'owner-777');
  });

  await check('G08', 'a fix is a claim only: QA needs evidence and a FAIL reopens the stored defect', async () => {
    const early = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'PASS', evidence: 'log'});
    assert.equal(early.status, 400, 'a verification before a fix is refused');
    const short = await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: 'short'});
    assert.equal(short.status, 400);
    const fixed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: fixCommit});
    assert.equal(fixed.status, 200, JSON.stringify(fixed));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'FIXED');
    const noEvidence = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'PASS'});
    assert.equal(noEvidence.status, 400);
    assert.equal((await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', result: 'FAIL', evidence: '   '})).status,400);
    const proof=qaRequest(repo,'0001',fixCommit,'PASS','negative',artifactCommit);
    for(const [label,extra] of [
      ['free text',{result:'PASS',evidence:'arbitrary'}],
      ['wrong report digest',{...proof,qaProof:{...proof.qaProof,sha256:'0'.repeat(64)}}],
      ['wrong defect',qaRequest(repo,'0002',fixCommit,'PASS','wrong-defect',artifactCommit)],
      ['wrong result',{...proof,result:'FAIL'}],
      ['unapproved',{...proof,qaProof:{...proof.qaProof,approved:false}}],
    ]){const r=await call('v7_defects',{projectKey:repo,number:'0001',op:'verify',...extra});assert.equal(r.status,400,label+JSON.stringify(r));}
    qaMode='qa_bad_log';assert.equal((await call('v7_defects',{projectKey:repo,number:'0001',op:'verify',...proof})).status,400);qaMode='qa_missing';assert.equal((await call('v7_defects',{projectKey:repo,number:'0001',op:'verify',...proof})).status,400);qaMode='normal';
    compare='behind';assert.equal((await call('v7_defects',{projectKey:repo,number:'0001',op:'verify',...proof})).status,400);compare='identical';
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),'FIXED');
    const failed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', ...qaRequest(repo,'0001',fixCommit,'FAIL','initial-fail',artifactCommit)});
    assert.equal(failed.defect.state, 'REOPENED');
    assert.equal(await psql("select payload->>'qaFailedEvidence' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),qaRequest(repo,'0001',fixCommit,'FAIL','initial-fail',artifactCommit).qaProof.path);
    assert.equal(await psql("select payload->'qaAttempts'->0->>'fixCommit' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),fixCommit);
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'REOPENED');
    assert.equal(await psql("select payload->>'fixCommit' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '');
    const reassigned = await call('v7_defects', {projectKey: repo, number: '0001', op: 'assign', developer: 'owner-777'});
    assert.equal(reassigned.status, 200);
    await call('v7_defects', {projectKey: repo, number: '0001', op: 'fix', commit: fixCommit});
    const verified = await call('v7_defects', {projectKey: repo, number: '0001', op: 'verify', ...qaRequest(repo,'0001',fixCommit,'PASS','retry-pass',artifactCommit)});
    assert.equal(verified.defect.state, 'VERIFIED');
    assert.equal(verified.defect.qaProof.reportCommit,artifactCommit);assert.equal(verified.defect.qaProof.testedCommit,fixCommit);assert.equal(verified.defect.qaProof.reviewer,'123');
    assert.equal(await psql("select payload->'qaProof'->>'logSha256' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),verified.defect.qaProof.logSha256);
    assert.equal(await psql("select jsonb_array_length(payload->'qaAttempts') from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),'2');
    assert.equal(await psql("select payload->'qaAttempts'->0->>'result' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),'FAIL');
    assert.equal(await psql("select payload->'qaAttempts'->1->>'result' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),'PASS');
  });

  await check('G09', 'inclusion in a build needs the real archive and the state is stored as IN_BUILD in PostgreSQL', async () => {
    const unproven = await call('v7_defects', {projectKey: repo, number: '0002', op: 'build', ...buildRequest});
    assert.equal(unproven.status, 400, 'a defect that was never verified cannot enter a build');
    const badVersion = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', ...buildRequest, version: 'v7'});
    assert.equal(badVersion.status, 400);
    compare = 'behind';
    const foreign = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', ...buildRequest});
    assert.equal(foreign.status, 400, 'a build that does not contain the fix is refused');
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'VERIFIED');
    compare = 'identical';
    const stale=await call('v7_defects',{projectKey:repo,number:'0001',op:'build',...buildRequest,artifactCommit:fixture.stale});
    assert.equal(stale.status,400,'actual later source drift must refuse stale published archive');
    const wrongHash=await call('v7_defects',{projectKey:repo,number:'0001',op:'build',...buildRequest,artifactSha256:'0'.repeat(64)});
    assert.equal(wrongHash.status,400);
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),'VERIFIED');
    const included = await call('v7_defects', {projectKey: repo, number: '0001', op: 'build', ...buildRequest});
    assert.equal(included.status, 200, JSON.stringify(included));
    assert.equal(included.defect.state, 'IN_BUILD');
    assert.equal(included.defect.build.artifactCommit,artifactCommit);
    assert.equal(included.defect.build.artifactSha256,entry.sha256);
    assert.equal(await psql("select payload->'build'->>'artifactCommit' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),artifactCommit);
    assert.equal(await psql("select payload->'build'->>'artifactSha256' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),entry.sha256);
    assert.equal(await psql("select payload->'build'->>'sourceSha256' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),entry.sourceSha256);
    assert.equal(await psql("select payload->'build'->>'crc32' from ohcc_v7_defects where number='0001' and project_id='"+repo+"'"),String(entry.crc32));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'IN_BUILD');
    assert.equal(await psql("select payload->'build'->>'buildSha' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), buildCommit);
    assert.equal(await psql("select payload->'build'->>'version' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '7.0.0');
    assert.equal(await psql("select payload->'history'->-1->>'state' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'IN_BUILD');
  });

  await check('G10', 'closing and reopening keep every state in the stored history', async () => {
    const reopenedNoReason = await call('v7_defects', {projectKey: repo, number: '0001', op: 'reopen'});
    assert.equal(reopenedNoReason.status, 400);
    assert.equal((await call('v7_defects', {projectKey: repo, number: '0001', op: 'close'})).status,400);
    assert.equal((await call('v7_defects', {projectKey: repo, number: '0001', op: 'close',reason:'   '})).status,400);
    const closed = await call('v7_defects', {projectKey: repo, number: '0001', op: 'close',reason:'Сборка проверена'});
    assert.equal(closed.status, 200, JSON.stringify(closed));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'CLOSED');
    const reopened = await call('v7_defects', {projectKey: repo, number: '0001', op: 'reopen', reason: 'Дефект вернулся'});
    assert.equal(reopened.status, 200, JSON.stringify(reopened));
    assert.equal(await psql("select state from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'REOPENED');
    const states = await psql("select string_agg(x->>'state', ',' order by ord) from ohcc_v7_defects, jsonb_array_elements(payload->'history') with ordinality as t(x, ord) where number='0001' and project_id='" + repo + "'");
    assert.equal(states, 'OPEN,ASSIGNED,FIXED,REOPENED,ASSIGNED,FIXED,VERIFIED,IN_BUILD,CLOSED,REOPENED');
    assert.equal(await psql("select payload->>'reopenedReason' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), 'Дефект вернулся');
    assert.equal(await psql("select payload->>'build' from ohcc_v7_defects where number='0001' and project_id='" + repo + "'"), '');
  });

  await check('G03-concurrency', 'twenty-four simultaneous defects get twenty-four different numbers', async () => {
    const concurrentRepo = 'tctrust24/Concurrent';
    const calls = Array.from({length: 24}, (_, i) => call('v7_defects', {projectKey: concurrentRepo, op: 'create', title: 'Параллельный дефект ' + i, severity: 'MINOR', kind: 'TEXT', reporter: 'owner'}));
    const answers = await Promise.all(calls);
    const numbers = answers.map(a => a.defect?.number).filter(Boolean).sort();
    assert.equal(answers.filter(a => a.status === 200).length, 24, 'every simultaneous defect is accepted: ' + JSON.stringify(answers.map(a => a.status)));
    assert.equal(new Set(numbers).size, 24, 'no number is handed out twice: ' + numbers.join(','));
    assert.deepEqual(numbers, Array.from({length: 24}, (_, i) => String(i + 1).padStart(4, '0')));
    assert.equal(await psql("select count(*) from ohcc_v7_defects where project_id='" + concurrentRepo + "'"), '24');
    assert.equal(await psql("select count(distinct number) from ohcc_v7_defects where project_id='" + concurrentRepo + "'"), '24');
  });

  await check('G03-big', 'numbering passes 9999 without collisions and the registry keeps numeric order', async () => {
    const bigRepo = 'tctrust24/Big';
    await psql("insert into ohcc_v7_defect_counters(project_id,last) values ('" + bigRepo + "',9998) on conflict (project_id) do update set last=9998");
    const made = [];
    for (const title of ['Девять тысяч девятьсот девяносто девять', 'Десять тысяч', 'Десять тысяч один']) {
      const answer = await call('v7_defects', {projectKey: bigRepo, op: 'create', title, severity: 'MINOR', kind: 'TEXT', reporter: 'owner'});
      assert.equal(answer.status, 200, JSON.stringify(answer));
      made.push(answer.defect.number);
    }
    assert.deepEqual(made, ['9999', '10000', '10001']);
    assert.equal(await psql("select last from ohcc_v7_defect_counters where project_id='" + bigRepo + "'"), '10001');
    assert.equal(await psql("select ohcc_v7_next_defect_number('" + bigRepo + "')"), '10002', 'direct SQL return beyond 9999 is numeric, not a fallback');
    assert.equal(await psql("select count(distinct number) from ohcc_v7_defects where project_id='" + bigRepo + "'"), '3');
    const listed = await call('v7_defects', {projectKey: bigRepo, op: 'list'});
    assert.deepEqual(listed.defects.map(d => d.number), ['10001', '10000', '9999'], 'the registry is ordered by number, not by text');
  });

  await check('G10-reasons', 'closing and reopening store their own reasons in the database history', async () => {
    const reasonsRepo = 'tctrust24/Reasons';
    const created = await call('v7_defects', {projectKey: reasonsRepo, op: 'create', title: 'Дефект с историей', severity: 'MAJOR', kind: 'TEXT', reporter: 'owner'});
    assert.equal(created.status, 200, JSON.stringify(created));
    const number = created.defect.number;
    await call('v7_defects', {projectKey: reasonsRepo, number, op: 'assign', developer: 'owner-777'});
    await call('v7_defects', {projectKey: reasonsRepo, number, op: 'fix', commit: fixCommit});
    await call('v7_defects', {projectKey: reasonsRepo, number, op: 'verify', ...qaRequest(reasonsRepo,number,fixCommit,'PASS','reasons-pass',artifactCommit)});
    const built = await call('v7_defects', {projectKey: reasonsRepo, number, op: 'build', ...buildRequest});
    assert.equal(built.status, 200, JSON.stringify(built));
    const closed = await call('v7_defects', {projectKey: reasonsRepo, number, op: 'close', reason: 'Сборка принята владельцем'});
    assert.equal(closed.status, 200, JSON.stringify(closed));
    assert.equal(closed.defect.closeReason, 'Сборка принята владельцем');
    const reopened = await call('v7_defects', {projectKey: reasonsRepo, number, op: 'reopen', reason: 'Дефект снова виден на проде'});
    assert.equal(reopened.status, 200, JSON.stringify(reopened));
    assert.equal(reopened.defect.reopenedReason, 'Дефект снова виден на проде');
    assert.equal(await psql("select payload->'history'->-2->>'reason' from ohcc_v7_defects where project_id='" + reasonsRepo + "' and number='" + number + "'"), 'Сборка принята владельцем');
    assert.equal(await psql("select payload->'history'->-1->>'reason' from ohcc_v7_defects where project_id='" + reasonsRepo + "' and number='" + number + "'"), 'Дефект снова виден на проде');
    assert.equal(await psql("select payload->'history'->-2->>'state' from ohcc_v7_defects where project_id='" + reasonsRepo + "' and number='" + number + "'"), 'CLOSED');
    assert.equal(await psql("select payload->'history'->-1->>'state' from ohcc_v7_defects where project_id='" + reasonsRepo + "' and number='" + number + "'"), 'REOPENED');
    const empty = await call('v7_defects', {projectKey: reasonsRepo, number, op: 'reopen'});
    assert.equal(empty.status, 400, 'a reopening without a reason is refused');
  });

  await check('G09-db-guard', 'the database itself refuses a row whose state disagrees with its payload', async () => {
    let refused = false;
    try {
      await psql(`insert into ohcc_v7_defects(project_id,number,payload,state) values ('${repo}','9999','{"state":"OPEN"}'::jsonb,'IN_BUILD')`);
    } catch (error) {
      refused = /ohcc_v7_defects_state_matches_payload|violates check constraint/i.test(String(error.stderr || error.message));
    }
    assert.equal(refused, true, 'the constraint is installed and enforced by PostgreSQL');
    assert.equal(await psql("select count(*) from ohcc_v7_defects where number='9999' and project_id='" + repo + "'"), '0');
    let missingProof=false;try{await psql(`insert into ohcc_v7_defects(project_id,number,payload,state) values ('${repo}','9998','{"state":"IN_BUILD"}'::jsonb,'IN_BUILD')`)}catch(error){missingProof=/ohcc_v7_defects_verified_build|violates check constraint/i.test(String(error.stderr||error.message))}
    assert.equal(missingProof,true);
    assert.equal(await psql("select count(*) from ohcc_v7_defects where number='9998' and project_id='" + repo + "'"),'0');
  });
} finally {
  if (restPid) try { Deno.kill(restPid, 'SIGTERM'); } catch { /* already gone */ }
  rmSync(dir, {recursive: true, force: true});
  await psql('delete from ohcc_v7_defects');
  await psql('delete from ohcc_v7_defect_counters');
}

console.log(JSON.stringify({ids: ['G02', 'G03', 'G05', 'G07', 'G08', 'G09', 'G10', 'G03-concurrency', 'G03-big', 'G10-reasons', 'G09-db-guard'], checks: count}));
Deno.exit(0);
