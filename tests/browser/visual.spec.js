import { test, expect, canvasImage, withExif, upload, FULL_EXIF } from './fixtures.js';

// 화면 증거: 각 뷰포트에서 처음 화면·확인 화면·영어 화면을 qa/에 남긴다.
test('화면 캡처', async ({ page }, testInfo) => {
  const size = testInfo.project.name.startsWith('mobile') ? 'mobile-390' : 'desktop-1440';
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await page.screenshot({ path: `qa/${size}-empty.png`, fullPage: true });

  await upload(page, withExif(await canvasImage(page, { width: 96, height: 72 }), FULL_EXIF), 'IMG_4821.jpg');
  await expect(page.locator('#save')).toBeEnabled();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `qa/${size}-checked.png`, fullPage: true });

  await page.click('#language');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `qa/${size}-english.png`, fullPage: true });
});
