// 테스트용 사진 바이트를 만든다. 외부 이미지 라이브러리 없이 EXIF(TIFF)·PNG·WebP
// 구조만 손으로 조립하므로, 파서가 무엇을 읽고 무엇을 지우는지 바이트 단위로 확인할 수 있다.

const ASCII = (text) => [...text].map((ch) => ch.charCodeAt(0));

export function tiffBlock(spec = {}) {
  const little = spec.little !== false;
  const u16 = (value) => (little ? [value & 0xff, (value >> 8) & 0xff] : [(value >> 8) & 0xff, value & 0xff]);
  const u32 = (value) =>
    little
      ? [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]
      : [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
  const ascii = (tag, text) => ({ tag, type: 2, count: ASCII(text).length + 1, bytes: [...ASCII(text), 0] });
  const short = (tag, value) => ({ tag, type: 3, count: 1, bytes: u16(value) });
  const long = (tag, value) => ({ tag, type: 4, count: 1, bytes: u32(value) });
  const rational = (tag, values) => ({
    tag,
    type: 5,
    count: values.length,
    bytes: values.flatMap(([numerator, denominator]) => [...u32(numerator), ...u32(denominator)]),
  });

  const ifd0 = [];
  if (spec.make) ifd0.push(ascii(0x010f, spec.make));
  if (spec.model) ifd0.push(ascii(0x0110, spec.model));
  if (spec.orientation) ifd0.push(short(0x0112, spec.orientation));
  if (spec.software) ifd0.push(ascii(0x0131, spec.software));
  if (spec.datetime) ifd0.push(ascii(0x0132, spec.datetime));

  const exif = [];
  if (spec.datetimeOriginal) exif.push(ascii(0x9003, spec.datetimeOriginal));
  if (spec.lens) exif.push(ascii(0xa434, spec.lens));

  const gps = [];
  if (spec.gps) {
    const { lat, lon, latRef = 'N', lonRef = 'E', altitude } = spec.gps;
    gps.push(ascii(0x0001, latRef));
    gps.push(rational(0x0002, lat));
    gps.push(ascii(0x0003, lonRef));
    gps.push(rational(0x0004, lon));
    if (altitude !== undefined) gps.push(rational(0x0006, [[Math.round(altitude * 10), 10]]));
  }

  const hasExif = exif.length > 0;
  const hasGps = gps.length > 0;
  const n0 = ifd0.length + (hasExif ? 1 : 0) + (hasGps ? 1 : 0);
  const ifd0Offset = 8;
  const ifd0End = ifd0Offset + 2 + 12 * n0 + 4;
  const exifOffset = ifd0End;
  const exifEnd = exifOffset + (hasExif ? 2 + 12 * exif.length + 4 : 0);
  const gpsOffset = exifEnd;
  const gpsEnd = gpsOffset + (hasGps ? 2 + 12 * gps.length + 4 : 0);
  let cursor = gpsEnd;

  const pointers = [];
  if (hasExif) pointers.push(long(0x8769, exifOffset));
  if (hasGps) pointers.push(long(0x8825, gpsOffset));
  const ifd0Entries = [...ifd0, ...pointers];

  const entries = [...ifd0Entries, ...exif, ...gps];
  for (const entry of entries) {
    if (entry.bytes.length > 4) {
      entry.offset = cursor;
      cursor += entry.bytes.length;
    }
  }
  const ifd1Offset = spec.thumbnail ? cursor : 0;
  if (spec.thumbnail) cursor += 2 + 12 * 2 + 4;

  const out = [];
  const push = (bytes) => out.push(...bytes);
  push(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  push(u16(42));
  push(u32(ifd0Offset));

  const writeIfd = (ifdEntries, next) => {
    push(u16(ifdEntries.length));
    for (const entry of ifdEntries) {
      push(u16(entry.tag));
      push(u16(entry.type));
      push(u32(entry.count));
      if (entry.bytes.length > 4) push(u32(entry.offset));
      else push([...entry.bytes, ...new Array(4 - entry.bytes.length).fill(0)]);
    }
    push(u32(next));
  };

  writeIfd(ifd0Entries, ifd1Offset);
  if (hasExif) writeIfd(exif, 0);
  if (hasGps) writeIfd(gps, 0);
  for (const entry of entries) if (entry.bytes.length > 4) push(entry.bytes);
  if (spec.thumbnail) writeIfd([long(0x0201, 0), long(0x0202, 0)], 0);
  return new Uint8Array(out);
}

export const SAMPLE_GPS = {
  lat: [[37, 1], [28, 1], [5952, 100]],
  lon: [[127, 1], [2, 1], [740, 100]],
  latRef: 'N',
  lonRef: 'E',
  altitude: 42.5,
};

export function jpegWithExif(options = {}) {
  const width = options.width ?? 40;
  const height = options.height ?? 30;
  const parts = [];
  const segment = (marker, payload) => {
    const length = payload.length + 2;
    parts.push(0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload);
  };

  parts.push(0xff, 0xd8); // SOI
  if (options.jfxx) segment(0xe0, [...ASCII('JFXX'), 0, 0x10, 1, 2, 3, 4, 5, 6, 7]);
  else segment(0xe0, [...ASCII('JFIF'), 0, 0x01, 0x01, 0, 0, 1, 0, 1, 0, 0]);

  if (options.exif !== false) {
    const tiff = tiffBlock(options.exif === undefined ? { make: 'Apple', model: 'iPhone 15 Pro' } : options.exif);
    segment(0xe1, [...ASCII('Exif'), 0, 0, ...tiff]);
  }
  if (options.xmp) segment(0xe1, [...ASCII('http://ns.adobe.com/xap/1.0/'), 0, ...ASCII('<x:xmpmeta>hi</x:xmpmeta>')]);
  if (options.iptc) segment(0xed, [...ASCII('Photoshop 3.0'), 0, ...ASCII('8BIM-iptc')]);
  if (options.comment) segment(0xfe, ASCII(options.comment));
  segment(0xdb, [0, ...new Array(64).fill(16)]); // 양자화 테이블(내용은 검사하지 않는다)
  segment(0xc0, [8, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  segment(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 0x3f, 0]);
  parts.push(0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc); // 압축 데이터(내용은 검사하지 않는다)
  parts.push(0xff, 0xd9); // EOI
  return new Uint8Array(parts);
}

export function pngWithText(options = {}) {
  const chunk = (type, data) => {
    const length = data.length;
    return [((length >>> 24) & 0xff), (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff, ...ASCII(type), ...data, 0, 0, 0, 0];
  };
  const width = options.width ?? 24;
  const height = options.height ?? 18;
  const ihdr = [(width >>> 24) & 0xff, (width >>> 16) & 0xff, (width >>> 8) & 0xff, width & 0xff, (height >>> 24) & 0xff, (height >>> 16) & 0xff, (height >>> 8) & 0xff, height & 0xff, 8, 6, 0, 0, 0];
  const parts = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  parts.push(...chunk('IHDR', ihdr));
  if (options.text) parts.push(...chunk('tEXt', [...ASCII('Software'), 0, ...ASCII(options.text)]));
  if (options.xmp) parts.push(...chunk('iTXt', [...ASCII('XML:com.adobe.xmp'), 0, 0, 0, 0, 0, ...ASCII('<x/>')]));
  if (options.time) parts.push(...chunk('tIME', [0x07, 0xea, 12, 1, 10, 30, 15]));
  if (options.exif) {
    const tiff = tiffBlock(options.exif);
    parts.push(...chunk('eXIf', [...tiff]));
  }
  parts.push(...chunk('IDAT', [1, 2, 3, 4]));
  parts.push(...chunk('IEND', []));
  return new Uint8Array(parts);
}

export function webpWithExif(options = {}) {
  const chunk = (type, data) => {
    const pad = data.length % 2 ? [0] : [];
    return [...ASCII(type), data.length & 0xff, (data.length >>> 8) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 24) & 0xff, ...data, ...pad];
  };
  const body = [];
  if (options.exif) body.push(...chunk('EXIF', [...tiffBlock(options.exif)]));
  if (options.xmp) body.push(...chunk('XMP ', [...ASCII('<x:xmpmeta/>')]));
  body.push(...chunk('VP8 ', [1, 2, 3, 4]));
  const riff = [...ASCII('RIFF'), (body.length + 4) & 0xff, ((body.length + 4) >>> 8) & 0xff, ((body.length + 4) >>> 16) & 0xff, ((body.length + 4) >>> 24) & 0xff, ...ASCII('WEBP'), ...body];
  return new Uint8Array(riff);
}

export function heicHeader(brand = 'heic') {
  const bytes = [0, 0, 0, 0x18, ...ASCII('ftyp'), ...ASCII(brand), 0, 0, 0, 0, ...ASCII('mif1'), ...ASCII('heic')];
  return new Uint8Array(bytes);
}
