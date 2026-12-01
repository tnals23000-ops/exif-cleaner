// 라이브 배포 확인: 공개 URL을 실제 브라우저로 조작하고, 내려받은 파일을 다시 파싱한다.
// 사용: LIVE_URL=https://tnals23000-ops.github.io/exif-cleaner/ node scripts/live-check.mjs
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { inspect } from '../src/core.js';
import { canvasImage, withExif } from '../tests/browser/fixtures.js';

const url = (process.env.LIVE_URL || 'https://tnals23000-ops.github.io/exif-cleaner/').replace(/\/?$/, '/');
const out = process.env.OUT_DIR || 'qa/live';
await mkdir(out, { recursive: true });

const exif = {
  make: 'Apple',
  model: 'iPhone 15 Pro',
  software: '17.4.1',
  datetimeOriginal: '2026:12:01 21:05:11',
  lens: 'iPhone 15 Pro back camera 6.765mm f/1.78',
  orientation: 1,
  // 청담동 좌표: 라이브 화면에 '위치 노출'과 '서울 강남구 청담동 부근'이 함께 뜨는지 본다.
  gps: { lat: [[37, 1], [31, 1], [2352, 100]], lon: [[127, 1], [2, 1], [3156, 100]], latRef: 'N', lonRef: 'E', altitude: 42.5 },
};

const browser = await chromium.launch();
const report = { url, startedAt: new Date().toISOString(), cases: [] };

async function run(label, contextOptions, screenshot, { rotated = false } = {}) {
  const errors = [];
  const context = await browser.newContext({ acceptDownloads: true, ...contextOptions });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  const started = Date.now();
  const response = await page.goto(url, { waitUntil: 'load' });
  const title = await page.title();
  const base = await canvasImage(page, { width: rotated ? 80 : 64, height: rotated ? 60 : 48 });
  const photo = withExif(base, rotated ? { ...exif, orientation: 6 } : exif);
  await page.setInputFiles('#file', { name: photo.length ? 'live-photo.jpg' : 'x.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page.waitForFunction(() => !document.querySelector('#save').disabled, null, { timeout: 30000 });
  const badge = await page.textContent('#badge-text');
  const stamp = await page.evaluate(() => {
    const box = document.querySelector('#stamp');
    return { state: box.dataset.state, label: box.querySelector('.stamp-label').textContent, big: box.querySelector('.stamp-big').textContent, sub: box.querySelector('.stamp-sub').textContent };
  });
  const rows = await page.$$eval('#findings-body tr', (nodes) => nodes.map((node) => node.innerText.replace(/\s+/g, ' ').trim()));
  const verify = await page.textContent('#verify');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  await page.screenshot({ path: `${out}/${screenshot}`, fullPage: true });

  let saved = null;
  if (label === 'desktop') {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    const path = await download.path();
    const bytes = new Uint8Array(await readFile(path));
    const after = inspect(bytes);
    saved = { name: download.suggestedFilename(), bytes: bytes.length, findings: after.findings.length, width: after.width, height: after.height, gps: after.gps };
  } else {
    await page.click('#save');
    await page.waitForTimeout(700);
    saved = { modal: await page.isVisible('#save-modal') };
    await page.screenshot({ path: `${out}/${screenshot.replace('.png', '-modal.png')}`, fullPage: false });
  }

  report.cases.push({ label, status: response?.status(), title, stamp, badge, rows, verify, noHorizontalOverflow: overflow, saved, pageErrors: errors, ms: Date.now() - started });
  await context.close();
  await page.close();
}

await run('desktop', { viewport: { width: 1440, height: 900 } }, 'desktop-1440.png');
await run('desktop-rotated', { viewport: { width: 1440, height: 900 } }, 'desktop-1440-rotated.png', { rotated: true });
await run('mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' }, 'mobile-390.png');

await browser.close();
report.finishedAt = new Date().toISOString();
console.log(JSON.stringify(report, null, 2));
