// S004 cleanshot · 좌표를 지역명으로 바꾸는 오프라인 역지오코딩.
// 사진의 위치를 알려 주려면 지명이 필요하지만, 사진도 좌표도 서버로 보내지 않는 것이
// 이 도구의 조건이다(CSP connect-src 'none'). 그래서 외부 지오코딩 API 대신
// 브라우저에 내장한 좌표 표에서 가장 가까운 지역을 고른다.
//  - LOCAL(동·랜드마크) → KOREA(시·군·구) → CITY(광역시 중심) → WORLD(해외 도시)
//    순으로 먼저 맞는 층을 쓴다. 구 중심점이 실제 생활권과 떨어진 대전 둔산동 같은
//    곳도 '대전 부근'으로는 잡히게 하는 안전망이다.
//  - 반경 밖이면 null을 돌려주고, 화면은 위도·경도만 보여 준다.

import { KOREA, LOCAL, CITY, WORLD } from './geo-data.js';

const EARTH_KM = 6371;

export function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function validCoords(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

// 한 층 안에서 가장 가까운 항목. 반경 대비 거리가 작은 쪽을 고른다(넓은 지역일수록
// 중심에서 조금 멀어도 그 지역으로 본다).
function pick(lat, lon, rows) {
  let best = null;
  let bestScore = Infinity;
  for (const row of rows) {
    const [nameKo, nameEn, rowLat, rowLon, radius] = row;
    const d = distanceKm(lat, lon, rowLat, rowLon);
    if (d > radius) continue;
    const score = d / radius;
    if (score < bestScore) {
      bestScore = score;
      best = { ko: nameKo, en: nameEn, distance: d };
    }
  }
  return best;
}

// 좌표 → '서울 강남구 청담동 부근' / 'near Cheongdam-dong, Gangnam-gu, Seoul'
// 반경 안에 아는 지역이 없으면 null.
export function regionName(lat, lon, lang = 'ko') {
  if (!validCoords(lat, lon)) return null;
  const hit = pick(lat, lon, LOCAL) || pick(lat, lon, KOREA) || pick(lat, lon, CITY) || pick(lat, lon, WORLD);
  if (!hit) return null;
  return lang === 'en' ? `near ${hit.en}` : `${hit.ko} 부근`;
}

export function formatCoords(lat, lon) {
  if (!validCoords(lat, lon)) return '';
  return `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
}

// 배지 아래 줄: '서울 강남구 청담동 부근 · 37.5232, 127.0421'
export function locationText(lat, lon, lang = 'ko') {
  const coords = formatCoords(lat, lon);
  if (!coords) return '';
  const region = regionName(lat, lon, lang);
  return region ? `${region} · ${coords}` : coords;
}

export function placeCount() {
  return KOREA.length + LOCAL.length + CITY.length + WORLD.length;
}
