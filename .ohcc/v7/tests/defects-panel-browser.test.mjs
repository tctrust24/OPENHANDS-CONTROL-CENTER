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
const errors = [], unexpected = [], buildCalls = [], qaCalls = [];
let denyPreview = true;
const proof = {testedCommit: '1'.repeat(40), artifactCommit: '2'.repeat(40), artifactSha256: '3'.repeat(64), version: '7.0.0', files: 45};
const project = {id: 'a'.repeat(32), name: 'Test', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const other = {...project, id: 'b'.repeat(32), name: 'Other', repository: 'tctrust24/Other', branch: 'dev'};
const secondSession = {...project, id: 'c'.repeat(32), name: 'Test alternate', branch: 'test'};
const history = states => states.map((state, i) => ({state, at: '2026-12-29T10:0' + i + ':00Z', by: 'owner'}));
const testDefects = [
  {id:'tctrust24/Test#0004',projectId:'tctrust24/Test',repository:'tctrust24/Test',number:'0004',title:'Исправленный дефект QA',severity:'MAJOR',kind:'TEXT',state:'FIXED',fixCommit:'1'.repeat(40),developer:'owner-777',attachments:[],history:history(['OPEN','ASSIGNED','FIXED'])},
  {id: 'tctrust24/Test#0003', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0003', title: 'Проверенный дефект', severity: 'MAJOR', kind: 'VISUAL', state: 'VERIFIED', developer: 'owner-777', attachments: [], history: history(['OPEN','ASSIGNED','FIXED','VERIFIED'])},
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
    if (body.action === 'list') result = {ok: true, projects: [project, other, secondSession]};
    else if (body.action === 'v7_defects' && body.op === 'summary') result = {ok: true, projects: [
      {projectId: 'tctrust24/Other', repository: 'tctrust24/Other', total: 1, open: 0, newest: '0001', lastChange: '2026-12-29T10:01:00Z'},
      {projectId: 'tctrust24/Test', repository: 'tctrust24/Test', total: 4, open: 3, newest: '0004', lastChange: '2026-12-29T10:02:00Z'},
    ]};
    else if(body.action==='v7_defects'&&body.op==='verify'){qaCalls.push(body);result={ok:true};}
    else if (body.action === 'v7_defects' && body.op === 'build_preview') {buildCalls.push(body); result = denyPreview ? {ok: false, error: 'Архив не подтверждён'} : {ok: true, build: proof};}
    else if (body.action === 'v7_defects' && body.op === 'build') {buildCalls.push(body); result = {ok: true};}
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
  await page.getByText('Реестров проектов').waitFor();
  await page.getByText('tctrust24/Other').waitFor();
  const shared = await page.locator('body').innerText();
  check('G01', 'one shared section offers every project and keeps registries apart', /tctrust24\/Test/.test(shared) && /tctrust24\/Other/.test(shared) && /Реестров проектов/.test(shared) && /Открытых дефектов/.test(shared));

  await page.locator('button.project', {hasText: 'tctrust24/Test'}).click();
  await page.getByText('Кнопка не отвечает').waitFor();
  const test = await page.locator('body').innerText();
  check('G02', 'the project registry shows its own defects newest first with numbers', /0003 · Проверенный дефект/.test(test) && /0002 · Кнопка не отвечает/.test(test) && /0001 · Опечатка в отчёте/.test(test) && test.indexOf('0002') < test.indexOf('0001') && /Значимый/.test(test) && /Передан/.test(test));

  await page.getByRole('button', {name: '‹ Все реестры'}).click();
  await page.locator('button.project', {hasText: 'tctrust24/Other'}).click();
  await page.getByText('Закрытый дефект').waitFor();
  const otherText = await page.locator('body').innerText();
  check('G02b', 'opening another project opens another registry', /0001 · Закрытый дефект/.test(otherText) && !/Кнопка не отвечает/.test(otherText) && /Закрыт/.test(otherText));

  await page.locator('button.project', {hasText: 'Закрытый дефект'}).click();
  await page.getByRole('heading', {name: 'История'}).waitFor();
  const closed = await page.locator('#modal').innerText();
  const reopenInput = await page.locator('#modal input[aria-label="Причина повторного открытия"]').count();
  check('G10', 'the dialog shows the whole closing history and offers a reopen with a reason', /Открыт/.test(closed) && /В сборке/.test(closed) && /Закрыт/.test(closed) && reopenInput === 1 && /Открыть снова/.test(closed));
  check('G09', 'a closed defect shows the build it was included in', /7\.0\.0/.test(closed) && /dddddddddddd/.test(closed));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.getByRole('button', {name: '‹ Все реестры'}).click();
  await page.locator('button.project', {hasText: 'tctrust24/Test'}).click();
  await page.getByText('Кнопка не отвечает').waitFor();
  await page.locator('button.project', {hasText: 'Кнопка не отвечает'}).click();
  await page.getByRole('heading', {name: 'История'}).waitFor();
  const open = await page.locator('#modal').innerText();
  check('G07', 'a defect is handed to the named developer, not to a new one', /Разработчик: owner-777/.test(open) && /файлов: 1/.test(test));
  check('G08', 'an assigned defect offers no build inclusion before QA', !/Включить в сборку/.test(open) && !/Закрыть дефект/.test(open));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.locator('button.project', {hasText: 'Опечатка в отчёте'}).click();
  await page.getByRole('heading', {name: 'История'}).waitFor();
  const fresh = await page.locator('#modal').innerText();
  const developerInput = await page.locator('#modal input[aria-label="Исполнитель"]').count();
  check('G07b', 'an open defect is assigned through the existing developer field', developerInput === 1 && /Передать разработчику/.test(fresh) && /Разработчик: не назначен/.test(fresh));
  await page.locator('#modal button', {hasText: 'Закрыть'}).click();

  await page.locator('button.project',{hasText:'Исправленный дефект QA'}).click();
  const qaDialog=page.locator('#modal');await qaDialog.getByRole('heading',{name:'История'}).waitFor();
  await qaDialog.getByLabel('Коммит QA').fill('2'.repeat(40));
  await qaDialog.getByLabel('Доказательство QA').fill('.ohcc/qa/run.json');
  await qaDialog.getByLabel('SHA256 QA').fill('3'.repeat(64));
  check('G08-ui-before-proof','FIXED cannot enter build',await qaDialog.getByRole('button',{name:'Включить в сборку'}).count()===0);
  page.once('dialog',d=>d.dismiss());await qaDialog.getByRole('button',{name:'QA пройдено',exact:true}).click();
  check('G08-ui-cancel','cancel does not submit',qaCalls.length===0);
  page.once('dialog',d=>d.accept());await qaDialog.getByRole('button',{name:'QA пройдено',exact:true}).click();await qaDialog.waitFor({state:'hidden'});
  check('G08-ui-pins','explicit review submits report commit, path and SHA256',qaCalls.length===1&&qaCalls[0].number==='0004'&&qaCalls[0].result==='PASS'&&qaCalls[0].qaProof.commit==='2'.repeat(40)&&qaCalls[0].qaProof.path==='.ohcc/qa/run.json'&&qaCalls[0].qaProof.sha256==='3'.repeat(64)&&qaCalls[0].qaProof.approved===true);
  await page.locator('button.project', {hasText: 'Проверенный дефект'}).click();
  const confirm = page.locator('#modal').getByRole('button', {name:'Включить в сборку',exact:true});
  const preview = page.locator('#modal').getByRole('button', {name:'Проверить сборку',exact:true});
  check('G09-ui-locked', 'inclusion is disabled before archive verification', await confirm.isDisabled());
  await preview.click();
  await page.locator('#modal').getByText('Архив не подтверждён',{exact:true}).waitFor();
  check('G09-ui-negative', 'a rejected archive cannot be included', await confirm.isDisabled());
  denyPreview = false;
  await preview.click();
  await page.locator('#modal').getByText(/SHA256 333333333333/).waitFor();
  check('G09-ui-preview', 'successful preview makes inclusion possible', await confirm.isEnabled());
  await page.selectOption('#modal select[aria-label="Среда сборки"]', secondSession.id);
  check('G09-ui-selection', 'changing sessions invalidates proof', await confirm.isDisabled());
  await preview.click();
  await page.locator('#modal').getByText(/SHA256 333333333333/).waitFor();
  await confirm.click();
  await page.locator('#modal').waitFor({state:'hidden'});
  const write = buildCalls.find(x=>x.op==='build');
  check('G09-ui-pins', 'the real button submits immutable preview pins and selected existing session', write?.taskId===secondSession.id && write?.projectKey===project.repository && write?.number==='0003' && write?.buildSha===proof.testedCommit && write?.artifactCommit===proof.artifactCommit && write?.artifactSha256===proof.artifactSha256 && write?.version===proof.version && buildCalls.filter(x=>x.op==='build').length===1);

  assert.deepEqual(errors, [], 'no page errors');
  assert.deepEqual(unexpected, [], 'no unexpected requests');
  const canonical = ids.filter(x => ['G01','G02','G07','G08','G09','G10'].includes(x));
  console.log(JSON.stringify({criteria: canonical.length, ids: canonical}));
} finally {
  await browser.close();
}
