// Reproduces the controller connectivity gate on the real handler process.
// It does not weaken the gate: a foreign project is refused, the dedicated one answers.
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';

const DENO = process.env.DENO_BIN || 'deno';
const FILE = 'supabase/functions/openhands-control-center/index.ts';

async function freePort() {
  for (let i = 0; i < 30; i++) {
    try { await fetch('http://127.0.0.1:8000/health', {signal: AbortSignal.timeout(400)}); await sleep(400); }
    catch { return true; }
  }
  return false;
}
async function probe(env, url) {
  await freePort();
  const child = spawn(DENO, ['run', '--allow-all', FILE], {env: {...process.env, ...env}, stdio: 'ignore', detached: true});
  try {
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(url, {signal: AbortSignal.timeout(1500)});
        return {status: r.status, body: await r.json()};
      } catch { await sleep(400); }
    }
    return {status: 0, body: {error: 'handler did not start'}};
  } finally {
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    try { child.kill('SIGKILL'); } catch {}
    await sleep(600);
  }
}

const key = 'local-test-key';
const foreign = await probe({SUPABASE_URL: 'http://127.0.0.1:3996', SUPABASE_SERVICE_ROLE_KEY: key, DB_KEY: key}, 'http://127.0.0.1:8000/health');
const dedicated = await probe({SUPABASE_URL: 'https://ebhvdcncwxymbonwonzh.supabase.co', SUPABASE_SERVICE_ROLE_KEY: key, DB_KEY: key}, 'http://127.0.0.1:8000/health');

const gate = foreign.status === 503 && /отдельного TELEGRAM-CONTROL-CENTER/.test(String(foreign.body?.error || ''));
const live = dedicated.status === 200 && dedicated.body?.ok === true && dedicated.body?.policy === 'APPROVED_ONLY';
const ok = gate && live;
console.log(JSON.stringify({
  controllerConnectivity: ok ? 'PASS' : 'FAIL',
  foreignProject: foreign,
  dedicatedProject: dedicated,
  blocker: gate ? 'OHCC refuses any project other than the dedicated one (index.ts guard); a test project needs owner authorization to change, so it is not bypassed' : 'gate not reproduced',
}));
if (!ok) process.exit(1);
