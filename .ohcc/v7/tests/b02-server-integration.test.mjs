// B02 server integration. The Deno edge runtime and PostgreSQL are not present
// in this sandbox, so this asserts the wiring statically and exercises the
// same guard on provider-shaped data. It is NOT an independent acceptance.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectCatalog, verifyProjectIdentity} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const src = await readFile(new URL('../../../supabase/functions/openhands-control-center/index.ts', import.meta.url), 'utf8');
let passed = 0; const failed = [];
const t = (n, fn) => { try { fn(); passed += 1; } catch (e) { failed.push(n + ': ' + e.message); } };
t('guard imported', () => assert.match(src, /import \{[^}]*verifyProjectIdentity[^}]*\} from "\.\/v7\/catalog\.mjs"/));
t('guard runs before preference write', () => {
  const g = src.indexOf('verifyProjectIdentity(catalog,choice.projectKey,p.developer');
  const w = src.indexOf('await db("ohcc_v7_project_preferences",{on_conflict:"project_key"}');
  assert.ok(g > 0 && w > 0 && g < w, 'guard must precede the write');
});
t('guard uses provider session developer', () => assert.match(src, /p\.developer/));
t('request body is not the identity source', () => assert.doesNotMatch(src, /verifyProjectIdentity\([^)]*body\.developer/));
const cat = projectCatalog([
  {id:'s1', repository:'tctrust24/Repo', branch:'dev', execution:'RUNNING', sandbox:'RUNNING', developer:'openhands'},
  {id:'s2', repository:'tctrust24/Repo', branch:'dev2', execution:'RUNNING', sandbox:'RUNNING', developer:'openhands'},
  {id:'s3', repository:'tctrust24/Anon', branch:'main', execution:'RUNNING', sandbox:'RUNNING'},
]);
t('ambiguous active sessions of one repo refused without selection', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/repo', 'openhands'), /требуется выбор/);
});
t('provider session without developer refused', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/anon', 'openhands'), /не подтверждён каталогом/);
});
t('identity is not inherited from another session', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/anon', 'openhands', {selectedId:'s3'}), /не подтверждён каталогом/);
});
t('explicit provider session accepted', () => {
  assert.equal(verifyProjectIdentity(cat, 'tctrust24/repo', 'openhands', {selectedId:'s2', repository:'tctrust24/Repo', branch:'dev2'}).verified, true);
});
console.log(JSON.stringify({asserted: passed + failed.length, passed, failed, runtime:'STATIC+UNIT (no Deno/DB)'}));
if (failed.length) process.exit(1);
