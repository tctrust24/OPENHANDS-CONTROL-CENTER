// K01/K06 in the panel: a real ZIP built by builds.mjs is rendered from a
// read-only v7_builds answer, and a non-allowlisted field never reaches the DOM.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {buildEntry, versionHistory} from '../../../supabase/functions/openhands-control-center/v7/builds.mjs';
const {chromium} = createRequire('/workspace/.ohcc-env/nodeqa/node_modules/index.js')('playwright');
const src = await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/index.html', 'utf8');
const bytes = new Uint8Array(await readFile('/workspace/project/OPENHANDS-CONTROL-CENTER/.ohcc/v7/tests/fixtures/k01-required.zip'));
const head = 'a'.repeat(40);
const entry = await buildEntry({channel:'TEST', bytes, testedCommit:head, version:'7.0.0', head, qaReport:'QA-REPORT.md', builtAt:'2026-12-29'});
const hostile = {...entry, secretPath:'/etc/shadow', internalToken:'leak-me'};
const history = versionHistory([hostile, {...entry, channel:'STORE', version:'7.0.1'}]);
const results = [];
const run = async (name, fn) => { try { await fn(); results.push(name + ':PASS'); } catch (e) { results.push(name + ':FAIL ' + e.message); process.exitCode = 1; } };
const b = await chromium.launch({executablePath:'/usr/bin/chromium', headless:true, args:['--no-sandbox']});
await run('K01 panel renders allowlisted entry fields', async () => {
  const page = await b.newPage({viewport:{width:390,height:844}});
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
    if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
    const body = r.request().postDataJSON ? r.request().postDataJSON() : {};
    if (body.action === 'v7_builds') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, readOnly:true, builds:history}});
    if (body.action === 'list') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[], next:null}});
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true}});
  });
  await page.goto('http://ohcc.test/'); await page.waitForTimeout(800);
  await page.locator('[data-page=builds]').click();
  await page.waitForTimeout(900);
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, /7\.0\.0/);
  assert.match(text, new RegExp(entry.sha256.slice(0, 12)));
  assert.match(text, /CRC32: \d+/);
  await page.close();
});
await run('K01 non-allowlisted fields never reach the DOM', async () => {
  const page = await b.newPage({viewport:{width:390,height:844}});
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
    if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
    const body = r.request().postDataJSON ? r.request().postDataJSON() : {};
    if (body.action === 'v7_builds') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, readOnly:true, builds:history}});
    if (body.action === 'list') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[], next:null}});
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true}});
  });
  await page.goto('http://ohcc.test/'); await page.waitForTimeout(800);
  await page.locator('[data-page=builds]').click();
  await page.waitForTimeout(900);
  const text = await page.evaluate(() => document.body.innerText);
  assert.doesNotMatch(text, /leak-me/, 'internal token must not render');
  assert.doesNotMatch(text, /\/etc\/shadow/, 'internal path must not render');
  await page.close();
});
await run('K06 history keeps both channels', async () => {
  const page = await b.newPage({viewport:{width:390,height:844}});
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.origin === 'http://ohcc.test') return r.fulfill({contentType:'text/html', body:src});
    if (u.origin === 'https://telegram.org') return r.fulfill({contentType:'application/javascript', body:'window.Telegram={WebApp:{initData:"s",ready(){},expand(){}}};'});
    const body = r.request().postDataJSON ? r.request().postDataJSON() : {};
    if (body.action === 'v7_builds') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, readOnly:true, builds:history}});
    if (body.action === 'list') return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true, projects:[], next:null}});
    return r.fulfill({status:200, headers:{'access-control-allow-origin':'*'}, json:{ok:true}});
  });
  await page.goto('http://ohcc.test/'); await page.waitForTimeout(800);
  await page.locator('[data-page=builds]').click();
  await page.waitForTimeout(900);
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, /TEST/); assert.match(text, /STORE/);
  await page.close();
});
await b.close();
console.log(JSON.stringify({cases: results}));
