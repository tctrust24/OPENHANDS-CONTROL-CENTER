// G02/G10 at the interface level in real Chromium: the shared defect section lists every
// project, each project opens its own registry page, and the stored closing/reopening
// reasons are visible. The registry data is served by a synthetic API; the numbering,
// persistence and history are proven separately against real PostgreSQL in cc7-defect-db.mjs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
const errors = [], unexpected = [], requests = [];
const project = {id: 'a'.repeat(32), name: 'Test', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const other = {...project, id: 'b'.repeat(32), name: 'Other', repository: 'tctrust24/Other', branch: 'dev'};
const empty = {...project, id: 'e'.repeat(32), name: 'Empty', repository: 'tctrust24/Empty', branch: 'main'};
const history = states => states.map((state, i) => ({state, at: '2026-12-29T10:0' + i + ':00Z', by: 'owner', reason: null}));
const testDefects = [
  {id: 'tctrust24/Test#0010', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0010', title: 'Десятый дефект', severity: 'MINOR', kind: 'TEXT', state: 'OPEN', developer: null, attachments: [], history: history(['OPEN'])},
  {id: 'tctrust24/Test#0002', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0002', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'VISUAL', state: 'ASSIGNED', developer: 'owner-777', attachments: [], history: history(['OPEN', 'ASSIGNED'])},
  {id: 'tctrust24/Test#0001', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0001', title: 'Закрытый и открытый снова', severity: 'MAJOR', kind: 'TEXT', state: 'REOPENED', developer: 'owner-777', attachments: [],
   history: [{state: 'OPEN', at: '2026-12-29T09:00:00Z', by: 'owner', reason: null},
             {state: 'CLOSED', at: '2026-12-29T09:30:00Z', by: null, reason: 'Сборка 7.0.0 принята'},
             {state: 'REOPENED', at: '2026-12-29T10:00:00Z', by: null, reason: 'Дефект снова виден на проде'}]},
];
const otherDefects = [
  {id: 'tctrust24/Other#0001', projectId: 'tctrust24/Other', repository: 'tctrust24/Other', number: '0001', title: 'Чужой дефект', severity: 'TRIVIAL', kind: 'TEXT', state: 'CLOSED', developer: 'owner-777', build: {version: '7.0.0', buildSha: 'd'.repeat(40)}, attachments: [], history: history(['OPEN', 'CLOSED'])},
];
const summary = [
  {projectId: 'tctrust24/Other', repository: 'tctrust24/Other', total: 1, open: 0, newest: '0001', lastChange: '2026-12-29T10:01:00Z'},
  {projectId: 'tctrust24/Test', repository: 'tctrust24/Test', total: 3, open: 2, newest: '0010', lastChange: '2026-12-29T10:02:00Z'},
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
    requests.push(body);
    let result;
    if (body.action === 'list') result = {ok: true, projects: [project, other, empty]};
    else if (body.action === 'v7_defects' && body.op === 'summary') result = {ok: true, projects: summary};
    else if (body.action === 'v7_defects' && body.projectKey === 'tctrust24/Other') result = {ok: true, defects: otherDefects};
    else if (body.action === 'v7_defects' && body.projectKey === 'tctrust24/Test') result = {ok: true, defects: testDefects};
    else if (body.action === 'v7_defects' && body.projectKey === 'tctrust24/Empty') result = {ok: true, defects: []};
    else {unexpected.push(body.action + ':' + (body.op || '')); result = {ok: false, error: 'Unexpected test request'};}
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
  await page.getByText('Реестров проектов').waitFor();
  await page.getByText('tctrust24/Empty').waitFor();
  const shared = await page.locator('body').innerText();
  check('G02-shared', 'the shared section lists every project repository, with or without defects',
    /tctrust24\/Test/.test(shared) && /tctrust24\/Other/.test(shared) && /tctrust24\/Empty/.test(shared) &&
    /2 откр\./.test(shared) && /закрыт/.test(shared) && /нет дефектов/.test(shared) &&
    /Реестров проектов/.test(shared) && /Открытых дефектов/.test(shared));

  await page.locator('button.project', {hasText: 'tctrust24/Test'}).click();
  await page.getByText('Реестр проекта tctrust24/Test').waitFor();
  await page.getByText('Десятый дефект').waitFor();
  const registry = await page.locator('body').innerText();
  check('G02-page', 'the project registry page shows only its own defects, newest number first',
    /0010 · Десятый дефект/.test(registry) && /0002 · Кнопка не отвечает/.test(registry) && /0001 · Закрытый и открытый снова/.test(registry) &&
    registry.indexOf('0010') < registry.indexOf('0002') && registry.indexOf('0002') < registry.indexOf('0001') &&
    !/Чужой дефект/.test(registry));
  check('G02-metrics', 'the page counts its own open, closed and reopened defects',
    /Всего/.test(registry) && /Открытых/.test(registry) && /Закрытых/.test(registry) && /С повторным открытием/.test(registry));

  await page.locator('button.project', {hasText: 'Закрытый и открытый снова'}).click();
  await page.getByRole('heading', {name: 'История'}).waitFor();
  const dialog = await page.locator('#modal').innerText();
  check('G10-reasons', 'the dialog shows why the defect was closed and why it was reopened',
    /Закрыт · .*причина: Сборка 7\.0\.0 принята/.test(dialog) && /Открыт снова · .*причина: Дефект снова виден на проде/.test(dialog));
  const closeReasonField = await page.locator('#modal input[aria-label="Причина закрытия"]').count();
  const reopenReasonField = await page.locator('#modal input[aria-label="Причина повторного открытия"]').count();
  const assignField = await page.locator('#modal input[aria-label="Исполнитель"]').count();
  check('G10-fields', 'a reopened defect offers the next step for its own state only', closeReasonField === 0 && reopenReasonField === 0 && assignField === 1);
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.getByRole('button', {name: '‹ Все реестры'}).click();
  await page.getByText('Реестров проектов').waitFor();
  check('G02-back', 'the shared section is reachable again from a registry page', /tctrust24\/Other/.test(await page.locator('body').innerText()));

  await page.locator('button.project', {hasText: 'tctrust24/Other'}).click();
  await page.getByText('Реестр проекта tctrust24/Other').waitFor();
  await page.getByText('Чужой дефект').waitFor();
  const otherPage = await page.locator('body').innerText();
  check('G02-isolation', 'a second project opens its own page and never mixes registries',
    /0001 · Чужой дефект/.test(otherPage) && !/Десятый дефект/.test(otherPage) && !/Кнопка не отвечает/.test(otherPage));
  await page.locator('button.project', {hasText: 'Чужой дефект'}).click();
  await page.getByRole('heading', {name: 'История'}).waitFor();
  const closedDialog = await page.locator('#modal').innerText();
  const closedReasonField = await page.locator('#modal input[aria-label="Причина повторного открытия"]').count();
  const buildCloseField = await page.locator('#modal input[aria-label="Причина закрытия"]').count();
  check('G10-closed', 'a closed defect offers a reopening that requires its own reason', closedReasonField === 1 && buildCloseField === 0 && /Открыть снова/.test(closedDialog) && /7\.0\.0/.test(closedDialog));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.getByRole('button', {name: '‹ Все реестры'}).click();
  await page.getByText('Реестров проектов').waitFor();
  await page.locator('button.project', {hasText: 'tctrust24/Empty'}).click();
  await page.getByText('Реестр проекта tctrust24/Empty').waitFor();
  await page.getByText('В этом проекте дефектов нет').waitFor();
  check('G02-empty', 'a project without defects still has its own empty registry page',
    /Реестр проекта tctrust24\/Empty/.test(await page.locator('body').innerText()));

  assert.deepEqual(errors, [], 'no page errors');
  assert.deepEqual(unexpected, [], 'no unexpected requests');
  assert.ok(requests.some(r => r.op === 'summary'), 'the shared section reads the real summary action');
  console.log(JSON.stringify({criteria: ids.length, ids}));
} finally {
  await browser.close();
}
