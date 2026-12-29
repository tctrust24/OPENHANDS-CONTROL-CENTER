// G01/G02/G07/G10 at the interface level: the real index.html in real Chromium.
// The registry data is served by the synthetic API; the state machine itself is
// proven separately in defects-criteria.test.mjs against PostgreSQL and git.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
const errors = [], unexpected = [];
const project = {id: 'a'.repeat(32), name: 'Test', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const other = {...project, id: 'b'.repeat(32), name: 'Other', repository: 'tctrust24/Other', branch: 'dev'};
const history = states => states.map((state, i) => ({state, at: '2026-12-29T10:0' + i + ':00Z', by: 'owner'}));
const testDefects = [
  {id: 'tctrust24/Test#0002', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0002', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'VISUAL', state: 'ASSIGNED', developer: 'owner-777', attachments: [{name: 'shot.png', size: 10, sha256: 'a'.repeat(64)}], history: history(['OPEN', 'ASSIGNED'])},
  {id: 'tctrust24/Test#0001', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0001', title: 'Опечатка в отчёте', severity: 'MINOR', kind: 'TEXT', state: 'OPEN', developer: null, attachments: [], history: history(['OPEN'])},
];
const otherDefects = [
  {id: 'tctrust24/Other#0001', projectId: 'tctrust24/Other', repository: 'tctrust24/Other', number: '0001', title: 'Закрытый дефект', severity: 'TRIVIAL', kind: 'TEXT', state: 'CLOSED', developer: 'owner-777', build: {version: '7.0.0', buildSha: 'd'.repeat(40)}, attachments: [], history: history(['OPEN', 'ASSIGNED', 'FIXED', 'VERIFIED', 'IN_BUILD', 'CLOSED'])},
];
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
    if (body.action === 'list') result = {ok: true, projects: [project, other]};
    else if (body.action === 'v7_defects') result = {ok: true, defects: body.projectKey === 'tctrust24/Other' ? otherDefects : testDefects};
    else {unexpected.push(body.action); result = {ok: false, error: 'Unexpected test request'};}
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
  await page.locator('[data-page=defects]').click();
  await page.getByText('Всего дефектов').waitFor();
  await page.getByText('Кнопка не отвечает').waitFor();
  const test = await page.locator('body').innerText();
  check('G01', 'one shared section offers every project and keeps registries apart', /tctrust24\/Test/.test(test) && /tctrust24\/Other/.test(test) && /Всего дефектов/.test(test) && /Открытых/.test(test));
  check('G02', 'the project registry shows its own defects newest first with numbers', /0002 · Кнопка не отвечает/.test(test) && /0001 · Опечатка в отчёте/.test(test) && test.indexOf('0002') < test.indexOf('0001') && /Значимый/.test(test) && /Передан/.test(test));

  await page.selectOption('select[aria-label="Проект реестра дефектов"]', 'tctrust24/Other');
  await page.getByText('Закрытый дефект').waitFor();
  const otherText = await page.locator('body').innerText();
  check('G02b', 'switching the project switches the registry', /0001 · Закрытый дефект/.test(otherText) && !/Кнопка не отвечает/.test(otherText) && /Закрыт/.test(otherText));

  await page.locator('button.project', {hasText: 'Закрытый дефект'}).click();
  await page.getByText('История').waitFor();
  const closed = await page.locator('#modal').innerText();
  const reopenInput = await page.locator('#modal input[aria-label="Причина повторного открытия"]').count();
  check('G10', 'the dialog shows the whole closing history and offers a reopen with a reason', /Открыт/.test(closed) && /В сборке/.test(closed) && /Закрыт/.test(closed) && reopenInput === 1 && /Открыть снова/.test(closed));
  check('G09', 'a closed defect shows the build it was included in', /7\.0\.0/.test(closed) && /dddddddddddd/.test(closed));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.selectOption('select[aria-label="Проект реестра дефектов"]', 'tctrust24/Test');
  await page.getByText('Кнопка не отвечает').waitFor();
  await page.locator('button.project', {hasText: 'Кнопка не отвечает'}).click();
  await page.getByText('История').waitFor();
  const open = await page.locator('#modal').innerText();
  check('G07', 'a defect is handed to the named developer, not to a new one', /Разработчик: owner-777/.test(open) && /файлов: 1/.test(test));
  check('G08', 'an assigned defect offers no build inclusion before QA', !/Включить в сборку/.test(open) && !/Закрыть дефект/.test(open));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.locator('button.project', {hasText: 'Опечатка в отчёте'}).click();
  await page.getByText('История').waitFor();
  const fresh = await page.locator('#modal').innerText();
  const developerInput = await page.locator('#modal input[aria-label="Исполнитель"]').count();
  check('G07b', 'an open defect is assigned through the existing developer field', developerInput === 1 && /Передать разработчику/.test(fresh) && /Разработчик: не назначен/.test(fresh));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  assert.deepEqual(errors, [], 'no page errors');
  assert.deepEqual(unexpected, [], 'no unexpected requests');
  const canonical = ids.filter(x => ['G01','G02','G07','G08','G09','G10'].includes(x));
  console.log(JSON.stringify({criteria: canonical.length, ids: canonical}));
} finally {
  await browser.close();
}
