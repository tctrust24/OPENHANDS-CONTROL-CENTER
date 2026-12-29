// C06/C07: build the visual package from the real panel in real Chromium.
// Every section, both target widths, both themes, hashed into a manifest that the
// accompanying test re-verifies from the bytes on disk.
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium} = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../', import.meta.url);
const OUT = new URL('visual/', ROOT);
const source = await readFile(new URL('../../index.html', ROOT), 'utf8');

const project = {id: 'a'.repeat(32), name: 'Проект визуального пакета', repository: 'tctrust24/Test', branch: 'main', execution: 'FINISHED', sandbox: 'PAUSED', developer: 'owner-777', model: 'openhands/deepseek-v4.1-flash'};
const report = {percent: 60, detail: 'Отчёт разработчика', total: 109, pass: 11, fail: 0, open: 98, testedCommit: 'c'.repeat(40), head: 'c'.repeat(40), stage: 'P03', summary: 'Очередь отчётов готова', groups: [], issues: [], lastDeveloperMessage: {timestamp: '2026-12-29T10:00:00Z', text: 'Полный ответ разработчика.'}};
const defect = {id: 'tctrust24/Test#0001', projectId: 'tctrust24/Test', repository: 'tctrust24/Test', number: '0001', title: 'Кнопка не отвечает', severity: 'MAJOR', kind: 'VISUAL', state: 'ASSIGNED', developer: 'owner-777', attachments: [{name: 'shot.png', size: 10, sha256: 'a'.repeat(64)}], history: [{state: 'OPEN', at: '2026-12-29T10:00:00Z'}, {state: 'ASSIGNED', at: '2026-12-29T10:01:00Z'}]};

const browser = await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), headless: true, args: ['--no-sandbox']});
const files = [];
try {
  await rm(OUT, {recursive: true, force: true});
  await mkdir(OUT, {recursive: true});
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    for (const scheme of ['light', 'dark']) {
      const page = await browser.newPage({viewport: {width, height}, colorScheme: scheme, isMobile: width < 500, hasTouch: width < 500});
      await page.route('**/*', async r => {
        const url = new URL(r.request().url());
        if (url.origin === 'http://ohcc.test') return r.fulfill({contentType: 'text/html', body: source});
        if (url.origin === 'https://telegram.org') return r.fulfill({contentType: 'application/javascript', body: 'window.Telegram={WebApp:{initData:"synthetic",ready(){},expand(){}}};'});
        if (url.hostname === 'ebhvdcncwxymbonwonzh.supabase.co') {
          const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS'};
          if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
          const body = r.request().postDataJSON();
          let result = {ok: true};
          if (body.action === 'list') result = {ok: true, projects: [project]};
          else if (body.action === 'self_test') result = {ok: true, version: 'visual', checks: {}};
          else if (body.action === 'notifications') result = {ok: true, items: [], enabled: false};
          else if (body.action === 'v7_defects') result = {ok: true, defects: [defect]};
          else if (body.action === 'project_overview') result = {ok: true, project, head: 'c'.repeat(40), writeEnabled: false, policy: {exclusive: true, stopGate: false, checkedSha: 'c'.repeat(40)}};
          else if (body.action === 'structured_report') result = {ok: true, report};
          else if (body.action === 'v7_report_history') result = {ok: true, reports: [{created_at: '2026-12-29T10:01:00Z', delivery: 'SENT', report}], next: null};
          else if (['v7_catalog', 'v7_event_history', 'v7_readiness', 'command'].includes(body.action)) result = {ok: true, items: [], projects: [], events: [], reports: [], commands: []};
          return r.fulfill({status: 200, headers, json: result});
        }
        return r.abort();
      });
      await page.goto('http://ohcc.test/?v7preview=1');
      await page.getByText('Синхронизировано с OpenHands').waitFor();
      const shot = async name => {
        const file = `${width}-${name}${scheme === 'dark' ? '-dark' : ''}.png`;
        const bytes = await page.screenshot({fullPage: true});
        await writeFile(new URL(file, OUT), bytes);
        files.push({file, width, height, scheme, view: name, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length});
      };
      for (const section of ['home', 'projects', 'reports', 'commands', 'defects', 'settings']) {
        await page.locator(`[data-page=${section}]`).click();
        await page.locator('#screen h2').first().waitFor();
        await page.waitForTimeout(150);
        await shot(section);
      }
      await page.locator('[data-page=projects]').click();
      await page.locator('button.project').first().click();
      await page.getByText('Исполнение').first().waitFor();
      await shot('detail');
      await page.locator('[data-page=defects]').click();
      await page.getByText('Кнопка не отвечает').waitFor();
      await page.locator('button.project', {hasText: 'Кнопка не отвечает'}).click();
      await page.getByText('История').waitFor();
      await shot('defect-dialog');
      await page.close();
    }
  }
} finally {
  await browser.close();
}
files.sort((a, b) => a.file.localeCompare(b.file));
await writeFile(new URL('SHA256SUMS', OUT), files.map(f => `${f.sha256}  ${f.file}`).join('\n') + '\n');
await writeFile(new URL('manifest.json', OUT), JSON.stringify({
  schema: 'ohcc.visual.package.v1',
  generatedBy: '.ohcc/v7/env/make-visuals.mjs',
  chromium: (await import('node:child_process')).execFileSync(process.env.CHROMIUM_PATH || '/usr/lib/chromium/chromium', ['--version']).toString().trim(),
  viewports: [[390, 844], [1280, 900]],
  themes: ['light', 'dark'],
  files,
}, null, 2) + '\n');
console.log(JSON.stringify({files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0)}));
