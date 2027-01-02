// G02/G03 local contract smoke: every navigation page renders without a runtime
// error against a read-only server double. The double is a FIXTURE, not live data.
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/node_modules/index.js')('playwright');
const src = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const b = await chromium.launch({executablePath:'/usr/bin/chromium', headless:true, args:['--no-sandbox']});
const page = await b.newPage({viewport:{width:390,height:844}});
const errs = [];
page.on('pageerror', e => errs.push(String(e).slice(0,160)));
page.on('console', m => { if (m.type() === 'error') errs.push('console:' + m.text().slice(0,160)); });
await page.route('**/*', r => {
  const u = new URL(r.request().url());
  if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
  if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
  return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[], builds:[], next:null}});
});
await page.goto('http://ohcc.test/'); await page.waitForTimeout(700);
const pages = await page.evaluate(() => [...document.querySelectorAll('.nav button')].map(x => x.dataset.page));
const report = [];
for (const p of pages) {
  const before = errs.length;
  await page.locator(`[data-page=${p}]`).click();
  await page.waitForTimeout(450);
  const text = await page.evaluate(() => (document.querySelector('#screen')?.innerText ?? '').trim());
  report.push({page: p, rendered: text.length > 0, newErrors: errs.length - before});
}
await b.close();
const failed = report.filter(r => !r.rendered || r.newErrors > 0);
console.log(JSON.stringify({source: 'FIXTURE not live', pages: report.length, failed, errors: errs.slice(0,3)}));
if (failed.length) process.exit(1);
