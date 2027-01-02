// G02/G03 local contract smoke. The server double is a FIXTURE, not live data.
// Weakness fixed: the page set must be exactly nine unique pages, each screen must
// differ from the previous one, and errors raised before the first click count.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
let playwright;
for(const root of [import.meta.url,join(process.env.OHCC_ENV_PREFIX||'/workspace/.ohcc-env','nodeqa','node_modules','index.js')]){
  try {playwright=createRequire(root)('playwright');break;}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
}
if(!playwright){console.error('BLOCKED: Playwright is not installed');process.exit(77);}
const {chromium}=playwright;
let executablePath;
for(const path of [process.env.CHROMIUM_PATH,chromium.executablePath(),'/usr/bin/chromium'].filter(Boolean)){
  try{await access(path,constants.X_OK);const probe=spawnSync(path,['--version'],{timeout:5000,encoding:'utf8'});if(probe.status===0){executablePath=path;break;}}catch{}
}
if(!executablePath){console.error('BLOCKED: Chromium binary is not installed');process.exit(77);}
const src = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const EXPECTED = {
  home:'Рабочий обзор', projects:'Проекты', reports:'Отчёты', commands:'Библиотека команд',
  builds:'Сборки', diagnostics:'Диагностика', 'action-confirmation':'Подтверждение действия',
  defects:'Дефекты', settings:'Настройки',
};
const failures = [];
const check = (name, fn) => { try { fn(); } catch (e) { failures.push(name + ': ' + e.message); } };
const b = await chromium.launch({executablePath, headless:true, args:['--no-sandbox']});
const page = await b.newPage({viewport:{width:390,height:844}});
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0,160)));
page.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text().slice(0,160)); });
await page.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
  if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
  return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, readOnly:true, projects:[], builds:[], next:null}});
});
await page.goto('http://ohcc.test/');
await page.waitForFunction(() => document.querySelectorAll('.nav button').length === 9, null, {timeout: 10000});
const pages = await page.evaluate(() => [...document.querySelectorAll('.nav button')].map(x => x.dataset.page));
check('exactly nine navigation pages', () => assert.equal(pages.length, 9));
check('navigation pages are unique', () => assert.equal(new Set(pages).size, pages.length));
check('navigation pages match the expected set', () => assert.deepEqual([...pages].sort(), Object.keys(EXPECTED).sort()));
const seen = new Map();
for (const p of pages) {
  await page.locator(`[data-page=${p}]`).click();
  // Wait for the panel content itself, not only the navigation marker: the
  // heading of this page must be on screen before the screen is read.
  await page.waitForFunction(
    ({want, head}) => document.querySelector('.nav button.current')?.dataset.page === want &&
      (document.querySelector('#screen h2')?.innerText ?? '').trim() === head,
    {want: p, head: EXPECTED[p]}, {timeout: 8000});
  const screen = await page.evaluate(() => {
    const s = document.querySelector('#screen');
    return {text: (s?.innerText ?? '').trim(), heading: (s?.querySelector('h2')?.innerText ?? '').trim(), current: document.querySelector('.nav button.current')?.dataset.page ?? null};
  });
  check(p + ' marked current in navigation', () => assert.equal(screen.current, p));
  check(p + ' renders its exact heading', () => assert.equal(screen.heading, EXPECTED[p]));
  check(p + ' screen differs from the previous one', () => {
    assert.ok(!seen.has(screen.text), 'screen text repeated from page ' + seen.get(screen.text));
    seen.set(screen.text, p);
  });
}
check('no runtime errors in the whole session', () => assert.deepEqual(errs, []));
// Negative control: the waiter must reject a heading that does not belong to the page.
await page.locator('[data-page=builds]').click();
let rejected = false;
try {
  await page.waitForFunction(
    () => (document.querySelector('#screen h2')?.innerText ?? '').trim() === 'Проекты',
    null, {timeout: 1200});
} catch { rejected = true; }
check('waiter rejects a mismatched heading', () => assert.equal(rejected, true));
await b.close();
console.log(JSON.stringify({source:'FIXTURE not live', pages: pages.length, uniquePages: new Set(pages).size, screens: seen.size, errors: errs.length, failures}));
if (failures.length) process.exit(1);
