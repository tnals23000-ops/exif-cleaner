import { test, expect, canvasImage, withExif, pngWithChunks, upload, saveDownload, rowsText, FULL_EXIF } from './fixtures.js';
import { inspect } from '../../src/core.js';

test('첫 화면: 한국어 기본, 사진 전에는 저장 비활성', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.locator('h1')).toContainText('사진에 숨은 위치');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#clean-card')).toBeHidden();
  await expect(page.locator('#report-empty')).toBeVisible();
  await expect(page.locator('#badge')).toBeHidden();
  await expect(page.locator('#status')).toHaveText('아직 사진을 고르지 않았어요.');
  await expect(page.locator('#drop')).toBeVisible();
  // 사진을 고르기 전에는 결과가 아니라 안내다(중립 상태).
  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'idle');
  await expect(page.locator('.stamp-label')).toHaveText('브라우저 안에서만');
  await expect(page.locator('.stamp-big')).toHaveText('올리면 바로 확인');
  await expect(page.locator('.stamp-sub')).toHaveText('사진은 서버로 가지 않아요');
});

test('EXIF 있는 JPEG: 위치·기기를 보여주고 저장을 켠다', async ({ page }) => {
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page), FULL_EXIF), 'IMG_4821.jpg');

  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'danger');
  await expect(page.locator('.stamp-big')).toHaveText('위치 노출');
  await expect(page.locator('.stamp-label')).toHaveText('지금 올리면 찍은 곳이 그대로 드러나요');
  // GPS 좌표(37.4832, 127.0354)는 양재동 부근으로 바뀌어 위도·경도와 함께 뜬다.
  await expect(page.locator('.stamp-sub')).toHaveText('서울 서초구 양재동 부근 · 37.4832, 127.0354');
  await expect(page.locator('#badge-text')).toHaveText('위치 정보 포함됨');
  await expect(page.locator('#badge-count')).toHaveText('5건 찾았어요');
  const rows = await rowsText(page);
  expect(rows.length).toBe(5);
  expect(rows.join(' | ')).toContain('위치 (GPS) 37.48320, 127.03539 · 42.5 m');
  expect(rows.join(' | ')).toContain('촬영 기기 Apple iPhone 15 Pro');
  expect(rows.join(' | ')).toContain('촬영 일시 2026-11-30 08:08:12');
  expect(rows.join(' | ')).toContain('소프트웨어 17.4.1');
  await expect(page.locator('#verify')).toHaveText('다시 읽어 확인 — 남은 정보 0건 ✓');
  await expect(page.locator('#method')).toHaveText('화질 그대로 — 메타데이터 구간만 잘라냈어요.');
  await expect(page.locator('#save')).toBeEnabled();
  await expect(page.locator('#findings-body tr.removed')).toHaveCount(5);
  await expect(page.locator('#status')).toHaveText('정리가 끝났어요. 아래 버튼으로 저장하세요.');
  await expect(page.locator('#file-name')).toHaveText('IMG_4821.jpg');
});

test('GPS 지역명: 청담동 좌표는 위치 노출과 함께 동네 이름을 보여 준다', async ({ page }) => {
  await page.goto('/');
  const gps = { lat: [[37, 1], [31, 1], [2352, 100]], lon: [[127, 1], [2, 1], [3156, 100]], latRef: 'N', lonRef: 'E', altitude: 42.5 };
  await upload(page, withExif(await canvasImage(page), { ...FULL_EXIF, gps }), 'cheongdam.jpg');
  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'danger');
  await expect(page.locator('.stamp-big')).toHaveText('위치 노출');
  await expect(page.locator('.stamp-sub')).toHaveText('서울 강남구 청담동 부근 · 37.5232, 127.0421');
});

test('저장한 JPEG은 EXIF·GPS가 0건이고 화소가 그대로다', async ({ page }) => {
  await page.goto('/');
  const original = withExif(await canvasImage(page, { width: 64, height: 48 }), FULL_EXIF);
  await upload(page, original, 'IMG_4821.jpg');
  await expect(page.locator('#save')).toBeEnabled();

  const { name, bytes } = await saveDownload(page);
  expect(name).toBe('IMG_4821-clean.jpg');
  // 저장을 마치면 경고가 초록 안내로 바뀐다.
  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'safe');
  await expect(page.locator('.stamp-big')).toHaveText('숨은 정보 없음!');
  const report = inspect(bytes);
  expect(report.format).toBe('jpeg');
  expect(report.findings).toEqual([]);
  expect(report.gps).toBe(null);
  expect(report.width).toBe(64);
  expect(report.height).toBe(48);
  // 원본보다 작고, 원본 바이트와 다르다(메타데이터 구간이 빠졌다).
  expect(bytes.length).toBeLessThan(original.length);
});

test('회전된 사진(orientation 6)은 바로 세워 저장한다', async ({ page }) => {
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page, { width: 64, height: 48 }), { ...FULL_EXIF, orientation: 6 }), 'rotated.jpg');
  await expect(page.locator('#method')).toHaveText('사진을 바로 세워 다시 저장했어요 (JPEG 95%).');
  await expect(page.locator('#badge-count')).toHaveText('6건 찾았어요');

  const { bytes } = await saveDownload(page);
  const report = inspect(bytes);
  expect(report.findings).toEqual([]);
  expect(report.width).toBe(48);
  expect(report.height).toBe(64);
});

test('메타데이터 없는 JPEG: 0건 안내, 그래도 저장할 수 있고 바이트가 같다', async ({ page }) => {
  await page.goto('/');
  const clean = await canvasImage(page);
  await upload(page, clean, 'clean.jpg');

  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'safe');
  await expect(page.locator('.stamp-big')).toHaveText('숨은 정보 없음!');
  await expect(page.locator('.stamp-sub')).toHaveText('안심하고 올려도 돼요 · 서버 전송 0');
  await expect(page.locator('#badge-text')).toHaveText('메타데이터 없음');
  await expect(page.locator('#badge-count')).toHaveText('지울 정보가 없어요');
  await expect(page.locator('#findings-wrap')).toBeHidden();
  await expect(page.locator('#note')).toContainText('지울 정보가 없어 화소가 그대로예요');
  await expect(page.locator('#verify')).toHaveText('다시 읽어 확인 — 남은 정보 0건 ✓');

  const { bytes } = await saveDownload(page);
  expect([...bytes]).toEqual([...clean]);
});

test('PNG: 텍스트 블록을 읽고 지운다', async ({ page }) => {
  await page.goto('/');
  const png = pngWithChunks(await canvasImage(page, { type: 'image/png', width: 32, height: 24 }), { text: 'Adobe Photoshop 25.0' });
  await upload(page, png, 'design.png', 'image/png');

  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'caution');
  await expect(page.locator('.stamp-big')).toHaveText('정보 노출');
  await expect(page.locator('.stamp-label')).toHaveText('위치는 없지만 기기·시각이 남아 있어요');
  await expect(page.locator('.stamp-sub')).toHaveText('정리된 버튼으로 한 번에 지울 수 있어요');
  await expect(page.locator('#badge-text')).toHaveText('위치 정보는 없어요');
  const rows = await rowsText(page);
  expect(rows.join(' | ')).toContain('텍스트 블록 Adobe Photoshop 25.0');
  await expect(page.locator('#method')).toHaveText('PNG로 다시 저장했어요 (화소 그대로).');

  const { name, bytes } = await saveDownload(page);
  expect(name).toBe('design-clean.png');
  const report = inspect(bytes);
  expect(report.format).toBe('png');
  expect(report.findings).toEqual([]);
});

test('영어 토글: 정적 문구와 동적 라벨이 함께 바뀐다', async ({ page }) => {
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page), FULL_EXIF), 'photo.jpg');
  await page.click('#language');

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('h1')).toContainText('gone from the file');
  await expect(page.locator('#save')).toHaveText('Save clean photo ↓');
  await expect(page.locator('.stamp-big')).toHaveText('GPS EXPOSED');
  await expect(page.locator('.stamp-label')).toHaveText('Posting this reveals where you were');
  await expect(page.locator('.stamp-sub')).toHaveText('near Yangjae-dong, Seocho-gu, Seoul · 37.4832, 127.0354');
  await expect(page.locator('#badge-text')).toHaveText('Location found');
  await expect(page.locator('#badge-count')).toHaveText('5 items found');
  const rows = await rowsText(page);
  expect(rows.join(' | ')).toContain('Location (GPS)');
  expect(rows.join(' | ')).toContain('Camera Apple iPhone 15 Pro');
  await expect(page.locator('#verify')).toHaveText('Read again — 0 items left ✓');
  await expect(page.locator('#status')).toHaveText('Done. Save it with the button below.');

  await page.click('#language');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.locator('#badge-text')).toHaveText('위치 정보 포함됨');
  await expect(page.locator('.stamp-big')).toHaveText('위치 노출');
  await expect(page.locator('.stamp-sub')).toHaveText('서울 서초구 양재동 부근 · 37.4832, 127.0354');
  await expect(page.locator('#save')).toHaveText('깨끗한 사진 저장 ↓');
});

test('사진이 아닌 파일과 HEIC는 이유를 알려준다', async ({ page }) => {
  await page.goto('/');
  await upload(page, Buffer.from('not an image at all'), 'notes.txt', 'text/plain');
  await expect(page.locator('#error')).toBeVisible();
  await expect(page.locator('#error')).toHaveText('이 파일은 JPEG·PNG·WebP 사진이 아니에요.');
  await expect(page.locator('#save')).toBeDisabled();

  const heic = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]);
  await upload(page, heic, 'IMG_0001.HEIC', 'image/heic');
  await expect(page.locator('#error')).toContainText('HEIC');
  await expect(page.locator('#save')).toBeDisabled();
});

test('두 장을 끌어다 놓으면 첫 장만 쓰고 알린다', async ({ page }) => {
  await page.goto('/');
  const first = withExif(await canvasImage(page), FULL_EXIF);
  const second = withExif(await canvasImage(page), { ...FULL_EXIF, model: 'Galaxy S24' });
  const dataTransfer = await page.evaluateHandle(
    ({ a, b }) => {
      const toBytes = (base64) => Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([toBytes(a)], 'first.jpg', { type: 'image/jpeg' }));
      transfer.items.add(new File([toBytes(b)], 'second.jpg', { type: 'image/jpeg' }));
      return transfer;
    },
    { a: first.toString('base64'), b: second.toString('base64') },
  );
  await page.dispatchEvent('#drop', 'drop', { dataTransfer });
  await expect(page.locator('#note')).toHaveText('한 장씩 정리해요 — 첫 번째 사진만 불러왔어요.');
  await expect(page.locator('#file-name')).toHaveText('first.jpg');
  const rows = await rowsText(page);
  expect(rows.join(' | ')).toContain('Apple iPhone 15 Pro');
  expect(rows.join(' | ')).not.toContain('Galaxy S24');
});

test('다른 사진 고르기: 처음 상태로 돌아간다', async ({ page }) => {
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page), FULL_EXIF), 'a.jpg');
  await expect(page.locator('#save')).toBeEnabled();
  await page.click('#reset');
  await expect(page.locator('#save')).toBeDisabled();
  await expect(page.locator('#clean-card')).toBeHidden();
  await expect(page.locator('#badge')).toBeHidden();
  await expect(page.locator('#photo-preview')).toBeHidden();
  await expect(page.locator('#report-empty')).toBeVisible();
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('#status')).toHaveText('아직 사진을 고르지 않았어요.');
  await expect(page.locator('#stamp')).toHaveAttribute('data-state', 'idle');
  await expect(page.locator('.stamp-big')).toHaveText('올리면 바로 확인');
});

test('가로 넘침이 없다', async ({ page }) => {
  await page.goto('/');
  const fits = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(await fits()).toBe(true);
  await upload(page, withExif(await canvasImage(page), { ...FULL_EXIF, lens: 'iPhone 15 Pro back camera 6.765mm f/1.78 — 아주 긴렌즈이름테스트' }), 'long-name-photo-with-a-very-long-file-name-that-should-wrap.jpg');
  await expect(page.locator('#save')).toBeEnabled();
  expect(await fits()).toBe(true);
  await page.click('#language');
  expect(await fits()).toBe(true);
});

test('모바일: 저장을 누르면 사진첩 저장 안내가 뜬다', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), '모바일 프로젝트에서만 확인한다');
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page), FULL_EXIF), 'IMG_4821.jpg');
  await expect(page.locator('#save')).toBeEnabled();

  const download = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#save');
  await expect(page.locator('#save-modal')).toBeVisible();
  await expect(page.locator('#save-modal-img')).toHaveAttribute('src', /^blob:/);
  await expect(page.locator('#save-modal')).toContainText('길게 눌러');
  await expect(page.locator('#save-modal-share')).toBeHidden(); // 이 브라우저에는 공유 시트가 없다
  await download;

  await page.keyboard.press('Escape');
  await expect(page.locator('#save-modal')).toBeHidden();
});

test('데스크톱: 저장은 바로 내려받고 모달을 열지 않는다', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.startsWith('mobile'), '데스크톱 프로젝트에서만 확인한다');
  await page.goto('/');
  await upload(page, withExif(await canvasImage(page), FULL_EXIF), 'IMG_4821.jpg');
  const { name, bytes } = await saveDownload(page);
  expect(name).toBe('IMG_4821-clean.jpg');
  expect(inspect(bytes).findings).toEqual([]);
  await expect(page.locator('#save-modal')).toBeHidden();
});

test('<img> 경로도 EXIF 회전을 적용한다 (createImageBitmap 옵션을 무시하는 브라우저용 대비)', async ({ page }) => {
  await page.goto('/');
  const jpeg = withExif(await canvasImage(page, { width: 64, height: 48 }), { ...FULL_EXIF, orientation: 6 });
  const size = await page.evaluate(async (bytes) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
    const src = URL.createObjectURL(blob);
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    URL.revokeObjectURL(src);
    return { width: canvas.width, height: canvas.height };
  }, [...jpeg]);
  expect(size).toEqual({ width: 48, height: 64 });
});

test('?lang=en으로 들어오면 영어로 열리고 주소·제목·설명·hreflang이 맞춰진다', async ({ page }) => {
  await page.goto('/?lang=en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle(/remove GPS/);
  expect(await page.locator('meta[name="description"]').getAttribute('content')).toContain('never uploaded');
  expect(new URL(page.url()).searchParams.get('lang')).toBe('en');
  await page.click('#language');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page).toHaveTitle(/위치·기기정보/);
  expect(await page.locator('meta[name="description"]').getAttribute('content')).toContain('전송되지 않습니다');
  expect(new URL(page.url()).searchParams.get('lang')).toBeNull();
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', 'https://handyfultools.com/exif-cleaner/?lang=en');
});
