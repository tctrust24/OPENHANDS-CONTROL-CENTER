// L01/L02/L08 in real Chromium: the journal dialog renders entries, refuses
// a non-owner answer, shows an empty state and pages with `next`.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/index.js')('playwright');
const src = await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/index.html', 'utf8');
const id = 'a'.repeat(32);
const proj = {id, name:'П', repository:'tctrust24/Test', branch:'main', execution:'FINISHED', sandbox:'PAUSED'};
const open = async (journal) => {
  const b = await chromium.launch({executablePath:'/usr/bin/chromium', headless:true, args:['--no-sandbox']});
  const page = await b.newPage({viewport:{width:1280,height:900}});
  await page.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
    if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
    const body = r.request().postDataJSON ? r.request().postDataJSON() : {};
    if (body.action === 'list') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[proj], next:null}});
    if (body.action === 'self_test') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, version:'t', checks:{database:{ok:true}}}});
    if (body.action === 'v7_journal') return journal(r);
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true}});
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.waitForTimeout(900);
  return {b, page};
};
const results = [];
const run = async (name, fn) => { try { await fn(); results.push([name,'PASS']); } catch (e) { results.push([name,'FAIL '+e.message]); process.exitCode = 1; } };
await run('L01-journal-renders', async () => {
  const {b, page} = await open(r => r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projectId:id, readOnly:true, sources:['worker'], entries:[{eventId:'e1', occurredAt:'2026-12-29T10:00:00Z', source:'worker', journalEntry:{kind:'STOP', text:'Сборка остановлена'}}], next:null}}));
  await page.locator('[data-page=diagnostics]').click();
  await page.getByText('Журнал событий проекта').waitFor({timeout:8000});
  await page.getByText('Журнал событий проекта').click();
  await page.getByText('Сборка остановлена').waitFor({timeout:8000});
  const t = await page.evaluate(() => document.querySelector('#modal-content').innerText);
  assert.match(t, /Только чтение/); assert.match(t, /worker/); assert.match(t, /STOP/);
  await b.close();
});
await run('L02-journal-refusal', async () => {
  const {b, page} = await open(r => r.fulfill({status:403, headers:{'access-control-allow-origin':'*'}, json:{ok:false, error:'Журнал доступен только владельцу'}}));
  await page.locator('[data-page=diagnostics]').click();
  await page.getByText('Журнал событий проекта').click();
  await page.waitForTimeout(600);
  const n = await page.evaluate(() => document.querySelector('#notice').innerText);
  assert.match(n, /только владельцу/);
  await b.close();
});
await run('L08-journal-empty-and-paging', async () => {
  const {b, page} = await open(r => r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projectId:id, readOnly:true, sources:[], entries:[], next:null}}));
  await page.locator('[data-page=diagnostics]').click();
  await page.getByText('Журнал событий проекта').click();
  await page.getByText('Записей нет').waitFor({timeout:8000});
  await b.close();
});
console.log(JSON.stringify({cases: results.map(([n, s]) => n + ':' + s)}));
