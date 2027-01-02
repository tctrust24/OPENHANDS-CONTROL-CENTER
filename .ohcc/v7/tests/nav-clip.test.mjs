// Mobile navigation contract: no label may be clipped or overlap its neighbour
// at the three supported narrow widths.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/node_modules/index.js')('playwright');
const src = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const b = await chromium.launch({executablePath:'/usr/bin/chromium', headless:true, args:['--no-sandbox']});
const report = []; const failed = [];
for (const width of [360, 390, 430]) {
  const page = await b.newPage({viewport:{width, height:844}});
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
    if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[], next:null}});
  });
  await page.goto('http://ohcc.test/'); await page.waitForTimeout(700);
  const m = await page.evaluate(() => [...document.querySelectorAll('.nav button')].map(el => {
    const r = el.getBoundingClientRect();
    return {t: el.textContent.trim(), clipX: el.scrollWidth - el.clientWidth, clipY: el.scrollHeight - el.clientHeight, h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top)};
  }));
  const clipped = m.filter(x => x.clipX > 0 || x.clipY > 0).map(x => x.t);
  // Only neighbours on the same row can overlap; a wrapped row starts at the left edge.
  const overlapping = m.filter((x, i) => i > 0 && x.top === m[i - 1].top && x.left < m[i - 1].right - 1).map(x => x.t);
  if (clipped.length) failed.push(width + ' clipped: ' + clipped.join(','));
  if (overlapping.length) failed.push(width + ' overlapping: ' + overlapping.join(','));
  report.push({width, buttons: m.length, clipped, overlapping});
  await page.close();
}
await b.close();
console.log(JSON.stringify({asserted: report.length * 2, report, failed}));
if (failed.length) process.exit(1);
