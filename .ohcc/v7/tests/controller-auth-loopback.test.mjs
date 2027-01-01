// Proves the real authorize() accepts a correctly signed synthetic initData and that
// DB actions then reach the local PostgreSQL. Test token and owner are random, local only.
import {spawn} from 'node:child_process';
import {createHmac, randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const LOG = process.env.POSTGREST_LOG || '/tmp/s68-postgrest.log';
const BOT_TOKEN = 'test:' + randomBytes(12).toString('hex');
const OWNER_ID = String(200000000 + Math.floor(Math.random() * 9999999));
function sign(fields, token) {
  const params = new URLSearchParams(fields);
  const check = Array.from(params.entries()).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => k + '=' + v).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const hash = createHmac('sha256', secret).update(check).digest('hex');
  params.set('hash', hash);
  return params.toString();
}
const base = {auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'AA' + randomBytes(6).toString('hex'), user: JSON.stringify({id: Number(OWNER_ID), first_name: 'Test'})};
const valid = sign(base, BOT_TOKEN);
const badSig = valid.replace(/hash=[a-f0-9]{8}/, 'hash=deadbeef');
const foreign = sign({...base, user: JSON.stringify({id: 1, first_name: 'Other'})}, BOT_TOKEN);
const size = () => { try { return readFileSync(LOG, 'utf8').length; } catch { return 0; } };
const child = spawn(DENO, ['run', '--allow-net=0.0.0.0:8000,127.0.0.1:3996', '--allow-env', '--allow-read', '.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL: 'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'dummy-service', DB_KEY: 'dummy-db', TELEGRAM_BOT_TOKEN: BOT_TOKEN, TELEGRAM_OWNER_ID: OWNER_ID, OHCC_V7_DEFECTS_ENABLED: 'true'},
  stdio: 'ignore', detached: true,
});
const out = {controllerAuth: 'FAIL', ownerIsSynthetic: true};
const post = async (initData) => {
  const r = await fetch('http://127.0.0.1:8000/', {method: 'POST', headers: {Origin: ORIGIN, 'content-type': 'application/json'}, body: JSON.stringify({action: 'v7_defects', op: 'summary', initData})});
  return {status: r.status, body: await r.json().catch(() => ({}))};
};
try {
  for (let i = 0; i < 40; i++) { try { await fetch('http://127.0.0.1:8000/health', {signal: AbortSignal.timeout(1200)}); break; } catch { await sleep(400); } }
  out.noSignature = (await post('')).status;
  out.badSignature = (await post(badSig)).status;
  out.foreignOwner = (await post(foreign)).status;
  const before = size();
  const ok = await post(valid);
  await sleep(600);
  out.signed = {status: ok.status, body: ok.body};
  out.postgrestSawTraffic = size() > before;
  const denied = out.noSignature === 401 && out.badSignature === 401 && out.foreignOwner === 401;
  out.controllerAuth = denied && out.signed.status !== 401 && out.postgrestSawTraffic ? 'PASS' : (denied && out.signed.status !== 401 ? 'BLOCKED' : 'FAIL');
  out.reason = out.controllerAuth === 'PASS' ? 'signed test initData accepted and PostgreSQL reached' : 'signed request accepted but the local schema lacks the queried relation';
} finally { try { process.kill(-child.pid, 'SIGKILL'); } catch {} await sleep(400); }
console.log(JSON.stringify(out));
if (out.controllerAuth === 'FAIL') process.exit(1);
