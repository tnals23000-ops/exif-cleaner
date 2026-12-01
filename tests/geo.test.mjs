import test from 'node:test';
import assert from 'node:assert/strict';
import { regionName, locationText, formatCoords, distanceKm, validCoords, placeCount } from '../src/geo.js';
import { KOREA, LOCAL, CITY, WORLD } from '../src/geo-data.js';

// 좌표 → 지역명은 사진을 서버로 보내지 않기 위한 오프라인 표다.
// 표의 정확도(반경·중심)와, 남·서 음수 좌표와 반경 밖 바다를 함께 고정한다.

test('청담동 좌표: 사진 예시 그대로 지역명이 붙는다', () => {
  assert.equal(regionName(37.5232, 127.0421), '서울 강남구 청담동 부근');
  assert.equal(locationText(37.5232, 127.0421), '서울 강남구 청담동 부근 · 37.5232, 127.0421');
  assert.equal(regionName(37.5232, 127.0421, 'en'), 'near Cheongdam-dong, Gangnam-gu, Seoul');
});

test('수원 팔달구(수민 님 집 근처)도 시·군·구 이름을 찾는다', () => {
  assert.match(regionName(37.2792, 127.0374), /^경기 수원시 팔달구( 인계동)? 부근$/);
  assert.match(locationText(37.2792, 127.0374), /^경기 수원시 팔달구( 인계동)? 부근 · 37\.2792, 127\.0374$/);
});

test('17개 시·도 대표 좌표가 모두 이름을 얻는다', () => {
  const points = {
    서울: [37.5665, 126.978],
    부산: [35.1796, 129.0756],
    대구: [35.8714, 128.6014],
    인천: [37.4563, 126.7052],
    광주: [35.1595, 126.8526],
    대전: [36.3504, 127.3845],
    울산: [35.5384, 129.3114],
    세종: [36.48, 127.289],
    경기: [37.2636, 127.0286],
    강원: [37.8813, 127.7298],
    충북: [36.6424, 127.489],
    충남: [36.6017, 126.6609],
    전북: [35.8242, 127.148],
    전남: [34.8118, 126.3922],
    경북: [36.5684, 128.7294],
    경남: [35.228, 128.6811],
    제주: [33.4996, 126.5312],
  };
  for (const [label, [lat, lon]] of Object.entries(points)) {
    const name = regionName(lat, lon);
    assert.ok(name, `${label} 좌표(${lat}, ${lon})가 이름을 얻지 못했다`);
    assert.ok(name.endsWith('부근'), `${label} → ${name}`);
  }
});

test('남·서 음수 좌표도 지역명과 좌표를 그대로 쓴다', () => {
  assert.equal(regionName(-33.8688, 151.2093), '시드니 부근');
  assert.equal(formatCoords(-33.8688, 151.2093), '-33.8688, 151.2093');
  assert.equal(locationText(-33.8688, 151.2093), '시드니 부근 · -33.8688, 151.2093');
  assert.equal(regionName(-23.5505, -46.6333, 'en'), 'near Sao Paulo');
  assert.equal(regionName(-33.9249, 18.4241), '케이프타운 부근');
  assert.equal(regionName(51.5074, -0.1278), '런던 부근');
  assert.equal(regionName(40.7128, -74.006), '뉴욕 부근');
});

test('아는 지역 반경 밖이면 이름 없이 좌표만 남긴다', () => {
  assert.equal(regionName(33.0, 122.0), null); // 동중국해
  assert.equal(regionName(0, 0), null); // 대서양
  assert.equal(regionName(35.0, -120.0), null); // 태평양
  assert.equal(locationText(33.0, 122.0), '33.0000, 122.0000');
  assert.equal(regionName(33.0, 122.0, 'en'), null);
});

test('좌표가 없거나 범위를 벗어나면 null·빈 문자열', () => {
  assert.equal(regionName(null, 127), null);
  assert.equal(regionName(NaN, 127), null);
  assert.equal(regionName(91, 127), null);
  assert.equal(regionName(37, 181), null);
  assert.equal(locationText(null, null), '');
  assert.equal(formatCoords(undefined, 127), '');
  assert.equal(validCoords(37.5, 127), true);
  assert.equal(validCoords(37.5, 200), false);
});

test('가까운 동·랜드마크가 시·군·구보다 먼저 잡힌다', () => {
  assert.equal(regionName(37.5445, 127.0557), '서울 성동구 성수동 부근');
  assert.equal(regionName(37.3948, 127.1112), '경기 성남시 분당구 판교동 부근');
  assert.equal(regionName(37.5657, 126.977), '서울 중구 시청 부근');
  assert.equal(regionName(35.1587, 129.1604), '부산 해운대구 해운대 부근');
});

test('거리 계산: 같은 점 0km, 서울-부산 약 325km', () => {
  assert.equal(distanceKm(37.5, 127, 37.5, 127), 0);
  const seoulBusan = distanceKm(37.5665, 126.978, 35.1796, 129.0756);
  assert.ok(seoulBusan > 320 && seoulBusan < 340, `서울-부산 ${seoulBusan}km`);
  // 위도 1도는 약 111km
  const oneDegree = distanceKm(37, 127, 38, 127);
  assert.ok(Math.abs(oneDegree - 111.19) < 0.5, `1도 ${oneDegree}km`);
});

test('표의 크기와 구성: 시·군·구 약 250개 + 동·랜드마크 + 도시', () => {
  assert.ok(KOREA.length >= 245 && KOREA.length <= 260, `KOREA ${KOREA.length}`);
  assert.ok(LOCAL.length >= 30, `LOCAL ${LOCAL.length}`);
  assert.ok(CITY.length >= 7, `CITY ${CITY.length}`); // 6개 광역시 + 서울(세종은 KOREA에 있다)
  assert.ok(WORLD.length >= 80, `WORLD ${WORLD.length}`);
  assert.ok(placeCount() >= 370, `전체 ${placeCount()}`);
});

test('표의 이름은 겹치지 않고 좌표·반경이 유효하다', () => {
  const ko = [...KOREA, ...LOCAL, ...CITY, ...WORLD].map((row) => row[0]);
  assert.equal(new Set(ko).size, ko.length, '한국어 이름이 겹친다');
  for (const [nameKo, nameEn, lat, lon, radius] of [...KOREA, ...LOCAL, ...CITY, ...WORLD]) {
    assert.ok(nameKo && typeof nameKo === 'string', `${nameKo} 이름`);
    assert.ok(nameEn && /^[A-Za-z]/.test(nameEn), `${nameKo} 영어 이름 ${nameEn}`);
    assert.ok(validCoords(lat, lon), `${nameKo} 좌표 ${lat}, ${lon}`);
    assert.ok(radius > 0 && radius <= 60, `${nameKo} 반경 ${radius}`);
  }
});

test('같은 이름의 시·군은 시·도로 구분된다', () => {
  const goseong = KOREA.filter((row) => row[0].endsWith('고성군')).map((row) => row[0]);
  assert.deepEqual(goseong.sort(), ['강원 고성군', '경남 고성군']);
  assert.ok(KOREA.some((row) => row[0] === '인천 미추홀구'));
  assert.ok(KOREA.some((row) => row[0] === '충북 청주시 청원구'));
});
