import { test as base, expect } from '@playwright/test';
import { tiffBlock, SAMPLE_GPS } from '../helpers.mjs';

// 모든 테스트에서 pageerror 0건을 보장한다.
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(page);
    expect(errors, `pageerror ${errors.length}건: ${errors.join(' | ')}`).toEqual([]);
  },
});

export { expect };

// 브라우저가 만든 진짜 JPEG/PNG를 받아, 손으로 만든 메타데이터 구간을 끼워 넣는다.
// (Node에는 이미지 인코더가 없으므로 픽셀은 브라우저가, 구조는 테스트가 만든다.)
export async function canvasImage(page, { type = 'image/jpeg', width = 64, height = 48 } = {}) {
  const dataUrl = await page.evaluate(
    ({ type, width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#3f8f6a';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#10231a';
      ctx.fillRect(width * 0.12, height * 0.12, width * 0.36, height * 0.36);
      ctx.fillStyle = '#f4f8f3';
      ctx.fillRect(width * 0.55, height * 0.55, width * 0.3, height * 0.2);
      return canvas.toDataURL(type, 0.92);
    },
    { type, width, height },
  );
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

function seg(marker, payload) {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
}

export function withExif(jpeg, exifSpec, { xmp = false, comment = null } = {}) {
  const tiff = tiffBlock(exifSpec);
  const parts = [0xff, 0xd8];
  parts.push(...seg(0xe1, [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]));
  if (xmp) parts.push(...seg(0xe1, [...Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>', 'latin1')]));
  if (comment) parts.push(...seg(0xfe, [...Buffer.from(comment, 'latin1')]));
  parts.push(...jpeg.subarray(2));
  return Buffer.from(parts);
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let c = -1;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const length = data.length;
  const head = [((length >>> 24) & 0xff), (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff];
  const body = [...Buffer.from(type, 'latin1'), ...data];
  const crc = crc32(body);
  return [...head, ...body, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
}

// PNG의 IEND 앞에 텍스트·eXIf 청크를 끼워 넣는다.
export function pngWithChunks(png, { text = null, exif = null } = {}) {
  const chunks = [];
  if (text) chunks.push(...pngChunk('tEXt', [...Buffer.from(`Software\0${text}`, 'latin1')]));
  if (exif) chunks.push(...pngChunk('eXIf', [...tiffBlock(exif)]));
  // IEND 청크(12바이트) 앞에 삽입
  return Buffer.concat([png.subarray(0, png.length - 12), Buffer.from(chunks), png.subarray(png.length - 12)]);
}

export const FULL_EXIF = {
  make: 'Apple',
  model: 'iPhone 15 Pro',
  software: '17.4.1',
  datetimeOriginal: '2026:11:30 08:08:12',
  lens: 'iPhone 15 Pro back camera 6.765mm f/1.78',
  orientation: 1,
  gps: SAMPLE_GPS,
};

export async function upload(page, buffer, name = 'photo.jpg', type = 'image/jpeg') {
  await page.setInputFiles('#file', { name, mimeType: type, buffer });
}

export async function saveDownload(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const path = await download.path();
  const { readFile } = await import('node:fs/promises');
  return { name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(path)) };
}

export const rowsText = (page) => page.$$eval('#findings-body tr', (rows) => rows.map((row) => row.innerText.replace(/\s+/g, ' ').trim()));
