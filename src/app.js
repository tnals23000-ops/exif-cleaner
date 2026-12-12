import { MAX_BYTES, MAX_PIXELS, REENCODE_QUALITY, inspect, needsReencode, orientationIgnored, cleanName, formatBytes, detectFormat, stripJpeg } from './core.js';
import { locationText } from './geo.js';
import { en, messages } from './i18n.js';

const $ = (id) => document.getElementById(id);
const translatable = [...document.querySelectorAll('[data-i18n]')];
// index.html ships Korean text; keep it as the Korean source so copy cannot drift.
const korean = Object.fromEntries(translatable.map((el) => [el.dataset.i18n, el.innerHTML]));
// Search embed copy: index.html carries the English title/description for crawlers and link
// previews; Korean comes back as soon as the page picks a language.
const seoTitle = { ko: 'cleanshot — 사진 위치·기기정보 지우고 저장', en: 'cleanshot — remove GPS and EXIF data from a photo' };
const seoDescription = {
  ko: '사진 파일에 남은 위치(GPS)·촬영 기기·촬영 시각을 브라우저에서 지우고 저장합니다. 사진은 서버로 전송되지 않습니다.',
  en: 'Strip location, device, lens and time data from a photo and save a clean copy. Shows what was found before removing it, and the photo is never uploaded.',
};
const initialLanguage = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ko';

let language = 'ko';
let busy = false;
let photo = null;
let result = null;
let saved = false;
let statusKey = 'statusEmpty';
let errorKey = null;
let noteKey = null;

const urls = new Set();
function objectUrl(blob) {
  const value = URL.createObjectURL(blob);
  urls.add(value);
  return value;
}
function revoke(value) {
  if (value) {
    URL.revokeObjectURL(value);
    urls.delete(value);
  }
}
function message(key, vars) {
  let text = (messages[language] && messages[language][key]) || messages.ko[key] || key;
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

// ── 화면 ────────────────────────────────────────────────────────────────────

function findingText(finding) {
  if (finding.kind === 'orientation') return `${finding.value} · ${message(`orient_${finding.value}`)}`;
  if (finding.kind === 'gps') {
    const altitude = finding.altitude === null || finding.altitude === undefined ? '' : ` · ${finding.altitude} m`;
    return (finding.value || message('present')) + altitude;
  }
  return finding.value || message('present');
}

// 상단 도장 박스는 사진 상태를 그대로 말한다: 고르기 전(중립) → 위치 노출(빨강)
// → 정보 노출(호박) → 숨은 정보 없음(초록). GPS 좌표는 외부 요청 없이 브라우저 안
// 좌표 표에서 지역명으로 바꿔 아래 줄에 붙인다.
const STAMP_KEYS = {
  idle: ['stampIdleLabel', 'stampIdleBig', 'stampIdleSub'],
  danger: ['stampDangerLabel', 'stampDangerBig', null],
  caution: ['stampCautionLabel', 'stampCautionBig', 'stampCautionSub'],
  safe: ['stampSafeLabel', 'stampSafeBig', 'stampSafeSub'],
};

function stampState() {
  if (!photo) return 'idle';
  if (saved) return 'safe';
  const findings = photo.report.findings;
  if (findings.some((finding) => finding.kind === 'gps')) return 'danger';
  return findings.length ? 'caution' : 'safe';
}

function renderStamp() {
  const stamp = $('stamp');
  const state = stampState();
  const keys = STAMP_KEYS[state];
  stamp.dataset.state = state;
  stamp.querySelector('.stamp-label').textContent = message(keys[0]);
  stamp.querySelector('.stamp-big').textContent = message(keys[1]);
  const sub = stamp.querySelector('.stamp-sub');
  if (state === 'danger') {
    const gps = photo.report.gps;
    sub.textContent = gps && gps.lat !== null && gps.lon !== null ? locationText(gps.lat, gps.lon, language) : message('stampDangerUnknown');
  } else {
    sub.textContent = message(keys[2]);
  }
}

function renderBadge() {
  const badge = $('badge');
  if (!photo) {
    badge.hidden = true;
    return;
  }
  const findings = photo.report.findings;
  const hasGps = findings.some((finding) => finding.kind === 'gps');
  badge.hidden = false;
  badge.className = `badge ${hasGps ? 'warn' : findings.length ? 'info' : 'ok'}`;
  $('badge-text').textContent = hasGps ? message('badgeGps') : findings.length ? message('badgeMeta') : message('badgeClean');
  $('badge-count').textContent = findings.length ? message('found', { n: findings.length }) : message('foundZero');
}

function renderFindings() {
  const body = $('findings-body');
  body.textContent = '';
  if (!photo) return;
  for (const finding of photo.report.findings) {
    const row = document.createElement('tr');
    if (result && result.clean) row.className = 'removed';
    const head = document.createElement('th');
    head.scope = 'row';
    head.textContent = message(`label_${finding.kind}`);
    const cell = document.createElement('td');
    const value = document.createElement('span');
    value.className = 'value';
    value.textContent = findingText(finding);
    cell.append(value);
    if (result && result.clean) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = message('removedChip');
      cell.append(chip);
    }
    row.append(head, cell);
    body.append(row);
  }
}

function renderResult() {
  const card = $('clean-card');
  $('save').disabled = busy || !result;
  if (!result) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  $('verify').className = `verify ${result.clean ? 'ok' : 'bad'}`;
  $('verify').textContent = result.clean ? message('verifyOk') : message('verify', { n: result.afterCount });
  $('method').textContent = message(result.method);
  const before = formatBytes(photo.file.size);
  const after = formatBytes(result.blob.size);
  $('clean-stats').textContent = `${before} → ${after} · ${result.width} × ${result.height} px`;
}

function render() {
  $('file').disabled = busy;
  $('reset').disabled = busy;
  $('photo-preview').hidden = !photo;
  $('reset').hidden = !photo;
  $('report-empty').hidden = !!photo;
  $('findings-wrap').hidden = !photo || photo.report.findings.length === 0;
  $('error').hidden = !errorKey;
  if (errorKey) $('error').textContent = message(errorKey);
  $('note').hidden = !noteKey;
  if (noteKey) $('note').textContent = message(noteKey);
  $('status').textContent = message(statusKey);
  document.querySelector('.workspace').setAttribute('aria-busy', String(busy));
  renderStamp();
  renderBadge();
  renderFindings();
  renderResult();
}

function setBusy(value) {
  busy = value;
  render();
}

function state(key) {
  statusKey = key;
  render();
}

function failure(code) {
  errorKey = /^err/.test(code) ? code : 'errCorrupt';
  statusKey = photo ? 'statusCleanFailed' : 'statusEmpty';
  render();
}

// ── 읽기 ────────────────────────────────────────────────────────────────────

// createImageBitmap covers JPEG/PNG/WebP and applies EXIF orientation when asked.
// Safari can decode HEIC in an <img> before createImageBitmap, so try that next.
// Some engines accept the option and ignore it; a rotated photo then keeps its stored
// width and height, so that case is detected and decoded again through <img>, where the
// browser applies the rotation while drawing.
async function decode(file, report) {
  let first = null;
  try {
    first = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (bitmapError) {
    return decodeThroughImage(file, bitmapError);
  }
  if (!orientationIgnored(first.width, first.height, report)) return first;
  first.close();
  return decodeThroughImage(file, new Error('orientation'));
}

// <img>에 적용된 회전을 그대로 캔버스에 옮긴다. 브라우저가 createImageBitmap의
// imageOrientation을 무시할 때의 두 번째 길이다(HEIC를 여는 길이기도 하다).
async function decodeThroughImage(file, bitmapError) {
  const src = URL.createObjectURL(file);
  const img = new Image();
  try {
    img.src = src;
    if (img.decode) await img.decode();
    else await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });
    if (!img.naturalWidth || !img.naturalHeight) throw bitmapError;
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw bitmapError;
    ctx.drawImage(img, 0, 0);
    const bitmap = await createImageBitmap(canvas);
    canvas.width = 1;
    canvas.height = 1;
    return bitmap;
  } catch {
    throw bitmapError;
  } finally {
    URL.revokeObjectURL(src);
  }
}

function methodFor(originalFormat, outputFormat) {
  if (originalFormat === 'heic') return 'methodHeicToJpeg';
  if (outputFormat === 'png') return 'methodReencodedPng';
  if (outputFormat === 'webp') return 'methodReencodedWebp';
  return 'methodReencodedJpeg';
}

// 사진을 보이는 그대로 다시 그려 메타데이터가 남을 자리를 없앤다.
async function drawClean(bitmap, format) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  let type = 'image/jpeg';
  if (format === 'png') type = 'image/png';
  else if (format === 'webp') type = 'image/webp';
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('errMemory');
  // JPEG·WebP에는 알파가 없어 투명 영역이 검게 나오지 않도록 흰색을 깐다.
  if (type !== 'image/png') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('errMemory'))), type, type === 'image/png' ? undefined : REENCODE_QUALITY);
  });
  canvas.width = 1;
  canvas.height = 1;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const outputFormat = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpeg';
  return { blob, bytes, width: bitmap.width, height: bitmap.height, format: outputFormat, method: methodFor(format, outputFormat) };
}

async function clean(bitmap) {
  const { bytes, format, report } = photo;
  let out = null;
  if (format === 'jpeg' && !needsReencode(format, report)) {
    const stripped = stripJpeg(bytes);
    if (stripped) out = { bytes: stripped, width: bitmap.width, height: bitmap.height, format: 'jpeg', method: 'methodLossless' };
  }
  if (!out) out = await drawClean(bitmap, format);
  const after = inspect(out.bytes);
  const afterCount = after.findings.length;
  const blob = out.blob || new Blob([out.bytes], { type: out.format === 'png' ? 'image/png' : out.format === 'webp' ? 'image/webp' : 'image/jpeg' });
  result = {
    blob,
    bytes: out.bytes,
    url: objectUrl(blob),
    width: out.width,
    height: out.height,
    format: out.format,
    method: out.method,
    afterCount,
    clean: afterCount === 0,
  };
  statusKey = result.clean ? 'statusReady' : 'statusCleanFailed';
}

async function load(files) {
  if (busy) return;
  resetPhoto();
  const list = [...files];
  if (!list.length) return;
  if (list.length > 1) noteKey = 'noteBatch';
  const file = list[0];
  let bitmap = null;
  setBusy(true);
  state('statusReading');
  try {
    if (file.size > MAX_BYTES) throw new Error('errSize');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const format = detectFormat(bytes);
    if (format === 'unknown') throw new Error('errUnsupported');
    const report = inspect(bytes);
    try {
      bitmap = await decode(file, report);
    } catch {
      throw new Error(format === 'heic' ? 'errHeic' : 'errCorrupt');
    }
    if (bitmap.width * bitmap.height > MAX_PIXELS) throw new Error('errPixels');
    photo = { file, bytes, format, report, width: bitmap.width, height: bitmap.height, url: objectUrl(file) };
    $('preview').src = photo.url;
    $('preview').alt = language === 'ko' ? '고른 사진 미리보기' : 'Selected photo preview';
    $('file-name').textContent = file.name;
    $('file-stats').textContent = `${formatBytes(file.size)} · ${bitmap.width} × ${bitmap.height} px`;
    state('statusCleaning');
    await clean(bitmap);
    if (!noteKey && photo.report.findings.length === 0) noteKey = 'noteSame';
  } catch (error) {
    // 사진은 읽혔지만 정리에 실패한 경우에도 미리보기는 남기고 오류만 알린다.
    failure(error.message);
  } finally {
    bitmap?.close?.();
    setBusy(false);
  }
}

function resetPhoto() {
  hideSaveModal();
  if (photo) revoke(photo.url);
  if (result) revoke(result.url);
  photo = null;
  result = null;
  saved = false;
  errorKey = null;
  noteKey = null;
  statusKey = 'statusEmpty';
  $('preview').removeAttribute('src');
  $('file').value = '';
  $('findings-body').textContent = '';
  render();
}

// ── 저장 ────────────────────────────────────────────────────────────────────
// 휴대폰에서 <a download>는 Files/Downloads로 가고 사진첩에 들어가지 않는다.
// 공유 시트 또는 길게 눌러 저장하는 미리보기만 사진첩에 닿으므로 휴대폰은 그 길을 먼저 쓴다.
function isMobileEnv() {
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const mobileUa = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  return coarse || mobileUa;
}

function canShareFile(file) {
  if (!file || !isMobileEnv()) return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    return !!navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function createFile(blob, name) {
  try {
    return new File([blob], name, { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

function downloadFile(name) {
  saved = true;
  const link = document.createElement('a');
  link.href = result.url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

let saveModalFocus = null;
function showSaveModal(file, name) {
  if (!result) return;
  saveModalFocus = document.activeElement;
  $('save-modal-img').src = result.url;
  $('save-modal-img').alt = name;
  $('save-modal-share').hidden = !canShareFile(file);
  $('save-modal').hidden = false;
  document.documentElement.classList.add('modal-open');
  try {
    $('save-modal-close').focus({ preventScroll: true });
  } catch {
    $('save-modal-close').focus();
  }
}

function hideSaveModal() {
  if ($('save-modal').hidden) return;
  $('save-modal').hidden = true;
  $('save-modal-img').removeAttribute('src');
  $('save-modal-img').alt = '';
  document.documentElement.classList.remove('modal-open');
  const focus = saveModalFocus;
  saveModalFocus = null;
  if (focus && document.contains(focus)) {
    try {
      focus.focus({ preventScroll: true });
    } catch {
      focus.focus();
    }
  }
}

function fallbackSave(file, name) {
  if (!result) return;
  downloadFile(name);
  showSaveModal(file, name);
  state('statusSaved');
}

function shareOrFallback(file, name) {
  const photoAtClick = photo;
  const current = () => photo === photoAtClick && !!result;
  let shared;
  try {
    shared = navigator.share({ files: [file], title: 'cleanshot' });
  } catch (error) {
    if (error && error.name === 'AbortError') return;
    if (current()) fallbackSave(file, name);
    return;
  }
  if (shared && typeof shared.then === 'function') {
    shared.then(
      () => {
        if (!current()) return;
        saved = true;
        state('statusShared');
      },
      (error) => {
        // 사용자가 공유 시트를 그냥 닫은 경우: 오류도, 대체 저장도 없다.
        if (error && error.name === 'AbortError') return;
        if (current()) fallbackSave(file, name);
      },
    );
  } else {
    state('statusShared');
  }
}

function savePhoto() {
  if (busy || !result) return;
  const name = cleanName(photo.file.name, result.format);
  const mobile = isMobileEnv();
  const file = createFile(result.blob, name);
  if (mobile && canShareFile(file)) {
    shareOrFallback(file, name);
    return;
  }
  downloadFile(name);
  if (mobile) showSaveModal(file, name);
  state('statusSaved');
}

// ── 연결 ────────────────────────────────────────────────────────────────────

$('file').addEventListener('change', (event) => load([...event.target.files]));
$('drop').addEventListener('dragover', (event) => {
  event.preventDefault();
  if (!busy) $('drop').classList.add('dragging');
});
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('dragging'));
$('drop').addEventListener('drop', (event) => {
  event.preventDefault();
  $('drop').classList.remove('dragging');
  load([...event.dataTransfer.files]);
});
$('save').addEventListener('click', savePhoto);
$('reset').addEventListener('click', () => {
  resetPhoto();
  $('file').focus();
});
$('save-modal-close').addEventListener('click', hideSaveModal);
$('save-modal').addEventListener('click', (event) => {
  if (event.target === $('save-modal')) hideSaveModal();
});
$('save-modal-download').addEventListener('click', () => {
  if (busy || !result) return;
  downloadFile(cleanName(photo.file.name, result.format));
});
$('save-modal-share').addEventListener('click', () => {
  if (!result) return;
  const name = cleanName(photo.file.name, result.format);
  const file = createFile(result.blob, name);
  if (!canShareFile(file)) return;
  // 모달 안의 탭은 새 사용자 제스처라 공유 시트를 다시 열 수 있다.
  try {
    const shared = navigator.share({ files: [file], title: 'cleanshot' });
    if (shared && typeof shared.then === 'function') shared.then(() => { saved = true; hideSaveModal(); state('statusShared'); }, () => {});
    else {
      saved = true;
      hideSaveModal();
      state('statusShared');
    }
  } catch {
    /* 미리보기를 남겨 길게 눌러 저장할 수 있게 둔다. */
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('save-modal').hidden) hideSaveModal();
});

function setLanguage(next) {
  language = next;
  document.documentElement.lang = next;
  for (const el of translatable) el.innerHTML = (next === 'ko' ? korean : en)[el.dataset.i18n] ?? korean[el.dataset.i18n];
  $('language').textContent = next === 'ko' ? 'English' : '한국어';
  $('language').lang = next === 'ko' ? 'en' : 'ko';
  $('preview').alt = next === 'ko' ? '고른 사진 미리보기' : 'Selected photo preview';
  document.title = seoTitle[next];
  document.querySelector('meta[name="description"]')?.setAttribute('content', seoDescription[next]);
  // Keep ?lang=en shareable: hreflang points at it, and a shared link opens the same language.
  try {
    const address = new URL(location.href);
    if (next === 'en') address.searchParams.set('lang', 'en');
    else address.searchParams.delete('lang');
    history.replaceState(null, '', address.pathname + (address.search || '') + address.hash);
  } catch { /* ignore */ }
  render();
}

$('language').addEventListener('click', () => setLanguage(language === 'ko' ? 'en' : 'ko'));

// bfcache로 되살아난 문서는 닫힌 비트맵과 폐기된 URL을 들고 있다. 새로 고쳐 새 작업으로 시작한다.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
window.addEventListener('pagehide', () => {
  for (const value of urls) URL.revokeObjectURL(value);
  urls.clear();
});

setLanguage(initialLanguage);
