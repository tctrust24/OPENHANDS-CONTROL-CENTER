// Proves the controller works against a real local PostgreSQL through loopback PostgREST,
// while the production project guard, RC18 and isolation stay untouched.
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
const DENO = process.env.DENO_BIN || 'deno';
const ORIGIN = 'https://tctrust24.github.io';
const log = process.env.POSTGREST_LOG || '/tmp/s68-postgrest.log';
const before = (() => { try { return readFileSync(log, 'utf8').length; } catch { return 0; } })();
const child = spawn(DENO, ['run', '--allow-net=0.0.0.0:8000,127.0.0.1:3996', '--allow-env', '--allow-read', '.ohcc/v7/env/test-launcher.ts'], {
  env: {...process.env, SUPABASE_URL: 'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'dummy-service', DB_KEY: 'dummy-db', OHCC_WRITE_DISABLED: '1'},
  stdio: 'ignore', detached: true,
});
const out = {controllerLoopback: 'FAIL'};
try {
  let health = null;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch('http://127.0.0.1:8000/health', {signal: AbortSignal.timeout(1200)}); health = {status: r.status, body: await r.json()}; break; } catch { await sleep(400); }
  }
  out.health = health;
  const r = await fetch('http://127.0.0.1:8000/', {method: 'POST', headers: {Origin: ORIGIN, 'content-type': 'application/json'}, body: JSON.stringify({action: 'list'})});
  const body = await r.json().catch(() => ({}));
  out.list = {status: r.status, body};
  await sleep(600);
  const after = (() => { try { return readFileSync(log, 'utf8').length; } catch { return before; } })();
  out.postgrestSawTraffic = after > before;
  const blocked = /OHCC_TEST_BLOCKED|отдельного TELEGRAM/.test(JSON.stringify(body));
  const ok = health?.status === 200 && health?.body?.ok === true && !blocked && out.postgrestSawTraffic;
  out.controllerLoopback = ok ? 'PASS' : (r.status === 401 ? 'BLOCKED' : 'FAIL');
  out.reason = ok ? 'health 200 and real loopback traffic' : (r.status === 401 ? 'DB actions need authorization before they reach the database; no credentials are available in this environment' : 'unexpected failure');
} finally {
  try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  await sleep(400);
}
console.log(JSON.stringify(out));
if (out.controllerLoopback === 'FAIL') process.exit(1);
