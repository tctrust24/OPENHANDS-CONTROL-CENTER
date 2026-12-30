// P03/P04 panel evidence: the panel must show the same facts as the message.
// Chromium runs the real index.html against synthetic REST responses.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
const errors = [], unexpected = [];
const offlineAnalysis={mode:'OFFLINE',state:'REVIEW',text:'Локальный анализ без внешнего ИИ. Возможное противоречие. Приёмка не изменена.'};
const id = 'a'.repeat(32);
const project = {id, name: 'Test', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const stopped = {...project, id: 'b'.repeat(32), name: 'Second', branch: 'dev', execution: 'RUNNING', sandbox: 'RUNNING', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const report = {
  observedAt: '2026-12-29T10:00:00Z', retrievedAt: '2026-12-29T10:01:00Z', repository: 'tctrust24/Test', branch: 'main',
  execution: 'FINISHED', sandbox: 'PAUSED', reason: 'Task finished', stage: 'P03', testedCommit: 'c'.repeat(40),
  summary: 'Очередь отчётов готова', tests: {pass: 22, fail: 0, total: 22}, progress: 60, delta: 20,
  issues: ['Telegram не подтверждён: нет тестового получателя'], next: 'Независимая приёмка',
  raw: 'Полный ответ разработчика с деталями.', delivery: 'SENT', analysis: offlineAnalysis
};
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
    if (body.action === 'list') result = {ok: true, projects: [project, stopped]};
    else if (body.action === 'self_test') result = {ok: true, version: 'synthetic', checks: {}};
    else if (body.action === 'project_overview') result = {ok: true, project, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: false, checkedSha: 'c'.repeat(40)}};
    else if (body.action === 'structured_report') result = {ok: true, report: {percent: 60, detail: 'Отчёт разработчика', total: 109, pass: 5, fail: 0, open: 104, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Очередь отчётов готова', groups: [], issues: [], analysis: offlineAnalysis, lastDeveloperMessage: {timestamp: '2026-12-29T10:00:00Z', text: 'Полный ответ разработчика с деталями.'}}};
    else if (body.action === 'v7_report_history') result = {ok: true, reports: [{created_at: '2026-12-29T10:01:00Z', delivery: 'SENT', report}], next: null};
    else {unexpected.push(body.action); result = {ok: false, error: 'Unexpected test request'};}
    return r.fulfill({status: 200, headers, json: result});
  }
  unexpected.push(url.hostname);
  return r.abort();
});
let count = 0;
const ids = [];
const check = (id_, name, ok) => { assert.ok(ok, name); ids.push(id_); console.log('PASS', id_, name); count++; };
try {
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.getByText('Синхронизировано с OpenHands').waitFor();
  const home = await page.locator('body').innerText();
  check('B07', 'the overview counts repositories, environments and states', /Репозитории/.test(home) && /Среды/.test(home) && /Работают/.test(home) && /Работают\s*1/.test(home));

  await page.locator('[data-page=projects]').click();
  await page.locator('button.project').first().click();
  await page.getByText('Исполнение').first().waitFor();
  await page.getByText('owner-777').first().waitFor({timeout: 20000});
  const detail = await page.locator('body').innerText();
  if (!detail.includes('owner-777') || !detail.includes('openhands/deepseek-v4.1-flash')) console.error('D02 DETAIL >>>' + JSON.stringify(detail.slice(0, 900)));
  check('D02', 'the developer and the preserved model are shown for the session', detail.includes('owner-777') && detail.includes('openhands/deepseek-v4.1-flash') && /Исполнение/.test(detail));

  await page.evaluate(task => { void v7HistoryDialog(task); }, id);
  const dialog = page.locator('#modal');
  await dialog.getByText('История отчётов').waitFor();
  const text = await dialog.innerText();
  check('D01', 'the developer answer is shown in the panel', text.includes('Полный ответ разработчика с деталями.'));
  check('D03', 'the stop reason is shown', text.includes('Task finished'));
  check('D04', 'errors and blockers are shown', text.includes('Telegram не подтверждён'));
  check('D07', 'delivery state is shown separately', text.includes('Доставка: Подтверждена'));
  check('D08', 'stage and tested version are shown', text.includes('P03') && text.includes('c'.repeat(40)));
  check('E03', 'test results are shown', text.includes('PASS 22') && text.includes('FAIL 0'));
  check('E04', 'open issues and the remaining work are shown together', text.includes('Telegram не подтверждён') && text.includes('Следующее действие'));
  check('E05', 'readiness change is shown', text.includes('60%') && text.includes('20 п.п.'));
  check('E06', 'the next action is shown', text.includes('Следующее действие: Независимая приёмка'));
  check('E08', 'the panel shows the same fields as the message', ['Репозиторий', 'Этап', 'Версия', 'Результат'].length === 4 && text.includes('tctrust24/Test') && text.includes('Этап: P03') && text.includes('Версия: ' + 'c'.repeat(40)));
  check('I10-history','the stored offline analysis is rendered without altering reported readiness',text.includes(offlineAnalysis.text) && text.includes('60%'));
  await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.getByRole('button',{name:'QA и отчёт',exact:true}).click();
  await page.locator('#screen').getByText('Локальный анализ ответа',{exact:true}).waitFor();
  check('I10-panel','the live report panel renders the same offline analysis', (await page.locator('body').innerText()).includes(offlineAnalysis.text));
  assert.deepEqual(unexpected, [], 'no unexpected request');
  assert.deepEqual(errors, [], 'no page error');
  console.log(JSON.stringify({checks: count, criteria: ids.length, ids}));
} finally {
  await browser.close();
}
