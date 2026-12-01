# cleanshot · S004 사진 EXIF(위치·기기정보) 삭제기

사진 파일에 남은 **위치(GPS)·촬영 기기·촬영 시각·소프트웨어·썸네일·XMP·IPTC·주석**을 브라우저 안에서 지우고, 남은 정보가 0건인지 다시 읽어 확인한 뒤 저장하는 정적 웹 도구입니다. 서버 전송·계정·분석 도구가 없습니다.

- 공개 프리뷰: https://tnals23000-ops.github.io/exif-cleaner/ (GitHub Pages `main / (root)`, `noindex,nofollow`, 광고 없음)
- 기획: [docs/기획.md](docs/기획.md) · 검증: [docs/verification.md](docs/verification.md) · 패치노트: [CHANGELOG.md](CHANGELOG.md)
- 공통 규칙: 운영 저장소 [AGENTS.md](https://github.com/tnals23000-ops/low-involvement-web-ops/blob/main/AGENTS.md), [피클 협업 규칙](https://github.com/tnals23000-ops/low-involvement-web-ops/blob/main/%ED%94%BC%ED%81%B4_%ED%98%91%EC%97%85%EA%B7%9C%EC%B9%99.md)

## 동작

1. **01 사진 선택** — 파일 선택 또는 끌어다 놓기. JPEG·PNG·WebP, HEIC는 브라우저가 디코딩할 때만.
2. **02 숨은 정보 확인** — EXIF/GPS/XMP/IPTC/PNG 텍스트 청크를 파싱해 항목·값으로 보여 주고, 위치가 있으면 `위치 정보 포함됨` 배지로 알립니다.
3. **03 깨끗한 사진 저장** — 메타데이터를 지운 파일을 만들고 **다시 파싱해 0건임을 확인**한 뒤 저장합니다. 휴대폰은 공유 시트 → 길게 눌러 사진첩 저장 모달, 데스크톱은 바로 내려받기.

사진을 고르면 화면 위 도장 박스가 상태를 말합니다. GPS가 있으면 빨간 **`위치 노출`**과 함께 `서울 강남구 청담동 부근 · 37.5232, 127.0421`처럼 찍은 곳을 보여 주고(외부 지오코딩 API 없이 브라우저에 내장한 좌표 표로 계산), 기기·시각만 남아 있으면 호박색 **`정보 노출`**, 남은 정보가 0건이거나 저장을 마치면 초록 **`숨은 정보 없음!`**로 바뀝니다. 아는 지역 반경 밖이면 위도·경도만 표시합니다.

지우는 방법은 두 가지입니다.

| 입력 | 방법 | 화질 |
|---|---|---|
| JPEG (회전 값 1 또는 없음) | APP1(EXIF·XMP)·APP13(IPTC)·COM(주석)·JFXX 썸네일 세그먼트만 잘라냄 | **원본 바이트 그대로, 손실 없음** |
| JPEG (회전 값 2~8) | EXIF 회전을 적용해 캔버스로 다시 그림 (JPEG 95%) | 회전 보정을 위한 재인코딩 |
| PNG | 캔버스로 다시 그림 (PNG, 화소 동일) | 화소 손실 없음, ICC/텍스트 청크 제거 |
| WebP | 캔버스로 다시 그림 (WebP 95%) | 재인코딩 |
| HEIC (브라우저가 열 때) | 캔버스로 다시 그림 (JPEG 95%) | 형식 변환 |

## 개발

```bash
npm install          # @playwright/test 1.58.2
npm run check        # node --check src/*.js
npm test             # EXIF 파싱·세그먼트 제거 단위 테스트
npm run test:browser # Chromium 1440×900 · 390×844 터치
npm start            # http://127.0.0.1:4173
```

샌드박스(Linux)에서는 Playwright 브라우저가 시스템 라이브러리를 못 찾는 경우가 있어 `LD_LIBRARY_PATH`에 추출한 라이브러리 경로를 붙여 실행했습니다.

## 구조

```
index.html            한국어 정적 마크업(문구 원본)
src/app.js            업로드·파싱·정리·검증·저장 흐름
src/core.js           형식 판별, EXIF/PNG/WebP 파싱, JPEG 세그먼트 제거 (Node에서도 실행)
src/geo.js            좌표 → 지역명 (오프라인, 외부 요청 없음)
src/geo-data.js       시·군·구 251 · 동·랜드마크 39 · 광역시 7 · 해외 도시 88 좌표 표
src/i18n.js           영어 문구(en) + 두 언어의 동적 문구(messages)
src/style.css         헬베티카 계열 단일 서체
tests/core.test.mjs   단위 테스트
tests/geo.test.mjs    지역명·좌표 단위 테스트
tests/browser/        Playwright 흐름·화면 테스트
scripts/serve.mjs     정적 서버(CSP 확인용, 외부 요청 없음)
qa/                   테스트 화면·라이브 확인 스크린샷
```

## 개인정보

- 처리·저장·전송이 모두 브라우저 탭 안에서 끝납니다. CSP는 `connect-src 'none'`이라 페이지에서 외부로 나가는 요청 경로가 없습니다.
- 사진·파일 이름·좌표를 어디에도 기록하지 않습니다.
- 새로 고침하면 고른 사진과 결과가 사라집니다.
- 이 도구가 지우지 않는 것: 파일 이름, 파일 크기, 메신저가 붙이는 정보, 영상 파일의 메타데이터.
