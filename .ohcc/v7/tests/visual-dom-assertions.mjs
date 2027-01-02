// C06: assert the rendered DOM, not just the files. Every view and state, both widths,
// both themes: marker text present, no horizontal overflow, heading rendered.
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/index.js')('playwright');
const ROOT = new URL('../', import.meta.url);
const source = await readFile(new URL('../../index.html', ROOT), 'utf8');
const base = {id:'a'.repeat(32), name:'Проект визуального пакета', repository:'tctrust24/Test', branch:'main', execution:'FINISHED', sandbox:'PAUSED', developer:'owner-777', model:'openhands/deepseek-v4.1-flash'};
const report = {percent:60, detail:'Отчёт разработчика', total:109, pass:11, fail:0, open:98, testedCommit:'c'.repeat(40), head:'c'.repeat(40), stage:'P03', summary:'Очередь отчётов готова', groups:[], issues:[], lastDeveloperMessage:{timestamp:'2026-12-29T10:00:00Z', text:'Полный ответ разработчика.'}};
const defect = {id:'tctrust24/Test#0001', projectId:'tctrust24/Test', repository:'tctrust24/Test', number:'0001', title:'Кнопка не отвечает', severity:'MAJOR', kind:'VISUAL', state:'ASSIGNED', developer:'owner-777', attachments:[{name:'shot.png', size:10, sha256:'a'.repeat(64)}], history:[{state:'OPEN', at:'2026-12-29T10:00:00Z'},{state:'ASSIGNED', at:'2026-12-29T10:01:00Z'}]};
const VIEW_MARKERS = {home:'Синхронизировано с OpenHands', projects:'Группировка по репозиториям', reports:'Отчёт', commands:'Команд', defects:'tctrust24/Test', settings:'Настройк', builds:'Сборки', diagnostics:'Диагностика', detail:'Исполнение', 'action-confirmation':'Подтверждение действия', 'defect-dialog':'История'};
const STATE_MARKERS = {empty:'', running:'1 Работают', finished:'Синхронизировано с OpenHands', error:'Ошибка', unauthorized:'Не авторизовано', loading:''};
const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const openPage = async ({width, height, scheme, state}) => {
  const page = await browser.newPage({viewport:{width, height}, colorScheme:scheme, isMobile:width<500, hasTouch:width<500});
  await page.route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:source});
    if (url.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
      const headers = {'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'};
      if (r.request().method() === 'OPTIONS') return r.fulfill({status:204, headers});
      const body = r.request().postDataJSON();
      if (body.action === 'list' && state === 'loading') return;
      const status = body.action === 'list' ? (state === 'error' ? 500 : state === 'unauthorized' ? 401 : 200) : 200;
      if (status !== 200) return r.fulfill({status, headers, json:{ok:false, error: state === 'unauthorized' ? 'Не авторизовано' : 'Ошибка сервера'}});
      let result = {ok:true};
      if (body.action === 'list') result = {ok:true, projects: state === 'empty' ? [] : [{...base, execution: state === 'running' ? 'RUNNING' : 'FINISHED', sandbox: state === 'running' ? 'RUNNING' : 'PAUSED'}]};
      else if (body.action === 'self_test') result = {ok:true, version:'visual', checks:{database:{ok:true}, telegram:{ok:false, error:'webhook missing'}}};
      else if (body.action === 'notifications') result = {ok:true, items:[], enabled:false};
      else if (body.action === 'v7_defects') result = body.op === 'summary' ? {ok:true, projects:[{projectId:'tctrust24/Test', open:1}]} : {ok:true, defects:[defect]};
      else if (body.action === 'v7_builds') result = {ok:true, readOnly:true, builds:[{version:'7.0.0', channel:'TEST', sha256:'a'.repeat(64), size:219497}]};
      else if (body.action === 'project_overview') result = {ok:true, project:base, head:'c'.repeat(40), writeEnabled:false, policy:{exclusive:true, stopGate:true, checkedSha:'c'.repeat(40)}};
      else if (body.action === 'structured_report') result = {ok:true, report};
      else if (body.action === 'v7_report_history') result = {ok:true, reports:[{created_at:'2026-12-29T10:01:00Z', delivery:'SENT', report}], next:null};
      else if (['v7_catalog','v7_event_history','v7_readiness','command'].includes(body.action)) result = {ok:true, items:[], projects:[], events:[], reports:[], commands:[]};
      return r.fulfill({status:200, headers, json:result});
    }
    return r.abort();
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  return page;
};
const probe = (page) => page.evaluate(() => ({overflow: document.documentElement.scrollWidth - window.innerWidth, headings: document.querySelectorAll('#screen h2').length, text: (document.querySelector('#screen') || document.body).innerText.slice(0, 4000)}));
const results = [];
const check = async (name, page, marker) => {
  const p = await probe(page);
  const flat = p.text.replace(/\s+/g, ' ');
  const ok = p.headings >= 1 && p.overflow <= 0 && (marker ? flat.includes(marker) : true);
  results.push({name, ok, overflow: p.overflow, headings: p.headings, marker: marker || null, text: p.text.replace(/\s+/g, ' ')});
};
try {
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    for (const scheme of ['light', 'dark']) {
      const page = await openPage({width, height, scheme, state:'finished'});
      try {
        await page.getByText('Синхронизировано с OpenHands').waitFor({timeout:20000});
        for (const s of ['home','projects','reports','commands','defects','settings']) { await page.locator(`[data-page=${s}]`).dispatchEvent('click'); await page.locator('#screen h2').first().waitFor(); await page.waitForTimeout(120); await check(`${width}-${scheme}-${s}`, page, VIEW_MARKERS[s]); }
        await page.locator('[data-page=builds]').dispatchEvent('click'); await page.getByText('7.0.0').waitFor({timeout:8000}); await check(`${width}-${scheme}-builds`, page, 'Сборки');
        await page.locator('[data-page=diagnostics]').dispatchEvent('click'); await page.getByText('database').waitFor({timeout:8000}); await check(`${width}-${scheme}-diagnostics`, page, 'Диагностика');
        await page.locator('[data-page=projects]').dispatchEvent('click'); await page.locator('button.project').first().click(); await page.getByText('Исполнение').first().waitFor({timeout:8000}); await check(`${width}-${scheme}-detail`, page, 'Исполнение');
        await page.locator('[data-page=action-confirmation]').dispatchEvent('click'); await page.getByText('Подтверждение действия', {exact:true}).first().waitFor({timeout:8000}); await check(`${width}-${scheme}-action-confirmation`, page, 'Подтверждение действия');
        await page.locator('[data-page=defects]').dispatchEvent('click'); await page.getByText('tctrust24/Test').first().waitFor({timeout:8000}); await page.locator('button.project', {hasText:'tctrust24/Test'}).first().click(); await page.getByText('Кнопка не отвечает').first().waitFor({timeout:8000}); await page.locator('button.project', {hasText:'Кнопка не отвечает'}).first().click(); await page.getByText('История').first().waitFor({timeout:8000}); await check(`${width}-${scheme}-defect-dialog`, page, 'История');
      } finally { await page.close(); }
      for (const state of ['loading','empty','error','unauthorized','running','finished']) {
        const p2 = await openPage({width, height, scheme, state});
        try { if (state === 'loading') await p2.waitForTimeout(900); else await p2.getByText('Синхронизировано с OpenHands').waitFor({timeout:20000}).catch(() => {}); await p2.waitForTimeout(250); await check(`${width}-${scheme}-state-${state}`, p2, STATE_MARKERS[state]); } finally { await p2.close(); }
      }
    }
  }
} finally { await browser.close(); }
const failed = results.filter(r => !r.ok);
if (process.env.DOM_DUMP) { for (const f of failed) console.log('DUMP ' + JSON.stringify({n:f.name,ov:f.overflow,h:f.headings,m:f.marker,has:f.text.includes(f.marker)}) + ' :: ' + (f.text || '').replace(/\s+/g, ' ').slice(0, 260)); }
const failedReal = failed;
console.log(JSON.stringify({asserted: results.length, passed: results.length - failedReal.length, failed: failedReal.length, samples: failedReal.map(f => f.name)}));
if (failedReal.length) process.exit(1);
