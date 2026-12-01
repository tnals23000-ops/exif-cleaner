import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspect,
  detectFormat,
  stripJpeg,
  jpegSegments,
  needsReencode,
  cleanName,
  formatBytes,
  findingCount,
  exifFromTiff,
  orientationIgnored,
  MAX_BYTES,
  MAX_PIXELS,
} from '../src/core.js';
import { jpegWithExif, pngWithText, webpWithExif, heicHeader, tiffBlock, SAMPLE_GPS } from './helpers.mjs';

const FULL_EXIF = {
  make: 'Apple',
  model: 'iPhone 15 Pro',
  software: '17.4.1',
  datetime: '2026:11:30 08:08:12',
  datetimeOriginal: '2026:11:30 08:08:12',
  lens: 'iPhone 15 Pro back camera 6.765mm f/1.78',
  orientation: 6,
  gps: SAMPLE_GPS,
  thumbnail: true,
};

const kinds = (report) => report.findings.map((finding) => finding.kind);

test('형식 판별: JPEG·PNG·WebP·HEIC·알 수 없음', () => {
  assert.equal(detectFormat(jpegWithExif()), 'jpeg');
  assert.equal(detectFormat(pngWithText()), 'png');
  assert.equal(detectFormat(webpWithExif({ exif: FULL_EXIF })), 'webp');
  assert.equal(detectFormat(heicHeader()), 'heic');
  assert.equal(detectFormat(heicHeader('heix')), 'heic');
  assert.equal(detectFormat(new Uint8Array([0x47, 0x49, 0x46, 0x38])), 'unknown');
  assert.equal(detectFormat(new Uint8Array([])), 'unknown');
});

test('JPEG EXIF: 위치·기기·렌즈·촬영시각·소프트웨어·회전·썸네일을 읽는다', () => {
  const report = inspect(jpegWithExif({ exif: FULL_EXIF, width: 4032, height: 3024 }));
  assert.equal(report.format, 'jpeg');
  assert.equal(report.width, 4032);
  assert.equal(report.height, 3024);
  assert.equal(report.orientation, 6);
  assert.deepEqual(kinds(report), ['gps', 'device', 'lens', 'datetime', 'software', 'orientation', 'thumbnail']);
  const gps = report.findings.find((finding) => finding.kind === 'gps');
  assert.equal(gps.value, '37.48320, 127.03539');
  assert.equal(gps.altitude, 42.5);
  assert.deepEqual(report.gps, { lat: 37.4832, lon: 127.035389, altitude: 42.5, latRef: 'N', lonRef: 'E' });
  assert.equal(report.findings.find((finding) => finding.kind === 'device').value, 'Apple iPhone 15 Pro');
  assert.equal(report.findings.find((finding) => finding.kind === 'datetime').value, '2026-11-30 08:08:12');
});

test('JPEG EXIF: 회전 값이 1이면 방향 항목을 만들지 않는다', () => {
  const report = inspect(jpegWithExif({ exif: { make: 'Apple', orientation: 1 } }));
  assert.equal(report.orientation, 1);
  assert.deepEqual(kinds(report), ['device']);
});

test('JPEG EXIF: 남·서 좌표는 음수로 계산한다', () => {
  const report = inspect(
    jpegWithExif({ exif: { gps: { lat: [[33, 1], [51, 1], [3600, 100]], lon: [[151, 1], [12, 1], [0, 1]], latRef: 'S', lonRef: 'W' } } }),
  );
  assert.equal(report.gps.lat, -33.86);
  assert.equal(report.gps.lon, -151.2);
  assert.equal(report.findings[0].value, '-33.86000, -151.20000');
});

test('JPEG EXIF: 빅엔디언(MM) TIFF도 같은 값을 읽는다', () => {
  const report = inspect(jpegWithExif({ exif: { little: false, make: 'Canon', model: 'EOS R5', orientation: 3, gps: SAMPLE_GPS } }));
  assert.equal(report.findings.find((finding) => finding.kind === 'device').value, 'Canon EOS R5');
  assert.equal(report.orientation, 3);
  assert.equal(report.gps.lat, 37.4832);
});

test('JPEG EXIF: GPS 블록은 있지만 좌표를 못 읽으면 위치 항목만 남기고 값은 비운다', () => {
  const report = inspect(jpegWithExif({ exif: { gps: { lat: [], lon: [] } } }));
  const gps = report.findings.find((finding) => finding.kind === 'gps');
  assert.ok(gps);
  assert.equal(gps.value, '');
});

test('JPEG: XMP·IPTC·주석·JFXX 썸네일도 항목으로 센다', () => {
  const report = inspect(jpegWithExif({ exif: false, xmp: true, iptc: true, comment: 'shot by bob', jfxx: true }));
  assert.deepEqual(kinds(report), ['thumbnail', 'xmp', 'iptc', 'comment']);
  assert.equal(report.findings.find((finding) => finding.kind === 'comment').value, 'shot by bob');
});

test('JPEG: 메타데이터가 없으면 항목 0건', () => {
  const report = inspect(jpegWithExif({ exif: false }));
  assert.equal(findingCount(report), 0);
  assert.equal(report.orientation, null);
});

test('stripJpeg: APP1·APP13·COM을 잘라내고 나머지 바이트는 그대로 둔다', () => {
  const original = jpegWithExif({ exif: FULL_EXIF, xmp: true, iptc: true, comment: 'hello' });
  const segments = jpegSegments(original);
  const removed = segments
    .filter((segment) => segment.marker === 0xe1 || segment.marker === 0xed || segment.marker === 0xfe)
    .reduce((sum, segment) => sum + (segment.dataEnd - segment.start), 0);
  const stripped = stripJpeg(original);
  assert.ok(stripped instanceof Uint8Array);
  assert.equal(stripped.length, original.length - removed);
  assert.equal(stripped[0], 0xff);
  assert.equal(stripped[1], 0xd8);
  assert.equal(stripped[stripped.length - 2], 0xff);
  assert.equal(stripped[stripped.length - 1], 0xd9);
  // 지운 구간만 빼고 원본 바이트가 그대로 이어져야 한다(화질 손실 없는 경로).
  const expected = [];
  let cursor = 0;
  for (const segment of segments) {
    if (segment.marker !== 0xe1 && segment.marker !== 0xed && segment.marker !== 0xfe) continue;
    expected.push(...original.subarray(cursor, segment.start));
    cursor = segment.dataEnd;
  }
  expected.push(...original.subarray(cursor));
  assert.deepEqual([...stripped], expected);
});

test('stripJpeg: 지운 파일을 다시 읽으면 0건', () => {
  const original = jpegWithExif({ exif: FULL_EXIF, xmp: true, iptc: true, comment: 'hi' });
  assert.ok(findingCount(inspect(original)) >= 7);
  const after = inspect(stripJpeg(original));
  assert.deepEqual(after.findings, []);
  assert.equal(after.gps, null);
  assert.equal(after.orientation, null);
});

test('stripJpeg: JFXX 썸네일 APP0도 지운다', () => {
  const original = jpegWithExif({ exif: false, jfxx: true });
  assert.deepEqual(kinds(inspect(original)), ['thumbnail']);
  assert.deepEqual(inspect(stripJpeg(original)).findings, []);
  assert.ok(stripJpeg(original).length < original.length);
});

test('stripJpeg: 지울 것이 없으면 바이트가 완전히 같다', () => {
  const original = jpegWithExif({ exif: false });
  assert.deepEqual([...stripJpeg(original)], [...original]);
});

test('stripJpeg: 구조를 해석할 수 없으면 null', () => {
  assert.equal(stripJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0x01])), null);
  assert.equal(stripJpeg(new Uint8Array([0x00, 0x01])), null);
  assert.equal(stripJpeg(new Uint8Array([])), null);
  const truncated = jpegWithExif({ exif: FULL_EXIF }).subarray(0, 12);
  assert.equal(stripJpeg(truncated), null);
});

test('stripJpeg: EOI 뒤에 붙은 꼬리 바이트를 버린다', () => {
  const original = jpegWithExif({ exif: false });
  const withTail = new Uint8Array([...original, 1, 2, 3, 4]);
  const stripped = stripJpeg(withTail);
  assert.equal(stripped.length, original.length);
  assert.deepEqual([...stripped], [...original]);
});

test('needsReencode: 회전된 JPEG·PNG·WebP는 다시 그려야 한다', () => {
  assert.equal(needsReencode('jpeg', { orientation: 1 }), false);
  assert.equal(needsReencode('jpeg', { orientation: null }), false);
  assert.equal(needsReencode('jpeg', { orientation: 6 }), true);
  assert.equal(needsReencode('png', { orientation: null }), true);
  assert.equal(needsReencode('webp', { orientation: null }), true);
});

test('PNG: 텍스트·XMP·파일 시각·eXIf를 읽는다', () => {
  const report = inspect(pngWithText({ text: 'Adobe Photoshop 25.0', xmp: true, time: true, exif: { make: 'Apple', model: 'iPhone 15 Pro', gps: SAMPLE_GPS } }));
  assert.equal(report.format, 'png');
  assert.equal(report.width, 24);
  assert.equal(report.height, 18);
  assert.deepEqual(kinds(report), ['gps', 'device', 'xmp', 'text', 'time']);
  assert.equal(report.findings.find((finding) => finding.kind === 'text').value, 'Adobe Photoshop 25.0');
});

test('PNG: 메타데이터가 없으면 0건', () => {
  assert.equal(findingCount(inspect(pngWithText())), 0);
});

test('WebP: EXIF·XMP 청크를 읽는다', () => {
  const report = inspect(webpWithExif({ exif: FULL_EXIF, xmp: true }));
  assert.equal(report.format, 'webp');
  assert.deepEqual(kinds(report), ['gps', 'device', 'lens', 'datetime', 'software', 'orientation', 'thumbnail', 'xmp']);
  assert.equal(report.gps.lat, 37.4832);
});

test('WebP: 메타데이터가 없으면 0건', () => {
  assert.equal(findingCount(inspect(webpWithExif())), 0);
});

test('알 수 없는 형식·빈 파일은 항목 0건이고 예외가 없다', () => {
  assert.deepEqual(inspect(new Uint8Array([1, 2, 3])).findings, []);
  assert.deepEqual(inspect(heicHeader()).findings, []);
});

test('깨진 TIFF는 예외 없이 빈 값', () => {
  const garbage = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0xff, 0xff, 0xff, 0x7f, 1, 2, 3]);
  const facts = exifFromTiff(garbage, 0, garbage.length);
  assert.equal(facts.gps, null);
  assert.equal(facts.make, null);
  const empty = tiffBlock({});
  assert.equal(inspect(jpegWithExif({ exif: {} })).findings.length, 0);
  assert.ok(empty.length >= 8);
});

test('cleanName: -clean을 붙이고 실제 저장 형식의 확장자를 쓴다', () => {
  assert.equal(cleanName('IMG_4821.JPG', 'jpeg'), 'IMG_4821-clean.jpg');
  assert.equal(cleanName('스크린샷 2026-11-30.png', 'png'), '스크린샷 2026-11-30-clean.png');
  assert.equal(cleanName('photo.webp', 'webp'), 'photo-clean.webp');
  assert.equal(cleanName('HEIC.HEIC', 'jpeg'), 'HEIC-clean.jpg');
  assert.equal(cleanName('', 'jpeg'), 'photo-clean.jpg');
  assert.equal(cleanName('a/b:c*.jpg', 'jpeg'), 'a-b-c--clean.jpg');
});

test('formatBytes: B·KB·MB 경계', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(999), '999 B');
  assert.equal(formatBytes(1000), '1.0 KB');
  assert.equal(formatBytes(2500000), '2.5 MB');
  assert.equal(formatBytes(Number.NaN), '—');
});

test('한도 상수는 휴대폰 사진을 넉넉히 담는다', () => {
  assert.ok(MAX_BYTES >= 20 * 1000 * 1000);
  assert.ok(MAX_PIXELS >= 40 * 1000 * 1000);
});

test('orientationIgnored: 회전 5~8인데 저장 크기 그대로면 회전이 적용되지 않은 것', () => {
  const rotated = { orientation: 6, width: 64, height: 48 };
  assert.equal(orientationIgnored(64, 48, rotated), true); // 회전이 적용되지 않았다
  assert.equal(orientationIgnored(48, 64, rotated), false); // 정상 적용
  assert.equal(orientationIgnored(64, 48, { orientation: 1, width: 64, height: 48 }), false);
  assert.equal(orientationIgnored(64, 48, { orientation: 3, width: 64, height: 48 }), false);
  assert.equal(orientationIgnored(64, 64, { orientation: 6, width: 64, height: 64 }), false); // 정사각형은 판별 불가
  assert.equal(orientationIgnored(64, 48, { orientation: 6, width: null, height: null }), false);
  assert.equal(orientationIgnored(64, 48, null), false);
});
