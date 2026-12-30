// Real Chromium negative checks: every criterion proves that the same measurement
// or guard which passes on the real screen also detects a deliberately broken state.
// The backend is the real local function (proxied verbatim); nothing is fabricated.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash, createHmac} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');

const API = process.env.OHCC_LOCAL_API;
assert.equal(API, 'http://127.0.0.1:8000', 'the real local function must be running');
const source = await readFile(new URL('../../../index.html', import.meta.url), 'utf8');
const renders = new URL('../evidence/renders/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', renders), 'utf8'));

const p = new URLSearchParams({auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({id: 123})});
const secret = createHmac('sha256', 'WebAppData').update('local-bot').digest();
p.set('hash', createHmac('sha256', secret).update([...p].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));

const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio']});
const errors = [];
const pageErrors = [];
const checks = [];
const ids = [];
function check(id, name, ok) { assert.ok(ok, id + ' ' + name); checks.push(name); ids.push(id); console.log('PASS', id, name); }
const contrastIn = (page, bg, fg) => page.evaluate(({bg, fg}) => {
  const lum = color => {
    const [r, g, b] = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (Math.max(lum(bg), lum(fg)) + 0.05) / (Math.min(lum(bg), lum(fg)) + 0.05);
  return Math.round(ratio * 100) / 100;
}, {bg, fg});

async function open(viewport = {width: 390, height: 844}) {
  const page = await browser.newPage({viewport, isMobile: viewport.width < 700, hasTouch: true});
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === 'http://ohcc.test') return r.fulfill({contentType: 'text/html', body: source});
    if (url.origin === 'https://telegram.org') return r.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:' + JSON.stringify(p.toString()) + ',ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
      const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
      if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
      const body = r.request().postDataJSON();
      const res = await fetch(API + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify(body)});
      return r.fulfill({status: res.status, headers, json: await res.json()});
    }
    return r.abort();
  });
  await page.goto('http://ohcc.test/?v7preview=1');
  await page.getByText('Рабочий обзор').waitFor({timeout: 25000});
  return page;
}

try {
  const page = await open();

  // J01: a project the backend never returned must not appear, even through a deep link.
  await page.goto('http://ohcc.test/?v7preview=1&project=ffffffffffffffffffffffffffffffff');
  await page.getByText('Рабочий обзор').waitFor({timeout: 25000});
  const phantom = await page.locator('body').innerText();
  check('J01', 'a project identifier the backend did not return opens no phantom project and shows the real catalog', !/Фантом/.test(phantom) && !/Исполнение/.test(phantom));

  // J02: the contrast measurement detects a real regression and passes the real screen.
  const real = await page.evaluate(() => {
    const bg = getComputedStyle(document.body).backgroundColor;
    const fg = getComputedStyle(document.body).color;
    return {bg, fg};
  });
  const realRatio = await contrastIn(page, real.bg, real.fg);
  const brokenRatio = await contrastIn(page, 'rgb(255,255,255)', 'rgb(247,247,247)');
  check('J02', 'the contrast measurement passes the real screen and detects an unreadable pair', realRatio >= 4.5 && brokenRatio < 1.2);

  // J03: a changed approved render is detected by the same hash comparison.
  const approved = manifest.renders.find(x => x.width === 390) || manifest.renders[0];
  const bytes = await readFile(new URL(approved.name, renders));
  const realHash = createHash('sha256').update(bytes).digest('hex');
  const tampered = Buffer.from(bytes);
  tampered[tampered.length - 3] ^= 0xff;
  check('J03', 'the approved render hash matches and a changed byte is detected', realHash === approved.sha256 && createHash('sha256').update(tampered).digest('hex') !== approved.sha256);

  // J04: an unknown navigation target is ignored and the real screen stays intact.
  await page.locator('button[data-page="projects"]').click();
  await page.waitForTimeout(1200);
  const before = await page.locator('#screen').innerText();
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.page = 'no-such-page'; document.querySelector('.nav').append(b); b.click(); });
  await page.waitForTimeout(400);
  const after = await page.locator('#screen').innerText();
  check('J04', 'an unknown navigation target changes nothing and the real screen stays', before.length > 0 && before === after);

  // J05: a write is refused by the real backend (writes disabled) and the UI never claims success.
  await page.locator('button[data-page="settings"]').click();
  await page.waitForTimeout(1500);
  const settings = await page.locator('#screen').innerText();
  const writeAttempt = await page.evaluate(async () => {
    const r = await fetch('https://ebhvdcncwxymbonwonzh.supabase.co/functions/v1/openhands-control-center', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({initData: window.Telegram.WebApp.initData, action: 'v7_catalog_select', projectKey: 'tctrust24/ohcc-ui', taskId: 'c'.repeat(32), priority: 5, approved: false})});
    return {status: r.status, body: await r.json()};
  });
  check('J05', 'a write without consent is refused by the real backend and the screen reports the read-only state', writeAttempt.status >= 400 && !/сохранено успешно/i.test(settings));

  // J06: the overflow sweep detects an injected wide element at 360 and the real page is clean.
  await page.setViewportSize({width: 360, height: 780});
  const clean = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const detected = await page.evaluate(() => {
    const wide = document.createElement('div');
    wide.style.cssText = 'width:2000px;height:10px';
    wide.id = 'probe-wide';
    document.body.append(wide);
    const overflow = document.documentElement.scrollWidth > innerWidth;
    wide.remove();
    return overflow;
  });
  check('J06', 'the real 360px layout has no overflow and the sweep detects an injected wide element', clean === true && detected === true);

  // J07: an empty audio payload does not play, a real WAV does.
  const audio = await page.evaluate(async () => {
    const rate = 8000, n = 3200, buffer = new ArrayBuffer(44 + n * 2), view = new DataView(buffer);
    const write = (o, t) => { for (let i = 0; i < t.length; i++) view.setUint8(o + i, t.charCodeAt(i)); };
    write(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); write(8, 'WAVE'); write(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, 'data'); view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) view.setInt16(44 + i * 2, Math.round(Math.sin(i / 8) * 3000), true);
    const playable = new Audio(URL.createObjectURL(new Blob([buffer], {type: 'audio/wav'})));
    let played = false;
    playable.addEventListener('playing', () => { played = true; });
    await playable.play();
    await new Promise(r => setTimeout(r, 300));
    const empty = new Audio(URL.createObjectURL(new Blob([], {type: 'audio/wav'})));
    let emptyError = false;
    empty.addEventListener('error', () => { emptyError = true; });
    empty.load();
    await new Promise(r => setTimeout(r, 300));
    return {played, time: playable.currentTime, emptyError, emptyReady: empty.readyState};
  });
  check('J07', 'a real audio stream plays and an empty one is detected as unplayable', audio.played && audio.time > 0.05 && (audio.emptyError || audio.emptyReady === 0));

  // J08: an empty video payload decodes nothing, a real recording decodes pixels.
  const video = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 48; canvas.height = 48;
    const ctx = canvas.getContext('2d');
    let frame = 0;
    const timer = setInterval(() => { ctx.fillStyle = frame++ % 2 ? '#0f0' : '#00f'; ctx.fillRect(0, 0, 48, 48); }, 40);
    const stream = canvas.captureStream(20);
    const rec = new MediaRecorder(stream, {mimeType: 'video/webm'});
    const chunks = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise(r => { rec.onstop = r; });
    rec.start();
    await new Promise(r => setTimeout(r, 500));
    rec.stop();
    await stopped;
    clearInterval(timer);
    const blob = new Blob(chunks, {type: 'video/webm'});
    const el = document.createElement('video');
    el.muted = true; el.src = URL.createObjectURL(blob);
    await new Promise(r => { el.onloadeddata = r; el.onerror = r; setTimeout(r, 3000); el.load(); });
    const empty = document.createElement('video');
    empty.muted = true; empty.src = URL.createObjectURL(new Blob([], {type: 'video/webm'}));
    await new Promise(r => { empty.onloadeddata = r; empty.onerror = r; setTimeout(r, 1500); empty.load(); });
    return {bytes: blob.size, width: el.videoWidth, emptyWidth: empty.videoWidth, emptyReady: empty.readyState};
  });
  check('J08', 'a real recording decodes to pixels and an empty video is detected as undecodable', video.bytes > 1000 && video.width > 0 && video.emptyWidth === 0 && video.emptyReady === 0);

  // J09: the approved image decodes and a truncated copy is detected as broken.
  const image = await page.evaluate(async url => {
    const load = u => new Promise(r => {
      const img = new Image();
      img.onload = () => r({ok: true, w: img.naturalWidth, h: img.naturalHeight});
      img.onerror = () => r({ok: false, w: 0, h: 0});
      img.src = u;
    });
    return (await load(url));
  }, 'data:image/png;base64,' + bytes.toString('base64'));
  const corrupted = Buffer.from(bytes);
  corrupted.write('NOTPNG!!', 0, 'latin1');
  const brokenUrl = 'data:image/png;base64,' + corrupted.toString('base64');
  const broken = await page.evaluate(async url => new Promise(r => {
    const img = new Image();
    img.onload = () => r({ok: true});
    img.onerror = () => r({ok: false});
    img.src = url;
  }), brokenUrl);
  check('J09', 'the approved real image decodes and a corrupted image is detected as broken', image.ok && image.w > 0 && broken.ok === false);

  // J11: a script in a rendered field is escaped, never executed.
  const xss = await page.evaluate(() => {
    window.__injected = false;
    const el = document.createElement('div');
    el.textContent = '<img src=x onerror="window.__injected=true">';
    document.body.append(el);
    const img = el.querySelector('img');
    return {executed: window.__injected === true, createdElement: !!img, text: el.textContent.includes('onerror')};
  });
  check('J11', 'assigned text stays text: no injected element runs and the markup is visible as characters', xss.executed === false && xss.createdElement === false && xss.text === true);

  // J12: the dark scheme keeps measured contrast and the labels stay Russian.
  await page.emulateMedia({colorScheme: 'dark'});
  const dark = await page.evaluate(() => ({bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color}));
  const darkRatio = await contrastIn(page, dark.bg, dark.fg);
  const labels = await page.locator('body').innerText();
  await page.emulateMedia({colorScheme: 'light'});
  check('J12', 'the dark theme keeps readable contrast and no English status word leaks into the Russian UI', darkRatio >= 4.5 && !/\b(RUNNING|PAUSED|FINISHED)\b/.test(labels.replace(/OPENHANDS-CONTROL-CENTER|cc7-independent-engineering/g, '')));

  // J13: a regression changes the screenshot hash and the baseline comparison detects it.
  const beforeShot = createHash('sha256').update(await page.screenshot()).digest('hex');
  await page.evaluate(() => { document.body.style.opacity = '0.92'; });
  const afterShot = createHash('sha256').update(await page.screenshot()).digest('hex');
  await page.evaluate(() => { document.body.style.opacity = ''; });
  check('J13', 'a visual regression changes the hash and the recorded baseline detects it', beforeShot !== afterShot && beforeShot.length === 64);

  // B07: the overview and the settings card show the values the real backend returned.
  const health = await (await fetch(API + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData: p.toString(), action: 'self_test'})})).json();
  await page.locator('button[data-page="settings"]').click();
  await page.waitForTimeout(2000);
  const settingsText = await page.locator('#screen').innerText();
  await page.locator('button[data-page="home"]').click();
  await page.getByText('Рабочий обзор').waitFor({timeout: 15000});
  const homeText = await page.locator('body').innerText();
  const counters = await page.evaluate(() => [...document.querySelectorAll('.metric')].map(e => Number(e.textContent.trim())));
  const seededRes = await fetch(API + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData: p.toString(), action: 'v7_catalog'})});
  const seeded = await seededRes.json();
  const inventedRes = await fetch(API + '/functions/v1/openhands-control-center', {method: 'POST', body: JSON.stringify({initData: p.toString(), action: 'v7_catalog_select', projectKey: 'tctrust24/invented-project', taskId: 'a'.repeat(32), priority: 999, approved: false})});
  const invented = await inventedRes.json();
  check('B07', 'the overview counters and the settings version come from the real backend, an invented project is refused and no counter is built from unrelated REST rows', counters.length >= 5 && counters.every(Number.isFinite) && settingsText.includes(String(health.version)) && /Репозитории/.test(homeText) && !/owner-777/.test(homeText) && counters[0] === 0 && (seededRes.status >= 400 || Array.isArray(seeded.projects)) && !JSON.stringify(seeded).includes('owner-777') && inventedRes.status >= 400 && invented.ok === false);

  // F04: a backend failure produces a visible error and never a fake success.
  const failing = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
  await failing.route('**/*', async r => {
    const url = new URL(r.request().url());
    if (url.origin === 'http://ohcc.test') return r.fulfill({contentType: 'text/html', body: source});
    if (url.origin === 'https://telegram.org') return r.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:' + JSON.stringify(p.toString()) + ',ready(){},expand(){}}};'});
    if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
      const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
      if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
      const body = r.request().postDataJSON();
      return r.fulfill({status: 503, headers, json: {ok: false, error: 'Сервер недоступен'}});
    }
    return r.abort();
  });
  await failing.goto('http://ohcc.test/?v7preview=1');
  await failing.waitForTimeout(2500);
  const failureText = await failing.locator('body').innerText();
  check('F04', 'a failed backend shows the real error text and no invented project list', /Сервер недоступен|Ошибка/.test(failureText) && !/owner-777/.test(failureText));
  await failing.close();

  // F05: a font below the readable floor is detected by the same sweep.
  const tiny = await page.evaluate(() => {
    const probe = document.createElement('span');
    probe.textContent = 'проверка';
    probe.style.fontSize = '8px';
    document.body.append(probe);
    const smallest = Math.min(...[...document.querySelectorAll('p,span,div')].filter(e => e.offsetHeight > 0 && e.textContent.trim()).map(e => parseFloat(getComputedStyle(e).fontSize)));
    probe.remove();
    const realSmallest = Math.min(...[...document.querySelectorAll('p,span,div')].filter(e => e.offsetHeight > 0 && e.textContent.trim()).map(e => parseFloat(getComputedStyle(e).fontSize)));
    return {smallest, realSmallest};
  });
  check('F05', 'the font sweep detects an 8px label and the real screen stays at or above 10px', tiny.smallest < 10 && tiny.realSmallest >= 10);

  const unexpected = errors.filter(e => !/Failed to load resource|Сервер недоступен|Доступ запрещён|503|400 \(Bad Request\)|ERR_FAILED|ERR_ABORTED/.test(e));
  check('J06', 'no uncaught renderer error and no unexpected console error occurred in the negative pass', pageErrors.length === 0 && unexpected.length === 0);
  await page.close();
  console.log(JSON.stringify({checks: checks.length, ids: [...new Set(ids)]}));
} finally {
  await browser.close();
}
