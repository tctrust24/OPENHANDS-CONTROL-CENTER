// L01/L02/L04/L08: the journal route must be read-only, owner-gated,
// project-isolated, bounded and must redact secrets before returning rows.
// DB persistence is NOT verified here: the sandbox has no PostgreSQL client.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const src = await readFile(new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url), 'utf8');
const start = src.indexOf('if(body.action==="v7_journal")');
assert.ok(start > 0, 'journal route exists');
const route = src.slice(start, src.indexOf('if(body.action==="v7_report_history"', start));
const check = async (id, fn) => { try { await fn(); console.log('PASS', id); } catch (e) { console.log('FAIL', id, e.message); process.exitCode = 1; } };
await check('L01-journal-readonly', async () => {
  assert.match(route, /readOnly:true/);
  assert.doesNotMatch(route, /\b(insert|update|delete|upsert)\b/i, 'no write path in the journal route');
});
await check('L02-journal-owner-gate', async () => {
  assert.match(route, /OHCC_OWNER_TELEGRAM_ID/);
  assert.match(route, /Журнал доступен только владельцу/);
  assert.ok(route.indexOf('owner') < route.indexOf('db("ohcc_v7_events"'), 'owner check precedes any read');
});
await check('L04-journal-project-isolation', async () => {
  assert.match(route, /task_id:"eq\."\+id/);
  assert.match(route, /await rawProject\(id\)/);
});
await check('L08-journal-bounded-and-redacted', async () => {
  assert.match(route, /Math\.min\(Math\.max\(Number\(body\.limit\?\?20\)\|\|20,1\),50\)/);
  assert.match(route, /redact\(payload\[key\]\)\.text/);
  assert.match(route, /sources:\[\.\.\.new Set/);
});
console.log(JSON.stringify({dbPersistence:'NOT_VERIFIED_NO_PSQL'}));
