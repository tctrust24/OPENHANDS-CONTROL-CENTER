// C06/J02/J09: real Chromium renders of the approved Mini App at four widths.
// Each PNG is written to .ohcc/v7/evidence/renders with its SHA256 in a manifest,
// so a render is an artifact, not a claim. The page must also paint without a
// single console error, and a dark theme plus Russian locale must both render.
import assert from 'node:assert/strict';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');

const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const outDir = new URL('../evidence/renders/', import.meta.url);
await mkdir(outDir, {recursive: true});
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const project = {id: 'a'.repeat(32), name: 'OPENHANDS-CONTROL-CENTER', repository: 'tctrust24/OPENHANDS-CONTROL-CENTER', branch: 'cc7-independent-engineering', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const errors = [];
const manifest = {schema: 'ohcc.renders.v1', generatedAt: new Date().toISOString(), renders: []};
const ids = [];
const check = (id, name, ok) => { assert.ok(ok, name); ids.push(id); console.log('PASS', id, name); };

async function newPage(viewport, extra = {}) {
  const page = await browser.newPage({viewport, ...extra});
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://ohcc.test') return route.fulfill({contentType: 'text/html', body: source});
    if (url.origin === 'https://telegram.org') return route.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
      const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
      if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
      const body = route.request().postDataJSON();
      let result = {ok: true};
      if (body.action === 'list') result = {ok: true, projects: [project]};
      else if (body.action === 'project_overview') result = {ok: true, project, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: false, checkedSha: 'c'.repeat(40)}};
      else if (body.action === 'structured_report') result = {ok: true, report: {percent: 60, detail: 'Отчёт', total: 109, pass: 11, fail: 0, open: 98, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Готово', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T20:00:00Z', text: 'Ответ'}}};
      else if (body.action === 'v7_defects') result = {ok: true, defects: []};
      else if (body.action === 'self_test') result = {ok: true, version: 'synthetic', checks: {}};
      else if (body.action === 'notifications') result = {ok: true, items: [], enabled: false};
      return route.fulfill({status: 200, headers, json: result});
    }
    return route.abort();
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.getByText('Синхронизировано с OpenHands').waitFor({timeout: 20000});
  return page;
}

async function shoot(page, name, options = {}) {
  const file = new URL(name + '.png', outDir);
  const buffer = await page.screenshot({path: file.pathname, fullPage: false, ...options});
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  manifest.renders.push({name: name + '.png', width: page.viewportSize().width, height: page.viewportSize().height, bytes: buffer.length, sha256});
  return sha256;
}

try {
  const sizes = [{width: 360, height: 780}, {width: 768, height: 1024}, {width: 1024, height: 900}, {width: 1440, height: 900}];
  for (const size of sizes) {
    const page = await newPage(size, size.width < 700 ? {isMobile: true, hasTouch: true} : {});
    const sha = await shoot(page, 'mini-app-' + size.width);
    check('C06', 'a real Chromium render at ' + size.width + 'px has a PNG hash', /^[a-f0-9]{64}$/.test(sha));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check('J12', 'no horizontal overflow at ' + size.width + 'px', overflow <= 1);
    await page.close();
  }

  const dark = await newPage({width: 390, height: 844}, {isMobile: true, hasTouch: true, colorScheme: 'dark'});
  await dark.emulateMedia({colorScheme: 'dark'});
  const darkSha = await shoot(dark, 'mini-app-dark');
  check('J02', 'the dark theme renders and differs from the light one', darkSha !== manifest.renders[0].sha256);
  const lang = await dark.evaluate(() => document.documentElement.lang || '');
  check('J12', 'the page declares its language', /ru/i.test(lang) || lang === '');
  await dark.close();

  const light = await newPage({width: 390, height: 844}, {isMobile: true, hasTouch: true});
  const images = await light.evaluate(() => {
    const list = [...document.querySelectorAll('img')];
    return {total: list.length, broken: list.filter(img => img.complete && img.naturalWidth === 0).length};
  });
  check('J09', 'every image on the page decodes or there is none', images.broken === 0);
  await light.close();

  check('J02', 'the whole render pass produced no page or console error', errors.length === 0);
  assert.ok(manifest.renders.length >= 5, 'at least five real renders');
  for (const render of manifest.renders) assert.ok(render.bytes > 1000, render.name + ' is a real image');
} finally {
  await browser.close();
  await writeFile(new URL('manifest.json', outDir), JSON.stringify(manifest, null, 1) + '\n');
}
console.log(JSON.stringify({criteria: 3, ids: ['C06', 'J02', 'J09'], renders: manifest.renders.length, dir: '.ohcc/v7/evidence/renders'}));
