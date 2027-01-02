import assert from 'node:assert/strict';
import {projectCatalog, discoverCatalog, verifyProjectIdentity} from '../../../supabase/functions/openhands-control-center/v7/catalog.mjs';
const sessions = [
  {id:'s1', repository:'tctrust24/Repo', branch:'main', execution:'FINISHED', sandbox:'PAUSED', developer:'openhands'},
  {id:'s2', repository:'tctrust24/Repo', branch:'dev', execution:'RUNNING', sandbox:'RUNNING', developer:'openhands'},
  {id:'s3', repository:'tctrust24/Other', branch:'main', execution:'RUNNING', sandbox:'RUNNING', developer:'a'},
  {id:'s4', repository:'tctrust24/Other', branch:'dev', execution:'RUNNING', sandbox:'RUNNING', developer:'b'},
];
const cat = projectCatalog(sessions);
let passed = 0; const failed = [];
const t = async (name, fn) => { try { await fn(); passed += 1; } catch (e) { failed.push(name + ': ' + e.message); } };
await t('B01 splits active and archived per project', () => {
  const p = cat.projects.find(x => x.key === 'tctrust24/repo');
  assert.deepEqual(p.activeIds.sort(), ['s2']);
  assert.equal(p.sessions.length, 2);
  assert.equal(cat.projects.length, 2);
});
await t('B02 identity verified for matching developer', () => {
  assert.equal(verifyProjectIdentity(cat, 'tctrust24/repo', 'openhands').verified, true);
});
await t('B02 wrong developer refused', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/repo', 'someone'), /не совпадает/);
});
await t('B02 ambiguous developer refused', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/other', 'a'), /несколько разработчиков/);
});
await t('B02 missing developer refused', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'tctrust24/repo', ''), /не указан/);
});
await t('B02 unknown project refused', () => {
  assert.throws(() => verifyProjectIdentity(cat, 'x/y', 'openhands'), /не найден/);
});
await t('B02 broken repository goes to unresolved', () => {
  const c = projectCatalog([{id:'z', repository:'not-a-repo', branch:'main'}]);
  assert.equal(c.projects.length, 0);
  assert.equal(c.unresolved.length, 1);
});
await t('B04 pagination walks all pages', async () => {
  const pages = { '': {projects:[sessions[0]], next:'p2'}, p2:{projects:[sessions[1]], next:null} };
  const c = await discoverCatalog(async cur => pages[cur]);
  assert.equal(c.sessionCount, 2);
});
await t('B04 cursor loop refused', async () => {
  await assert.rejects(() => discoverCatalog(async () => ({projects:[], next:'same'})), /Повтор курсора|Лимит/);
});
console.log(JSON.stringify({asserted: passed + failed.length, passed, failed}));
if (failed.length) process.exit(1);
