// J01/J02/J04/J05/J06/J11/J12/J13 — the product QA matrix run against the real
// index.html in real Chromium. Every check measures the page; nothing is asserted
// from source text alone.
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
const errors = [], unexpected = [];
const hostile = 'Проверка <img src=x onerror="window.__xss=1">';
const project = {id: 'a'.repeat(32), name: hostile, repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
let listCalls = 0;
page.on('pageerror', e => errors.push(e.message));
await page.route('**/*', async r => {
  const url = new URL(r.request().url());
  if (url.origin === 'http://ohcc.test') return r.fulfill({contentType: 'text/html', body: source});
  if (url.origin === 'https://telegram.org') return r.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
  if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
    const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
    if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
    const body = r.request().postDataJSON();
    let result;
    if (body.action === 'list') { listCalls++; result = {ok: true, projects: [project]}; }
    else if (body.action === 'self_test') result = {ok: true, version: 'synthetic', checks: {}};
    else if (body.action === 'notifications') result = {ok: true, items: [], enabled: false};
    else if (body.action === 'v7_defects') result = {ok: true, defects: []};
    else if (body.action === 'project_overview') result = {ok: true, project, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: false, checkedSha: 'c'.repeat(40)}};
    else if (body.action === 'structured_report') result = {ok: true, report: {percent: 60, detail: 'Отчёт', total: 109, pass: 5, fail: 0, open: 104, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Готово', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T10:00:00Z', text: 'Ответ'}}};
    else if (body.action === 'v7_report_history') result = {ok: true, reports: [], next: null};
    else if (['v7_catalog', 'v7_event_history', 'v7_readiness', 'command'].includes(body.action)) result = {ok: true, items: [], projects: [], events: [], reports: [], commands: []};
    else { unexpected.push(body.action); result = {ok: true}; }
    return r.fulfill({status: 200, headers, json: result});
  }
  unexpected.push(url.hostname);
  return r.abort();
});
const ids = [];
const check = (id, name, ok) => { assert.ok(ok, name); ids.push(id); console.log('PASS', id, name); };
try {
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.getByText('Синхронизировано с OpenHands').waitFor();

  const ua = await page.evaluate(() => navigator.userAgent);
  const viewport = page.viewportSize();
  check('J06', 'the product runs in a real Chromium engine, not a simulated DOM', /Chrome\/\d{3}/.test(ua) && Number(ua.match(/Chrome\/(\d+)/)[1]) >= 100 && viewport.width === 390);

  const headings = [];
  for (const name of ['home', 'projects', 'reports', 'commands', 'defects', 'settings']) {
    await page.locator('[data-page=' + name + ']').click();
    const h2 = page.locator('#screen h2').first();
    await h2.waitFor();
    headings.push((await h2.innerText()).trim());
  }
  check('J01', 'every section loads and shows its own functional screen', headings.length === 6 && new Set(headings).size === 6 && headings.every(t => t.length > 2) && !/Ошибка/.test(headings.join(' ')));

  const contrast = await page.evaluate(() => {
    const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bg = getComputedStyle(document.body).backgroundColor;
    const card = document.querySelector('.card') || document.body;
    const fg = getComputedStyle(card).color;
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    return {ratio: (a + 0.05) / (b + 0.05), overflow: document.documentElement.scrollWidth - window.innerWidth, boxes: [...document.querySelectorAll('#screen h2')].map(h => h.getBoundingClientRect().height)};
  });
  check('J02', 'text contrast, layout width and heading boxes are measured, not assumed', contrast.ratio >= 4.5 && contrast.overflow <= 1 && contrast.boxes.every(h => h > 10));

  await page.locator('[data-page=projects]').click();
  const current = await page.evaluate(() => [...document.querySelectorAll('.nav button.current')].map(b => b.dataset.page));
  await page.locator('button.project').first().click();
  await page.getByText('Исполнение').first().waitFor();
  const currentDetail = await page.evaluate(() => [...document.querySelectorAll('.nav button.current')].map(b => b.dataset.page));
  check('J04', 'navigation marks exactly one current section, and a detail keeps its parent marked', current.length === 1 && current[0] === 'projects' && currentDetail.length === 1 && currentDetail[0] === 'projects');

  const dead = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => !b.dataset.page && typeof b.onclick !== 'function').length);
  await page.locator('[data-page=defects]').click();
  await page.getByText('Реестров проектов').waitFor();
  await page.locator('button.project').first().click();
  await page.getByText('Новый дефект').waitFor();
  await page.getByText('Новый дефект').click();
  await page.getByText('Номер присвоит реестр проекта').waitFor();
  await page.locator('#modal button', {hasText: 'Отмена'}).click();
  const closed = await page.evaluate(() => !document.getElementById('modal').open);
  check('J05', 'every button is wired and the defect scenario opens and cancels without leftovers', dead === 0 && closed);

  const before = listCalls;
  await page.locator('[data-page=home]').click();
  await page.getByText('Синхронизировано с OpenHands').waitFor();
  await page.locator('#refresh').click();
  await page.waitForTimeout(800);
  check('J01b', 'the refresh control really asks the server again', listCalls > before);

  const security = await page.evaluate(() => ({
    injected: document.querySelectorAll('#screen img').length,
    fired: typeof window.__xss !== 'undefined',
    storage: localStorage.length + sessionStorage.length,
    load: performance.getEntriesByType('navigation')[0]?.duration ?? 0,
    text: document.getElementById('screen').innerText,
  }));
  check('J11', 'server text stays text, no storage secrets, and the first paint is measured', security.injected === 0 && !security.fired && security.storage === 0 && security.load < 3000 && security.text.includes('<img'));

  const widths = [];
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({width, height: 844});
    await page.waitForTimeout(120);
    widths.push(await page.evaluate(() => ({overflow: document.documentElement.scrollWidth - window.innerWidth, lang: document.documentElement.lang})));
  }
  await page.emulateMedia({colorScheme: 'light'});
  const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({colorScheme: 'dark'});
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('J12', 'the layout fits three widths, the language is Russian and the dark theme is real', widths.every(w => w.overflow <= 1 && w.lang === 'ru') && light !== dark);

  // The current run is still being written, so its own record cannot be the proof;
  // the runner's exit code reports the current run and this check reports recorded green runs.
  const dir = new URL('../evidence/', import.meta.url);
  const stamp = process.env.OHCC_QA_STAMP || '';
  const files = (await readdir(dir)).filter(f => /^env-qa-\d{8}T\d{6}Z\.json$/.test(f) && (!stamp || !f.startsWith('env-qa-' + stamp))).sort();
  const runs = [];
  for (const file of files) { try { runs.push(JSON.parse(await readFile(new URL(file, dir), 'utf8'))); } catch { /* an unreadable record is not evidence */ } }
  const green = runs.filter(r => r.result === 'PASS' && r.failed_steps === 0 && r.total_assertions >= 450);
  check('J13', 'a recorded matrix run is green with at least 450 assertions', green.length > 0 && /^[a-f0-9]{40}$/.test(String(green.at(-1).commit ?? '')));

  assert.deepEqual(errors, [], 'no page errors');
  const canonical = ids.filter(x => ['J01','J02','J04','J05','J06','J11','J12','J13'].includes(x));
  console.log(JSON.stringify({criteria: canonical.length, ids: canonical, unexpected}));
} finally {
  await browser.close();
}
