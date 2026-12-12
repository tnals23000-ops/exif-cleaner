# 패치노트 · cleanshot (S004)

## 0.4.0 — 2026-12-12

영문 SEO·공유 미리보기: 영문 제목·설명, JSON-LD, hreflang, og:image, `?lang=en`.

- 운영 `HUB-08`(저관여웹 SEO 보강) 중 S004 몫. 그동안 `/exif-cleaner/`는 한국어 제목·설명만 있어 영어권 검색 결과·공유 카드에 한국어 한 줄이 그대로 나왔다.
- **정적 메타**: `<title>` = `cleanshot — remove GPS and EXIF data from a photo`, `<meta name="description">` = 영어 한 문장. 한국어 값은 `src/app.js`의 `seoTitle`/`seoDescription`으로 옮겨 언어 전환 때 그대로 돌아온다.
- **공유 미리보기**: `og:type`/`site_name`/`title`/`description`/`url`/`image`(+width·height·alt)/`locale`, `twitter:card=summary_large_image`. 이미지는 허브 `https://handyfultools.com/assets/og-exif-cleaner.jpg`(1200×630).
- **구조화 데이터**: `SoftwareApplication` JSON-LD(`applicationCategory: MultimediaApplication`, `offers` 0 USD, `inLanguage: [en, ko]`).
- **hreflang**: `en` → `?lang=en`, `ko`/`x-default` → 기본 URL. 첫 언어를 주소의 `lang`에서 읽고, 언어를 바꾸면 `history.replaceState`로 주소의 `lang`도 맞춘다(다른 파라미터는 보존).
- **테스트**: `tests/browser/flow.spec.js`에 `?lang=en` 진입·토글·제목/설명/hreflang·주소 파라미터 케이스 추가. 이 환경에는 node가 없어 `npm test`, `npm run test:browser`를 돌리지 못했고 구문 검사만 통과했다. 라이브 확인은 배포 뒤 채운다.
- 동작 변경 없음: EXIF 삭제·경고 배지·지역명 계산·저장 코드는 손대지 않았다.

## 0.3.1 — 2026-12-11

애드센스 준비: CSP에 광고 호스트를 허용하고, CSP를 넓히면 사실이 아니게 되는 문구를 바로잡았다.

- 이슈 [#12](https://github.com/tnals23000-ops/exif-cleaner/issues/12) / 운영 `HUB-04`. 허브 사본(`https://handyfultools.com/exif-cleaner/`)에 광고를 붙일 때 막히지 않게 한다.
- **CSP**: `script-src`·`img-src`·`connect-src`에 애드센스·더블클릭·광고 품질(`ep1/ep2.adtrafficquality.google`) 호스트를 덧붙이고, 없던 **`frame-src`**를 `object-src` 앞에 신설했다. `'unsafe-inline'`은 넣지 않았고 `object-src`·`base-uri`·`form-action 'none'`은 그대로다. 애드센스 코드(`pub-...`)는 아직 없어 광고는 실제로 붙지 않으며, 도구가 스스로 외부로 요청하지 않는 성질(오프라인 역지오코딩)도 그대로다.
- **문구**: FAQ "사진이 서버로 올라가나요?"의 `외부 전송 경로를 막아 두었습니다`가 CSP 완화 뒤에는 사실이 아니므로, `사진 파일은 어디로도 전송되지 않습니다 · 페이지 방문 수만 GA4로 집계 · 무료 운영을 위한 Google 광고를 게재할 수 있음 · 광고가 사진을 읽지 않음`으로 바꿨다(한국어 원문 + `src/i18n.js` 영어 사전). 푸터의 `No ads / 광고 없음` 표기도 `Preview · 기능 검증용 미리보기`로 줄였다.
- 동작 변경 없음: EXIF 삭제·경고 배지·지역명 계산 코드는 손대지 않았다.


## 0.3.0 — 2026-12-01

상단 배지를 사진 상태에 반응하는 위험 경고 박스로 바꾸고, GPS 좌표를 오프라인으로 지역명으로 바꿔 보여 준다.

- **동적 경고 배지**: `index.html`의 도장 박스가 사진을 고르기 전에는 중립(`브라우저 안에서만` / `올리면 바로 확인` / `사진은 서버로 가지 않아요`), GPS가 있으면 빨간 경고(`지금 올리면 찍은 곳이 그대로 드러나요` / **`위치 노출`** / `서울 강남구 청담동 부근 · 37.5232, 127.0421`), GPS는 없고 기기·시각 등이 남아 있으면 호박색 주의(`위치는 없지만 기기·시각이 남아 있어요` / **`정보 노출`** / `정리된 버튼으로 한 번에 지울 수 있어요`), 남은 정보가 0건이거나 저장을 마치면 초록 안전(`브라우저 안에서만` / **`숨은 정보 없음!`** / `안심하고 올려도 돼요 · 서버 전송 0`)으로 바뀐다. 영어는 `Drop to Check` · `GPS EXPOSED` · `DATA EXPOSED` · `No Hidden Data!`.
- **오프라인 역지오코딩**: `src/geo.js` + `src/geo-data.js`. 외부 지오코딩 API 대신 브라우저에 내장한 표에서 가장 가까운 지역을 고른다(CSP `connect-src 'none'` 유지, 네트워크 요청 0). 표는 통계청 2013 시·군·구 경계의 면적 중심 251개 + 서울·경기 주요 동·랜드마크 39개 + 광역시 중심 7개 + 해외 도시 88개다. 동·랜드마크 → 시·군·구 → 광역시 → 해외 도시 순으로 맞춰 보고, 반경 밖이면 위도·경도만 보여 준다.
- 좌표 표기는 소수 넷째 자리(`37.5232, 127.0421`)로 줄여 배지 아래 줄에 맞췄다. 상세 표의 GPS 값(다섯째 자리)은 그대로다.
- 문구는 동적 값이라 `messages.ko`·`messages.en`에만 두고 `data-i18n`을 걷었다(언어를 바꿔도 계산된 지역명이 덮어쓰이지 않게). `index.html`에는 한국어 중립 상태를 그대로 남겨 자바스크립트가 없을 때도 읽힌다.
- 배지 폭 206 → 236px, 상태별 색(빨강 `#b3261e`·호박 `#b26a00`·초록 `--accent`)과 그림자, 390px에서는 26px 큰 글씨.
- 검증: 단위 36/36(지역명 11건 추가), Chromium 1440×900·390×844 터치 30 통과(프로젝트 전용 2건 skip), pageerror 0건.

## 0.2.1 — 2026-12-01

첫 화면 배지 문구를 도구의 결론으로 바꿨다.

- 상단 배지 가운데 큰 글씨를 `GPS 0`에서 **`숨은 정보 없음!`**로 바꿨다(영어 `No Hidden Data!`). 무엇을 해 주는 도구인지가 첫 화면에서 바로 읽히게 하려는 요청("숨은 정보 없음! 이렇게 직관")에 따른 것이다.
- `GPS 0`은 `index.html`에 하드코딩돼 있어 영어 토글에서도 한국어로 남았다. 문구를 `data-i18n="stampBig"`으로 옮겨 한국어(`index.html`)·영어(`src/i18n.js`)를 함께 관리한다.
- `aria-hidden="true"`를 걷어 화면 낭독기가 `브라우저 안에서만 → 숨은 정보 없음! → 사진은 서버로 가지 않아요` 순으로 읽게 했다(배지의 핵심 주장이라 숨길 이유가 없다). (0.3.0에서 배지는 상태에 따라 문구가 바뀌고, 세 줄 전체가 `role="status" aria-live="polite"`로 낭독된다.)
- 레이아웃: 배지 폭 168 → 206px, 큰 글씨 26 → 22px(데스크톱 한 줄 유지, `line-height` 1.15). 860px 이하에서는 한 줄 flex를 세 줄 grid로 바꿔 390px에서도 `브라우저 안에서만 숨은 정보 없음!`이 한 문장처럼 붙어 읽히지 않게 했다.
- 테스트로 문구를 고정했다: 첫 화면 한국어 `숨은 정보 없음!`, 영어 토글 `No Hidden Data!`와 돌아왔을 때의 한국어.
- 검증: 단위 25/25, Chromium 1440×900·390×844 터치 28 통과(프로젝트 전용 2건 skip), pageerror 0건.

## 0.2.0 — 2026-12-01

회전된 사진의 저장 안전성 보강.

- 브라우저가 `createImageBitmap(file, {imageOrientation:'from-image'})`의 회전 옵션을 받아들이고도 무시하는 경우(디코딩 결과의 가로·세로가 파일에 저장된 크기 그대로인 경우)를 판별해, `<img>`로 다시 읽어 회전을 적용한 뒤 저장한다. 회전 값이 5~8인 사진이 눕거나 뒤집혀 저장될 위험을 줄인다.
- 판별식은 `src/core.js`의 `orientationIgnored()`로 분리해 단위 테스트로 고정했다. 정사각형 사진은 크기로 판별할 수 없어 이 경로를 쓰지 않는다.
- `<img>` 경로가 EXIF 회전을 적용한다는 것을 브라우저 테스트로 확인했다.
- 검증: 단위 25/25, Chromium 1440×900·390×844 터치 28 통과(프로젝트 전용 2건 skip), pageerror 0건.

## 0.1.0 — 2026-12-01

첫 구현·검증·프리뷰 배포.

### 기능

- **01 사진 선택**: 파일 선택·끌어다 놓기, 한 장씩, 최대 40MB/60MP. JPEG·PNG·WebP, HEIC는 브라우저가 디코딩할 때만.
- **02 숨은 정보 확인**: EXIF IFD0/ExifIFD/GPS, XMP, IPTC, JPEG 주석, JFXX·EXIF 썸네일, PNG tEXt/iTXt/zTXt/eXIf/tIME, WebP EXIF/XMP를 읽어 항목·값으로 표시. 위치가 있으면 `위치 정보 포함됨` 경고 배지, 없으면 `메타데이터 없음` 배지.
- **03 깨끗한 사진 저장**: 메타데이터를 지운 파일을 만들고 **다시 파싱해 0건임을 확인**한 뒤 저장. 지운 항목은 표에서 취소선 + `지움` 표시.
- **저장 경로**: 휴대폰은 공유 시트 → 미지원·실패 시 길게 눌러 사진첩 저장 모달, 데스크톱은 내려받기. 파일명 `원본-clean.확장자`.
- **언어**: 기본 한국어, 우상단 English 토글(정적·동적 문구 모두 전환).

### 화질·정확성

- 회전 값이 1이거나 없는 JPEG는 APP1·APP13·COM·JFXX 세그먼트만 제거해 **원본 화소 바이트를 유지**한다.
- 회전 값이 2~8인 JPEG는 EXIF 회전을 적용해 다시 그려 눕거나 뒤집히지 않게 한다(가로·세로가 뒤바뀌는 것을 테스트로 고정).
- PNG는 화소를 유지한 채 다시 저장한다.
- 결과 파일을 만들 때마다 같은 파서로 재검사하고, 남은 항목이 있으면 0건으로 표시하지 않는다.

### 개인정보

- 서버 전송·계정·저장·분석·외부 폰트 없음. CSP `default-src 'self'; connect-src 'none'`.
- 사진·좌표·파일 이름을 기록하지 않는다.

### 검증

- 단위 24/24, Chromium 1440×900·390×844 터치 26 통과(프로젝트 전용 2건 skip), pageerror 0건. 자세한 결과는 [docs/verification.md](docs/verification.md).

### 알려진 한계

- 실기기 iPhone Safari·Android Chrome의 사진첩 저장·회전 표시는 미확인(Chromium 에뮬레이션만).
- HEIC는 브라우저가 열 때만 처리하며 JPEG로 저장된다.
- 영상 파일은 다루지 않는다.
