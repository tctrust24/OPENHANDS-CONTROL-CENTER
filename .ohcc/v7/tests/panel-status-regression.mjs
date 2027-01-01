// Status semantics and stale-load protection for the panel, asserted in real Chromium.
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/index.js')('playwright');
const source = await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/index.html', 'utf8');
const proj = (over) => ({id:'a'.repeat(32), name:'Проект визуального пакета', repository:'tctrust24/Test', branch:'main', ...over});
const CASES = [
  {name:'RUNNING', project:proj({execution:'RUNNING', sandbox:'RUNNING'}), marker:'1 Работают'},
  {name:'PAUSED', project:proj({execution:'FINISHED', sandbox:'PAUSED'}), marker:'1 Приостановлены'},
  {name:'FINISHED', project:proj({execution:'FINISHED', sandbox:'FINISHED'}), marker:'Работают 0'},
  {name:'UNKNOWN', project:proj({execution:undefined, sandbox:undefined}), marker:'1 Статус не подтверждён'},
];
const browser = await chromium.launch({executablePath:'/usr/bin/chromium', headless:true, args:['--no-sandbox']});
const run = async (handler) => {
  const page = await browser.newPage({viewport:{width:1280, height:900}});
  await page.route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:source});
    if (url.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') return handler(r, r.request().postDataJSON());
    return r.abort();
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  return page;
};
const text = (page) => page.evaluate(() => document.querySelector('#screen').innerText.replace(/\s+/g, ' '));
const results = [];
try {
  for (const c of CASES) {
    const page = await run(async (r, body) => r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects: body.action === 'list' ? [c.project] : [], next:null}}));
    await page.waitForTimeout(1200);
    const t = await text(page);
    results.push({name:c.name, ok:t.includes(c.marker), marker:c.marker});
    await page.close();
  }
  // A second load started while the first is still in flight must not interleave its data.
  let call = 0;
  const page = await run(async (r, body) => {
    if (body.action !== 'list') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true}});
    call += 1;
    const first = call === 1;
    if (first) await new Promise(res => setTimeout(res, 2500));
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[proj(first ? {name:'ПЕРВЫЙ', execution:'FINISHED', sandbox:'PAUSED'} : {name:'ВТОРОЙ', execution:'FINISHED', sandbox:'PAUSED'})], next:null}});
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('#refresh').click());
  await page.waitForTimeout(3500);
  const t = await text(page);
  results.push({name:'STALE_LOAD', ok:t.includes('ПЕРВЫЙ') && !t.includes('ВТОРОЙ'), marker:'первый ответ не перебит вторым'});
  await page.close();
} finally { await browser.close(); }
const failed = results.filter(r => !r.ok);
console.log(JSON.stringify({asserted:results.length, passed:results.length-failed.length, failed:failed.length, cases:results.map(r => r.name + ':' + (r.ok ? 'PASS' : 'FAIL'))}));
if (failed.length) process.exit(1);
