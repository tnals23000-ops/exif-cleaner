// S004 사진 EXIF 삭제기 · core
// 브라우저와 Node 테스트가 함께 쓰는 순수 함수만 둔다.
//  - detectFormat: 파일 앞부분만 보고 형식 판별
//  - inspect: 사진에 남은 위치·기기·촬영 정보를 읽어 항목 목록으로 만든다
//  - stripJpeg: JPEG에서 APP1(EXIF·XMP)·APP13(IPTC)·COM(주석)·JFXX 썸네일 세그먼트만 잘라낸다
//  - cleanName / needsReencode: 저장 이름과 재인코딩 여부

export const MAX_BYTES = 40 * 1000 * 1000; // 40MB
export const MAX_PIXELS = 60 * 1000 * 1000; // 60MP
export const REENCODE_QUALITY = 0.95;

const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function matches(bytes, at, text) {
  if (at < 0 || at + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i += 1) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

function latin1(bytes, from, to) {
  let out = '';
  for (let i = from; i < to && i < bytes.length; i += 1) if (bytes[i] !== 0) out += String.fromCharCode(bytes[i]);
  return out;
}

function utf8(bytes, from, to) {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(from, Math.min(to, bytes.length)));
  } catch {
    return latin1(bytes, from, to);
  }
}

// ── 형식 판별 ────────────────────────────────────────────────────────────────

export function detectFormat(bytes) {
  if (!bytes || bytes.length < 4) return 'unknown';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 12 && matches(bytes, 0, 'RIFF') && matches(bytes, 8, 'WEBP')) return 'webp';
  if (bytes.length >= 12 && matches(bytes, 4, 'ftyp')) {
    const brand = latin1(bytes, 8, 12).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'heif', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }
  return 'unknown';
}

// ── JPEG 구조 ───────────────────────────────────────────────────────────────

// JPEG 마커를 따라가며 세그먼트 목록을 만든다. SOS 뒤의 압축 데이터는
// 마커 구조가 없으므로 마지막 EOI까지 한 덩어리로 기록한다.
export function jpegSegments(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const segments = [{ marker: 0xd8, start: 0, dataStart: 2, dataEnd: 2 }];
  let i = 2;
  while (i + 1 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    let p = i;
    while (bytes[p + 1] === 0xff) p += 1;
    const marker = bytes[p + 1];
    if (marker === undefined) return null;
    if (marker === 0x00) return null; // 채워진 바이트가 아닌 0xFF00은 마커가 아니다
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      segments.push({ marker, start: i, dataStart: p + 2, dataEnd: p + 2 });
      i = p + 2;
      continue;
    }
    if (marker === 0xd9) {
      segments.push({ marker, start: i, dataStart: p + 2, dataEnd: p + 2 });
      return segments;
    }
    if (p + 4 > bytes.length) return null;
    const length = (bytes[p + 2] << 8) | bytes[p + 3];
    if (length < 2) return null;
    const dataStart = p + 4;
    const dataEnd = p + 2 + length;
    if (dataEnd > bytes.length) return null;
    if (marker === 0xda) {
      let eoi = -1;
      for (let k = bytes.length - 2; k >= dataEnd; k -= 1) {
        if (bytes[k] === 0xff && bytes[k + 1] === 0xd9) {
          eoi = k;
          break;
        }
      }
      if (eoi < 0) return null;
      segments.push({ marker, start: i, dataStart, dataEnd, scanEnd: eoi });
      segments.push({ marker: 0xd9, start: eoi, dataStart: eoi + 2, dataEnd: eoi + 2 });
      return segments;
    }
    segments.push({ marker, start: i, dataStart, dataEnd });
    i = dataEnd;
  }
  return null;
}

function keepSegment(bytes, segment) {
  if (segment.marker === 0xe1) return false; // EXIF · XMP
  if (segment.marker === 0xed) return false; // IPTC · Photoshop
  if (segment.marker === 0xfe) return false; // 주석
  if (segment.marker === 0xe0 && matches(bytes, segment.dataStart, 'JFXX')) return false; // JFIF 썸네일 확장
  return true;
}

// 화질 손실 없이 메타데이터 세그먼트만 잘라낸 JPEG를 돌려준다.
// 구조를 해석할 수 없으면 null(호출한 쪽이 캔버스 재인코딩으로 넘어간다).
export function stripJpeg(bytes) {
  const segments = jpegSegments(bytes);
  if (!segments) return null;
  const parts = [bytes.subarray(0, 2)];
  for (const segment of segments) {
    if (segment.marker === 0xd8) continue;
    if (segment.marker === 0xd9) {
      parts.push(bytes.subarray(segment.start, segment.start + 2));
      break;
    }
    if (segment.marker === 0xda) {
      parts.push(bytes.subarray(segment.start, segment.dataEnd));
      parts.push(bytes.subarray(segment.dataEnd, segment.scanEnd));
      continue;
    }
    if (!keepSegment(bytes, segment)) continue;
    parts.push(bytes.subarray(segment.start, segment.dataEnd));
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// ── EXIF(TIFF) 읽기 ─────────────────────────────────────────────────────────

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

function readIfd(context, offset) {
  const { bytes, end } = context;
  if (!(offset > 0) || offset + 2 > end) return null;
  const count = context.r16(offset);
  if (!Number.isFinite(count) || count > 512) return null;
  const tags = new Map();
  for (let i = 0; i < count; i += 1) {
    const entry = offset + 2 + i * 12;
    if (entry + 12 > end) break;
    const tag = context.r16(entry);
    tags.set(tag, { tag, type: context.r16(entry + 2), count: context.r32(entry + 4), entry, valueOffset: context.r32(entry + 8) });
  }
  const nextAt = offset + 2 + count * 12;
  const next = nextAt + 4 <= end ? context.r32(nextAt) : 0;
  return { tags, next };
}

function rawValue(context, tag) {
  const size = (TYPE_SIZE[tag.type] || 1) * tag.count;
  const at = size <= 4 ? tag.entry + 8 : context.tiffStart + tag.valueOffset;
  if (at < 0 || at + size > context.end) return null;
  return { at, size };
}

function asciiValue(context, tag) {
  if (!tag) return null;
  const value = rawValue(context, tag);
  if (!value) return null;
  const text = latin1(context.bytes, value.at, value.at + value.size).trim();
  return text || null;
}

function numbers(context, tag) {
  if (!tag) return [];
  const value = rawValue(context, tag);
  if (!value) return [];
  const out = [];
  for (let i = 0; i < tag.count; i += 1) {
    if (tag.type === 3) out.push(context.r16(value.at + i * 2));
    else if (tag.type === 4 || tag.type === 9) out.push(context.r32(value.at + i * 4));
    else if (tag.type === 5) {
      const numerator = context.r32(value.at + i * 8);
      const denominator = context.r32(value.at + i * 8 + 4);
      out.push(denominator ? numerator / denominator : 0);
    } else if (tag.type === 10) {
      const numerator = context.r32(value.at + i * 8);
      const denominator = context.r32(value.at + i * 8 + 4);
      out.push(denominator ? numerator / denominator : 0);
    }
  }
  return out;
}

function dmsToDecimal(parts, ref) {
  if (!parts || parts.length < 3 || !parts.every((value) => Number.isFinite(value))) return null;
  const decimal = parts[0] + parts[1] / 60 + parts[2] / 3600;
  const sign = ref && /^[SW]/i.test(ref) ? -1 : 1;
  return Math.round(decimal * sign * 1e6) / 1e6;
}

function formatExifDate(text) {
  if (!text) return null;
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text.trim());
  if (!match) return text.trim();
  const [, y, mo, d, h, mi, s] = match;
  return `${y}-${mo}-${d} ${h}:${mi}${s ? `:${s}` : ''}`;
}

// exif 블록(TIFF 헤더부터)을 읽어 사실과 항목 목록을 돌려준다.
export function exifFromTiff(bytes, tiffStart, end) {
  const facts = { gps: null, orientation: null, make: null, model: null, lens: null, datetime: null, software: null, thumbnail: false, tagCount: 0 };
  if (tiffStart + 8 > end || tiffStart + 8 > bytes.length) return facts;
  const order = bytes[tiffStart] === 0x49 ? 'II' : bytes[tiffStart] === 0x4d ? 'MM' : null;
  if (!order) return facts;
  const little = order === 'II';
  const r16 = little
    ? (at) => bytes[at] | (bytes[at + 1] << 8)
    : (at) => (bytes[at] << 8) | bytes[at + 1];
  const r32 = little
    ? (at) => ((bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0)
    : (at) => (((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0);
  if (r16(tiffStart + 2) !== 42) return facts;
  const context = { bytes, tiffStart, end: Math.min(end, bytes.length), r16, r32 };
  const ifd0Offset = r32(tiffStart + 4);
  const ifd0 = readIfd(context, tiffStart + ifd0Offset);
  if (!ifd0) return facts;
  facts.tagCount = ifd0.tags.size;

  facts.make = asciiValue(context, ifd0.tags.get(0x010f));
  facts.model = asciiValue(context, ifd0.tags.get(0x0110));
  facts.software = asciiValue(context, ifd0.tags.get(0x0131));
  facts.datetime = formatExifDate(asciiValue(context, ifd0.tags.get(0x0132)));
  const orientation = numbers(context, ifd0.tags.get(0x0112))[0];
  facts.orientation = Number.isFinite(orientation) ? orientation : null;

  const exifPointer = numbers(context, ifd0.tags.get(0x8769))[0];
  if (Number.isFinite(exifPointer) && exifPointer > 0) {
    const exifIfd = readIfd(context, tiffStart + exifPointer);
    if (exifIfd) {
      facts.tagCount += exifIfd.tags.size;
      facts.datetime = formatExifDate(asciiValue(context, exifIfd.tags.get(0x9003))) || facts.datetime;
      facts.lens = asciiValue(context, exifIfd.tags.get(0xa434));
    }
  }

  const gpsPointer = numbers(context, ifd0.tags.get(0x8825))[0];
  if (Number.isFinite(gpsPointer) && gpsPointer > 0) {
    const gpsIfd = readIfd(context, tiffStart + gpsPointer);
    if (gpsIfd) {
      facts.tagCount += gpsIfd.tags.size;
      const latRef = asciiValue(context, gpsIfd.tags.get(0x0001));
      const lonRef = asciiValue(context, gpsIfd.tags.get(0x0003));
      const lat = dmsToDecimal(numbers(context, gpsIfd.tags.get(0x0002)), latRef);
      const lon = dmsToDecimal(numbers(context, gpsIfd.tags.get(0x0004)), lonRef);
      const altitude = numbers(context, gpsIfd.tags.get(0x0006))[0];
      if (lat !== null && lon !== null) {
        facts.gps = { lat, lon, altitude: Number.isFinite(altitude) ? Math.round(altitude * 10) / 10 : null, latRef: latRef || '', lonRef: lonRef || '' };
      } else if (gpsIfd.tags.size > 0) {
        // 좌표를 해석하지 못해도 GPS 블록이 있다는 사실은 알린다.
        facts.gps = { lat: null, lon: null, altitude: null, latRef: '', lonRef: '' };
      }
    }
  }

  // IFD1은 EXIF 썸네일을 담는다.
  if (ifd0.next && tiffStart + ifd0.next + 2 <= context.end) facts.thumbnail = readIfd(context, tiffStart + ifd0.next) !== null;
  return facts;
}

function exifFindings(facts) {
  const findings = [];
  if (facts.gps) {
    const value = facts.gps.lat !== null && facts.gps.lon !== null ? `${facts.gps.lat.toFixed(5)}, ${facts.gps.lon.toFixed(5)}` : '';
    findings.push({ kind: 'gps', value, altitude: facts.gps.altitude });
  }
  const device = [facts.make, facts.model].filter(Boolean).join(' ');
  if (device) findings.push({ kind: 'device', value: device });
  if (facts.lens) findings.push({ kind: 'lens', value: facts.lens });
  if (facts.datetime) findings.push({ kind: 'datetime', value: facts.datetime });
  if (facts.software) findings.push({ kind: 'software', value: facts.software });
  if (facts.orientation && facts.orientation !== 1) findings.push({ kind: 'orientation', value: String(facts.orientation) });
  if (facts.thumbnail) findings.push({ kind: 'thumbnail', value: '' });
  return findings;
}

// ── PNG · WebP ──────────────────────────────────────────────────────────────

const PNG_TEXT = new Set(['tEXt', 'iTXt', 'zTXt']);

export function pngChunks(bytes) {
  if (detectFormat(bytes) !== 'png') return null;
  const chunks = [];
  let i = 8;
  while (i + 8 <= bytes.length) {
    const length = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const type = latin1(bytes, i + 4, i + 8);
    const dataStart = i + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;
    chunks.push({ type, dataStart, dataEnd });
    if (type === 'IEND') break;
    i = dataEnd + 4;
  }
  return chunks;
}

function pngKeyword(bytes, chunk) {
  let at = chunk.dataStart;
  const limit = Math.min(chunk.dataEnd, chunk.dataStart + 79);
  let keyword = '';
  while (at < limit && bytes[at] !== 0) {
    keyword += String.fromCharCode(bytes[at]);
    at += 1;
  }
  if (keyword === 'XML:com.adobe.xmp') return 'xmp';
  if (chunk.type === 'iTXt') {
    // keyword \0 flag \0 method \0 language \0 translated \0 text
    at += 3;
    while (at < chunk.dataEnd && bytes[at] !== 0) at += 1;
    at += 1;
    while (at < chunk.dataEnd && bytes[at] !== 0) at += 1;
    at += 1;
    return utf8(bytes, at, Math.min(chunk.dataEnd, at + 80)).trim();
  }
  return utf8(bytes, at + 1, Math.min(chunk.dataEnd, at + 120)).trim() || keyword;
}

function inspectPng(bytes) {
  const out = { findings: [], gps: null, orientation: null, width: null, height: null, tagCount: 0 };
  const chunks = pngChunks(bytes);
  if (!chunks) return out;
  const texts = [];
  for (const chunk of chunks) {
    if (chunk.type === 'IHDR' && chunk.dataStart + 8 <= chunk.dataEnd) {
      out.width = ((bytes[chunk.dataStart] << 24) | (bytes[chunk.dataStart + 1] << 16) | (bytes[chunk.dataStart + 2] << 8) | bytes[chunk.dataStart + 3]) >>> 0;
      out.height = ((bytes[chunk.dataStart + 4] << 24) | (bytes[chunk.dataStart + 5] << 16) | (bytes[chunk.dataStart + 6] << 8) | bytes[chunk.dataStart + 7]) >>> 0;
    } else if (chunk.type === 'eXIf') {
      const facts = exifFromTiff(bytes, chunk.dataStart, chunk.dataEnd);
      const found = exifFindings(facts);
      out.gps = facts.gps;
      out.orientation = facts.orientation;
      if (found.length) out.findings.push(...found);
      else out.findings.push({ kind: 'exif', value: '' });
    } else if (PNG_TEXT.has(chunk.type)) {
      const text = pngKeyword(bytes, chunk);
      if (text === 'xmp') out.findings.push({ kind: 'xmp', value: '' });
      else if (text) texts.push(text);
    } else if (chunk.type === 'tIME') {
      out.findings.push({ kind: 'time', value: '' });
    }
  }
  if (texts.length) out.findings.push({ kind: 'text', value: texts.slice(0, 3).join(' · ') });
  return out;
}

function inspectWebp(bytes) {
  const out = { findings: [], gps: null, orientation: null, width: null, height: null, tagCount: 0 };
  let i = 12;
  while (i + 8 <= bytes.length) {
    const type = latin1(bytes, i, i + 4);
    const length = (bytes[i + 4] | (bytes[i + 5] << 8) | (bytes[i + 6] << 16) | (bytes[i + 7] << 24)) >>> 0;
    const dataStart = i + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;
    if (type === 'EXIF') {
      // 일부 인코더는 EXIF 청크 안에 'Exif\0\0'을 붙인다.
      const start = matches(bytes, dataStart, 'Exif\0\0') ? dataStart + 6 : dataStart;
      const facts = exifFromTiff(bytes, start, dataEnd);
      const found = exifFindings(facts);
      out.gps = facts.gps;
      out.orientation = facts.orientation;
      if (found.length) out.findings.push(...found);
      else out.findings.push({ kind: 'exif', value: '' });
    } else if (type === 'XMP ') {
      out.findings.push({ kind: 'xmp', value: '' });
    } else if (type === 'VP8X' && dataStart + 10 <= dataEnd) {
      out.width = 1 + (bytes[dataStart + 4] | (bytes[dataStart + 5] << 8) | (bytes[dataStart + 6] << 16));
      out.height = 1 + (bytes[dataStart + 7] | (bytes[dataStart + 8] << 8) | (bytes[dataStart + 9] << 16));
    }
    i = dataEnd + (length % 2);
  }
  return out;
}

function inspectJpeg(bytes) {
  const out = { findings: [], gps: null, orientation: null, width: null, height: null, tagCount: 0 };
  const segments = jpegSegments(bytes);
  if (!segments) return out;
  let exifFacts = null;
  for (const segment of segments) {
    if (segment.marker === 0xe1) {
      if (matches(bytes, segment.dataStart, 'Exif\0\0')) {
        const facts = exifFromTiff(bytes, segment.dataStart + 6, segment.dataEnd);
        out.gps = facts.gps;
        out.orientation = facts.orientation;
        out.tagCount += facts.tagCount;
        exifFacts = facts;
      } else if (matches(bytes, segment.dataStart, 'http://ns.adobe.com/xap/1.0/')) {
        out.findings.push({ kind: 'xmp', value: '' });
      }
    } else if (segment.marker === 0xed) {
      out.findings.push({ kind: 'iptc', value: '' });
    } else if (segment.marker === 0xfe) {
      const text = latin1(bytes, segment.dataStart, Math.min(segment.dataEnd, segment.dataStart + 120)).trim();
      if (text) out.findings.push({ kind: 'comment', value: text });
    } else if (segment.marker === 0xe0 && matches(bytes, segment.dataStart, 'JFXX')) {
      out.findings.push({ kind: 'thumbnail', value: '' });
    } else if (JPEG_SOF.has(segment.marker) && out.width === null && segment.dataStart + 5 <= segment.dataEnd) {
      out.height = (bytes[segment.dataStart + 1] << 8) | bytes[segment.dataStart + 2];
      out.width = (bytes[segment.dataStart + 3] << 8) | bytes[segment.dataStart + 4];
    }
  }
  if (exifFacts) out.findings.unshift(...exifFindings(exifFacts));
  return out;
}

// ── 공개 API ────────────────────────────────────────────────────────────────

export const FINDING_ORDER = ['gps', 'device', 'lens', 'datetime', 'software', 'orientation', 'thumbnail', 'xmp', 'iptc', 'comment', 'text', 'time', 'exif'];

function sortFindings(findings) {
  const rank = (kind) => {
    const index = FINDING_ORDER.indexOf(kind);
    return index < 0 ? FINDING_ORDER.length : index;
  };
  return findings.map((finding, index) => ({ finding, index })).sort((a, b) => rank(a.finding.kind) - rank(b.finding.kind) || a.index - b.index).map((item) => item.finding);
}

export function inspect(bytes) {
  const format = detectFormat(bytes);
  const base = { format, findings: [], gps: null, orientation: null, width: null, height: null, tagCount: 0 };
  let report = base;
  if (format === 'jpeg') report = { ...base, ...inspectJpeg(bytes) };
  else if (format === 'png') report = { ...base, ...inspectPng(bytes) };
  else if (format === 'webp') report = { ...base, ...inspectWebp(bytes) };
  return { ...report, findings: sortFindings(report.findings) };
}

export function findingCount(report) {
  return report && Array.isArray(report.findings) ? report.findings.length : 0;
}

// 회전 값이 1이 아니면 픽셀이 실제로 돌아가 있어야 하므로 캔버스로 다시 그려야 한다.
export function needsReencode(format, report) {
  if (format !== 'jpeg') return true;
  return !!(report.orientation && report.orientation !== 1);
}

// 회전 값 5~8이면 화면에 보이는 가로·세로가 파일에 저장된 값과 뒤바뀐다.
// 비트맵 크기가 저장 크기 그대로라면 브라우저가 회전을 적용하지 않은 것이다.
export function orientationIgnored(bitmapWidth, bitmapHeight, report) {
  const orientation = report && report.orientation;
  const width = report && report.width;
  const height = report && report.height;
  if (!orientation || orientation < 5 || orientation > 8) return false;
  if (!width || !height || width === height) return false;
  return bitmapWidth === width && bitmapHeight === height;
}

export function extensionFor(format) {
  if (format === 'png') return 'png';
  if (format === 'webp') return 'webp';
  return 'jpg';
}

// 저장 이름: 원래 이름 뒤에 -clean을 붙이고 확장자는 실제 저장 형식으로 맞춘다.
export function cleanName(name, format = 'jpeg') {
  const base = String(name || 'photo').replace(/\.[^.\\/]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'photo';
  return `${base}-clean.${extensionFor(format)}`;
}

export function formatBytes(size) {
  if (!Number.isFinite(size) || size < 0) return '—';
  if (size < 1000) return `${size} B`;
  if (size < 1000 * 1000) return `${(size / 1000).toFixed(1)} KB`;
  return `${(size / (1000 * 1000)).toFixed(1)} MB`;
}
