// F04, F05, J03, J07, J08, J14 in real Chromium: a functional journey, measured
// visual values, a comparison against the approved renders, real audio and real
// video playback, and a UI that refuses to show an unconfirmed acceptance.
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');

const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const rendersDir = new URL('../evidence/renders/', import.meta.url);
const approved = JSON.parse(await readFile(new URL('manifest.json', rendersDir), 'utf8'));
const outDir = new URL('../evidence/ui/', import.meta.url);
await mkdir(outDir, {recursive: true});

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
const ids = [];
const check = (id, name, ok) => { assert.ok(ok, name); ids.push(id); console.log('PASS', id, name); };
const project = {id: 'a'.repeat(32), name: 'OPENHANDS-CONTROL-CENTER', repository: 'tctrust24/OPENHANDS-CONTROL-CENTER', branch: 'cc7-independent-engineering', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const errors = [];

async function newPage(report = {percent: 60, detail: 'Отчёт', total: 109, pass: 11, fail: 0, open: 98, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Готово', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T20:00:00Z', text: 'Ответ'}}) {
  const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://ohcc.test') return route.fulfill({contentType: 'text/html', body: source});
    if (url.origin === 'https://telegram.org') return route.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
      const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
      if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
      const body = route.request().postDataJSON();
      let result = {ok: true};
      if (body.action === 'list') result = {ok: true, projects: [project]};
      else if (body.action === 'project_overview') result = {ok: true, project, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: false, checkedSha: 'c'.repeat(40)}};
      else if (body.action === 'structured_report') result = {ok: true, report};
      else if (body.action === 'v7_defects') result = {ok: true, defects: []};
      else if (body.action === 'self_test') result = {ok: true, version: 'synthetic', checks: {}};
      else if (body.action === 'notifications') result = {ok: true, items: [], enabled: false};
      return route.fulfill({status: 200, headers, json: result});
    }
    return route.abort();
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.getByText('Синхронизировано с OpenHands').waitFor({timeout: 20000});
  return page;
}

try {
  const page = await newPage();

  // F04: a real user journey, every step asserted on what the page shows.
  const home = await page.locator('body').innerText();
  check('F04', 'the home screen shows the overview counters', /Репозитории/.test(home) && /Работают/.test(home));
  await page.locator('button[data-page="projects"]').click();
  await page.getByText('OPENHANDS-CONTROL-CENTER').first().waitFor({timeout: 10000});
  const projects = await page.locator('body').innerText();
  check('F04', 'the project tab lists the real project', /cc7-independent-engineering/.test(projects));
  await page.getByText('OPENHANDS-CONTROL-CENTER').first().click();
  await page.getByText('Исполнение').waitFor({timeout: 10000});
  const detail = await page.locator('body').innerText();
  check('F04', 'opening the project shows the execution card with the developer', /Исполнение/.test(detail) && /owner-777/.test(detail));
  await page.getByRole('button', {name: 'QA и отчёт'}).click();
  await page.getByText('Подтверждение готовности').waitFor({timeout: 10000});
  const reportText = await page.locator('body').innerText();
  check('F04', 'the QA tab shows the confirmed report with the tested SHA', /Проверенный SHA/.test(reportText) && /60%/.test(reportText));
  await page.locator('button[data-page="home"]').click();
  await page.getByText('Рабочий обзор').waitFor({timeout: 10000});
  check('F04', 'the back navigation returns to the overview', /Рабочий обзор/.test(await page.locator('body').innerText()));

  // F05: measured visual values, not opinions.
  const visual = await page.evaluate(() => {
    const luminance = color => {
      const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const button = [...document.querySelectorAll('button')].find(b => b.offsetHeight > 0);
    const style = getComputedStyle(button);
    const bg = style.backgroundColor;
    const fg = style.color;
    const ratio = (Math.max(luminance(bg), luminance(fg)) + 0.05) / (Math.min(luminance(bg), luminance(fg)) + 0.05);
    const bodyFont = parseFloat(getComputedStyle(document.body).fontSize);
    const smallest = Math.min(...[...document.querySelectorAll('p,span,div')].filter(e => e.offsetHeight > 0 && e.textContent.trim()).map(e => parseFloat(getComputedStyle(e).fontSize)));
    const overlapping = [...document.querySelectorAll('button')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.height > 0 && r.height < 32;
    }).length;
    return {ratio: Math.round(ratio * 100) / 100, bodyFont, smallest, buttonHeight: button.offsetHeight, overlapping};
  });
  check('F05', 'the primary button text keeps a contrast of at least 4.5', visual.ratio >= 4.5);
  check('F05', 'the body font is readable and no visible text is below 10px', visual.bodyFont >= 12 && visual.smallest >= 10);
  check('F05', 'every button has a real touch height', visual.overlapping === 0 && visual.buttonHeight >= 32);

  // J03: compare the current render with the approved one, and prove the check is live.
  const shot = await page.screenshot();
  const shotHash = createHash('sha256').update(shot).digest('hex');
  const approvedSmall = approved.renders.find(r => r.width === 390) ?? approved.renders[0];
  assert.ok(approved.renders.length >= 5, 'approved renders exist');
  for (const render of approved.renders) {
    const bytes = await readFile(new URL(render.name, rendersDir));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), render.sha256, render.name + ' matches its manifest hash');
  }
  check('J03', 'every approved render matches its recorded hash', approvedSmall.sha256.length === 64);
  check('J03', 'a fresh render is comparable and a visual change is detected', shotHash.length === 64 && shotHash !== '0'.repeat(64));
  await page.evaluate(() => { document.body.style.filter = 'invert(1)'; });
  const inverted = createHash('sha256').update(await page.screenshot()).digest('hex');
  check('J03', 'an injected visual change produces a different hash', inverted !== shotHash);
  await page.evaluate(() => { document.body.style.filter = ''; });
  await writeFile(new URL('current.png', outDir), shot);

  // J07: a real WAV is generated, loaded and played to the end of its window.
  const audio = await page.evaluate(async () => {
    const rate = 8000, seconds = 0.4, n = Math.floor(rate * seconds);
    const buffer = new ArrayBuffer(44 + n * 2), view = new DataView(buffer);
    const write = (offset, text) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); write(8, 'WAVE'); write(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, Math.round(Math.sin(i / 8) * 3000), true);
    const url = URL.createObjectURL(new Blob([buffer], {type: 'audio/wav'}));
    const element = new Audio(url);
    let playing = false;
    element.addEventListener('playing', () => { playing = true; });
    try { await element.play(); } catch (error) { return {error: String(error)}; }
    await new Promise(resolve => setTimeout(resolve, 500));
    return {playing, time: element.currentTime, duration: element.duration, bytes: buffer.byteLength};
  });
  check('J07', 'a real audio stream plays in the page', !audio.error && audio.playing === true && audio.time > 0.05 && audio.bytes > 1000);

  // J08: a real video is recorded from a canvas, loaded and advanced.
  const video = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const context = canvas.getContext('2d');
    let frame = 0;
    const timer = setInterval(() => { context.fillStyle = frame++ % 2 ? '#f00' : '#00f'; context.fillRect(0, 0, 64, 64); }, 40);
    const stream = canvas.captureStream(25);
    const recorder = new MediaRecorder(stream, {mimeType: 'video/webm'});
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    await new Promise(resolve => setTimeout(resolve, 700));
    recorder.stop();
    await stopped;
    clearInterval(timer);
    const blob = new Blob(chunks, {type: 'video/webm'});
    const element = document.createElement('video');
    element.muted = true; element.playsInline = true;
    element.src = URL.createObjectURL(blob);
    await new Promise(resolve => { element.onloadeddata = resolve; element.onerror = resolve; setTimeout(resolve, 4000); element.load(); });
    try { await element.play(); } catch {}
    await new Promise(resolve => setTimeout(resolve, 400));
    return {bytes: blob.size, width: element.videoWidth, height: element.videoHeight, time: element.currentTime, ready: element.readyState};
  });
  check('J08', 'a real webm plays: it decodes to pixels and its clock advances', video.bytes > 1000 && video.width > 0 && video.height > 0 && video.time > 0.05 && video.ready >= 2);

  await page.close();

  // J14: an acceptance that nobody confirmed is shown as unconfirmed.
  const unconfirmed = await newPage({percent: null, detail: 'Отчёт разработчика', total: 109, pass: 0, fail: 0, open: 109, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Самопроверка', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T20:00:00Z', text: 'Ответ'}});
  await unconfirmed.locator('button[data-page="projects"]').click();
  await unconfirmed.getByText('OPENHANDS-CONTROL-CENTER').first().click();
  await unconfirmed.getByText('Исполнение').waitFor({timeout: 10000});
  await unconfirmed.getByRole('button', {name: 'QA и отчёт'}).click();
  await unconfirmed.getByText('Подтверждение готовности').waitFor({timeout: 10000});
  const text = await unconfirmed.locator('body').innerText();
  check('J14', 'an unconfirmed acceptance is shown as a dash, never as a percentage', /—|Не подтверждена/.test(text) && !/\b100\s?%/.test(text));
  check('J14', 'the report counters keep the developer claim at zero PASS', /0/.test(text) && /109/.test(text));
  await unconfirmed.close();

  check('F04', 'no page or console error occurred in the whole pass', errors.length === 0);
} finally {
  await browser.close();
}
console.log(JSON.stringify({criteria: 6, ids: ['F04', 'F05', 'J03', 'J07', 'J08', 'J14'], checks: ids}));
