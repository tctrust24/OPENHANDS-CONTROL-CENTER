// C06: build the visual package from the real panel in real Chromium.
// Every view and state, both target widths, both themes, hashed into a manifest
// that the accompanying contract test re-verifies from the bytes on disk.
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {crc32} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../', import.meta.url);
const isolatedOutput=process.env.OHCC_VISUAL_OUT;
const OUT = isolatedOutput?pathToFileURL(resolve(isolatedOutput)+'/'):new URL('visual/', ROOT);
const source = await readFile(new URL('../../index.html', ROOT), 'utf8');

const base = {id: 'a'.repeat(32), name: 'Проект визуального пакета', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const report = {percent: 60, detail: 'Отчёт разработчика', total: 109, pass: 11, fail: 0, open: 98, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Очередь отчётов готова', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T10:00:00Z', text: 'Полный ответ разработчика.'}};
const defect = {id: 'tctrust24/Test#0001', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0001', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'VISUAL', state: 'ASSIGNED', developer: 'owner-777', attachments: [{name: 'shot.png', size: 10, sha256: 'a'.repeat(64)}], history: [{state: 'OPEN', at: '2026-12-29T10:00:00Z'}, {state: 'ASSIGNED', at: '2026-12-29T10:01:00Z'}]};

// Deterministic fixtures per state. They only change what the server would answer.
function fixtureFor(state) {
  if (state === 'empty') return {projects: []};
  if (state === 'running') return {projects: [{...base, execution: 'RUNNING', sandbox: 'RUNNING'}]};
  if (state === 'finished') return {projects: [base]};
  return {projects: [base]};
}
function listStatus(state) {
  if (state === 'error') return 500;
  if (state === 'unauthorized') return 401;
  return 200;
}

const SHOT_POLICY = {fullPage: true};
const CANDIDATE_VIEWS = ['home', 'detail', 'action-confirmation', 'projects', 'reports', 'defects', 'defect-dialog', 'builds', 'diagnostics', 'settings', 'commands', 'state-loading', 'state-empty', 'state-error', 'state-unauthorized', 'state-running', 'state-finished'];
const pngInfo = (bytes) => {
  let width = 0, height = 0, i = 8, chunkCrcOk = true;
  while (i + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(i), type = bytes.toString('ascii', i + 4, i + 8);
    if (type === 'IHDR') { width = bytes.readUInt32BE(i + 8); height = bytes.readUInt32BE(i + 12); }
    if ((crc32(bytes.subarray(i + 4, i + 8 + len)) >>> 0) !== bytes.readUInt32BE(i + 8 + len)) chunkCrcOk = false;
    i += 12 + len;
  }
  return {width, height, chunkCrcOk};
};
// The package is only meaningful when it is tied to a clean, named source commit.
const sourceHead = await (async () => {
  const want = process.env.OHCC_SOURCE_HEAD;
  if (!/^[a-f0-9]{40}$/.test(want||'')) throw new Error('OHCC_SOURCE_HEAD_REQUIRED');
  const pinFile=process.env.OHCC_SOURCE_PIN_FILE;
  if(pinFile){
    if(!isolatedOutput)throw Error('PIN_MODE_REQUIRES_ISOLATED_OUTPUT');
    const pin=JSON.parse(await readFile(pinFile,'utf8'));
    const bytes=Buffer.from(source,'utf8');
    const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    assert.equal(pin.repository,'tctrust24/OPENHANDS-CONTROL-CENTER');assert.equal(pin.path,'index.html');
    assert.equal(pin.commit,want);assert.equal(pin.blob,blob);assert.equal(pin.sha256,createHash('sha256').update(bytes).digest('hex'));
    return want; // External authorized GitHub pin must be verified by the independent runner.
  }
  const repo = new URL('../..', import.meta.url).pathname;
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repo}).toString().trim();
  const dirty = execFileSync('git', ['status', '--porcelain'], {cwd: repo}).toString().trim();
  if (dirty) throw new Error('SOURCE_DIRTY');
  if (head !== want) throw new Error('SOURCE_HEAD_MISMATCH ' + head);
  return head;
})();
const files = [];
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
const rendererErrors=[];
try {
  if(isolatedOutput){await mkdir(OUT,{recursive:false});}else{await rm(OUT,{recursive:true,force:true});await mkdir(OUT,{recursive:true});}

  const openPage = async ({width, height, scheme, state}) => {
    const page = await browser.newPage({viewport: {width, height}, colorScheme: scheme, isMobile: width < 500, hasTouch: width < 500});
    page.on('pageerror',e=>rendererErrors.push(String(e.message)));
    await page.route('**/*', async r => {
      const url = new URL(r.request().url());
      if (url.origin === 'http://ohcc.test') return r.fulfill({contentType: 'text/html', body: source});
      if (url.origin === 'https://telegram.org') return r.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
      if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
        const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
        if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
        const body = r.request().postDataJSON();
        if (body.action === 'list' && state === 'loading') return; // never answered on purpose
        const status = body.action === 'list' ? listStatus(state) : 200;
        if (status !== 200) return r.fulfill({status, headers, json: {ok: false, error: state === 'unauthorized' ? 'Не авторизовано' : 'Ошибка сервера'}});
        let result = {ok: true};
        if (body.action === 'list') result = {ok: true, projects: fixtureFor(state).projects};
        else if (body.action === 'self_test') result = {ok: true, version: 'visual', checks: {database: {ok: true}, telegram: {ok: false, error: 'webhook missing'}}};
        else if (body.action === 'notifications') result = {ok: true, items: [], enabled: false};
        else if (body.action === 'v7_defects') result = body.op === 'summary' ? {ok: true, projects: [{projectId: 'tctrust24/Test', open: 1}]} : {ok: true, defects: [defect]};
        else if (body.action === 'v7_builds') result = {ok: true, readOnly:true, builds: [{version: '7.0.0', channel: 'TEST', sha256: 'a'.repeat(64), size: 219497}]};
        else if (body.action === 'project_overview') result = {ok: true, project: base, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: true, checkedSha: 'c'.repeat(40)}};
        else if (body.action === 'structured_report') result = {ok: true, report};
        else if (body.action === 'v7_report_history') result = {ok: true, reports: [{created_at: '2026-12-29T10:01:00Z', delivery: 'SENT', report}], next: null};
        else if (['v7_catalog', 'v7_event_history', 'v7_readiness', 'command'].includes(body.action)) result = {ok: true, items: [], projects: [], events: [], reports: [], commands: []};
        return r.fulfill({status: 200, headers, json: result});
      }
      return r.abort();
    });
    await page.goto('http://ohcc.test/?v7preview=1');
    return page;
  };

  for (const [width, height] of [[390, 844], [1280, 900]]) {
    for (const scheme of ['light', 'dark']) {
      const shot = async (page, name, extra = {}) => {
        const file = `${width}-${name}${scheme === 'dark' ? '-dark' : ''}.png`;
        const bytes = await page.screenshot({fullPage: SHOT_POLICY.fullPage});
        const info = pngInfo(bytes);
        if (!info.chunkCrcOk) throw new Error('PNG_CHUNK_CRC ' + file);
        if (!SHOT_POLICY.fullPage && (info.width !== width || info.height !== height)) throw new Error('DIMENSION_POLICY ' + file);
        await writeFile(new URL(file, OUT), bytes);
        files.push({file, view: name, scheme, viewportWidth: width, viewportHeight: height, width: info.width, height: info.height, fullPage: SHOT_POLICY.fullPage, ...extra, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), crc32: (crc32(bytes) >>> 0).toString(16).padStart(8, '0'), pngChunkCrc: info.chunkCrcOk});
      };

      const page = await openPage({width, height, scheme, state: 'finished'});
      try {
        await page.getByText('Синхронизировано с OpenHands').waitFor({timeout: 20000});
        for (const section of ['home', 'projects', 'reports', 'commands', 'defects', 'settings']) {
          const expected={home:'Рабочий обзор',projects:'Проекты',reports:'Отчёты',commands:'Библиотека команд',defects:'Дефекты',settings:'Настройки'}[section];
          await page.locator(`[data-page=${section}]`).dispatchEvent('click');
          await page.waitForFunction(h=>document.querySelector('#screen h2')?.innerText.trim()===h,expected,{timeout:8000});
          await page.waitForTimeout(150);
          await shot(page, section);
        }
        await page.locator('[data-page=builds]').dispatchEvent('click');
        await page.getByText('Сборки', {exact: true}).first().waitFor({timeout: 8000});
        await page.getByText('7.0.0').waitFor({timeout: 8000});
        await shot(page, 'builds');
        await page.locator('[data-page=diagnostics]').dispatchEvent('click');
        await page.getByText('Диагностика', {exact: true}).first().waitFor({timeout: 8000});
        await page.getByText('database').waitFor({timeout: 8000});
        await shot(page, 'diagnostics');
        await page.locator('[data-page=projects]').dispatchEvent('click');
        await page.locator('button.project').first().click();
        await page.getByText('Исполнение').first().waitFor({timeout: 8000});
        await shot(page, 'detail');
        await page.locator('[data-page=action-confirmation]').dispatchEvent('click');
        await page.getByText('Подтверждение действия', {exact: true}).first().waitFor({timeout: 8000});
        await shot(page, 'action-confirmation');
        await page.locator('[data-page=defects]').dispatchEvent('click');
        await page.getByText('tctrust24/Test').first().waitFor({timeout: 8000});
        await page.locator('button.project', {hasText: 'tctrust24/Test'}).first().click();
        await page.getByText('Кнопка не отвечает').first().waitFor({timeout: 8000});
        await page.locator('button.project', {hasText: 'Кнопка не отвечает'}).first().click();
        await page.getByText('История').first().waitFor({timeout: 8000});
        await shot(page, 'defect-dialog');
      } finally {
        await page.close();
      }

      for (const state of ['loading', 'empty', 'error', 'unauthorized', 'running', 'finished']) {
        const p2 = await openPage({width, height, scheme, state});
        try {
          const marker={loading:'Загрузка каталога…',error:'Ошибка сервера',unauthorized:'Не авторизовано',empty:'Синхронизировано с OpenHands',running:'Синхронизировано с OpenHands',finished:'Синхронизировано с OpenHands'}[state];
          await p2.getByText(marker,{exact:true}).first().waitFor({timeout:8000});
          await p2.waitForTimeout(300);
          await shot(p2, `state-${state}`, {state});
        } finally {
          await p2.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(rendererErrors,[],'no renderer errors across 68 images');
assert.equal(files.length,68,'all approved C06 entries required');
files.sort((a, b) => a.file.localeCompare(b.file));
await writeFile(new URL('SHA256SUMS', OUT), files.map(f => `${f.sha256}  ${f.file}`).join('\n') + '\n');
await writeFile(new URL('manifest.json', OUT), JSON.stringify({
  schema: 'ohcc.visual.package.v1',
  generatedBy: '.ohcc/v7/env/make-visuals.mjs',
  chromium: execFileSync(process.env.CHROMIUM_PATH || '/usr/bin/chromium', ['--version']).toString().trim(),
  viewports: [[390, 844], [1280, 900]],
  themes: ['light', 'dark'],
  sourceHead,
  frontendSha256:createHash('sha256').update(source).digest('hex'),
  frontendBlob:createHash('sha1').update('blob '+Buffer.byteLength(source,'utf8')+'\0').update(source).digest('hex'),
  shotPolicy: SHOT_POLICY,
  candidateViews: CANDIDATE_VIEWS,
  views: [...new Set(files.map(f => f.view))].sort(),
  states: ['loading', 'empty', 'error', 'unauthorized', 'running', 'finished'],
  files,
}, null, 2) + '\n');
console.log(JSON.stringify({files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0)}));
