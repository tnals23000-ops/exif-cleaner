# S004 cleanshot · 검증 기록 (0.3.0)

- 실행일: 2026-12-01 (Asia/Seoul)
- 대상 커밋: `pickle/s004-mvp` 구현 커밋 (병합 후 `main`)
- 환경: Linux, Node v22.14.0, `@playwright/test` 1.58.2, Playwright Chromium(헤드리스 셸 1208), `LD_LIBRARY_PATH`에 샌드박스 추출 라이브러리 필요

## 실행 결과 요약

| 구분 | 명령 | 결과 |
|---|---|---|
| 구문 검사 | `npm run check` (`node --check` 5개 파일) | 통과 |
| 단위 테스트 | `npm test` | **36/36 통과** (core 25 + geo 11) |
| 브라우저 테스트 | `npx playwright test` | **30 통과 · 2 skip** (데스크톱 1440×900, 모바일 390×844 터치, 프로젝트 전용 테스트 1건씩 skip) |
| pageerror | 모든 테스트에 픽스처로 연결 | **0건** (테스트 종료 시 자동 실패) |
| 로컬 화면 | `qa/*.png` | 1440·390에서 빈 화면·확인 화면·영어 화면 |
| 라이브 | 아래 “라이브 배포 확인” | HTTP 200, 배포본 해시 일치, 스크린샷 `qa/live/` |

## 단위 테스트가 고정한 것 (`tests/core.test.mjs`)

1. 형식 판별: JPEG·PNG·WebP·HEIC(`heic`·`heix` 등)·알 수 없음·빈 파일.
2. JPEG EXIF: 위치(도분초→십진, `37.48320, 127.03539`, 고도 42.5m)·기기·렌즈·촬영시각·소프트웨어·회전·썸네일 7항목, 항목 순서.
3. 회전 값 1은 방향 항목을 만들지 않는다.
4. 남·서 좌표는 음수(−33.86, −151.2).
5. 빅엔디언(MM) TIFF도 같은 값을 읽는다.
6. GPS 블록만 있고 좌표를 못 읽으면 위치 항목은 남기고 값을 비운다.
7. XMP·IPTC·주석·JFXX 썸네일 APP0도 항목으로 센다.
8. 메타데이터 없는 JPEG는 0건.
9. **세그먼트 제거**: 지운 구간만 빼고 원본 바이트가 그대로 이어지고, 시작 `FFD8`·끝 `FFD9`, 길이가 정확히 줄어든다.
10. 지운 파일을 다시 읽으면 0건(GPS·회전도 사라짐).
11. JFXX APP0 썸네일도 제거.
12. 지울 것이 없으면 바이트가 완전히 같다(무손실 경로 확인).
13. 구조를 해석할 수 없는 입력은 `null`(깨진 파일을 만들지 않는다).
14. EOI 뒤에 붙은 꼬리 바이트를 버린다.
15. `needsReencode`: 회전 1·없음은 무손실, 회전 2~8·PNG·WebP는 재인코딩.
16. PNG: tEXt·iTXt(XMP)·tIME·eXIf를 읽고 IHDR 크기를 얻는다.
17. WebP: EXIF·XMP 청크를 읽는다.
18. 알 수 없는 형식·빈 파일·깨진 TIFF는 예외 없이 빈 결과.
19. 파일 이름: `IMG_4821.JPG` → `IMG_4821-clean.jpg`, 한글·공백 이름, 확장자 없는 이름, 경로 문자 제거.
20. 바이트 표기(B/KB/MB), 파일 한도 상수.
21. `orientationIgnored`: 회전 5~8에서 비트맵 크기가 저장 크기 그대로면 회전 미적용으로 판정, 회전이 적용된 경우·회전 1·3·정사각형·크기 없음은 해당 없음.

## 브라우저 테스트가 고정한 것 (`tests/browser/`)

- 첫 화면: `lang="ko"`, 제목·안내, 사진 전에는 저장 비활성·결과 카드 숨김.
- EXIF 있는 JPEG: `위치 정보 포함됨` 배지, `5건 찾았어요`, 항목별 값(위치 좌표·기기·렌즈·촬영 시각·소프트웨어), `남은 정보 0건 ✓`, `화질 그대로` 안내, 저장 활성, 표의 5행이 `지움` 처리.
- **저장 파일 검사**: 내려받은 `IMG_4821-clean.jpg`를 Node의 같은 파서로 다시 읽어 항목 0건·GPS 없음·가로 64·세로 48 유지, 원본보다 작음.
- 회전 6 사진: `사진을 바로 세워 다시 저장했어요 (JPEG 95%)`, 저장 파일의 가로·세로가 **48×64로 뒤바뀜**, 항목 0건.
- 메타데이터 없는 JPEG: `메타데이터 없음`, `지울 정보가 없어요`, 안내 문구, 저장 파일이 원본과 **바이트 동일**.
- PNG: 텍스트 블록 표시, `PNG로 다시 저장했어요 (화소 그대로)`, 저장 파일에 텍스트 청크 없음.
- 영어 토글: `html lang`, 제목·저장 버튼·배지·표 라벨·검증 문구가 영어로 바뀌고 되돌아온다.
- 첫 화면 배지 문구: 한국어 `숨은 정보 없음!`, 영어 `No Hidden Data!`, 한국어로 돌아오면 다시 `숨은 정보 없음!`(0.2.1에서 고정).
- 사진이 아닌 파일: `이 파일은 JPEG·PNG·WebP 사진이 아니에요.` / HEIC: 브라우저가 못 열면 HEIC 안내, 저장 비활성.
- 두 장 끌어다 놓기: 첫 장만 처리하고 `한 장씩 정리해요` 안내, 두 번째 사진 정보는 표시되지 않음.
- 다른 사진 고르기: 초기 상태로 복귀(배지·표·결과·오류 제거).
- 가로 넘침 없음(두 뷰포트, 긴 파일 이름·긴 렌즈 이름 포함).
- 모바일: 저장을 누르면 사진첩 저장 모달(`blob:` 미리보기, 길게 눌러 저장 안내, 공유 시트 버튼 숨김)이 뜨고 Esc로 닫힌다.
- 데스크톱: 저장이 바로 내려받기로 끝나고 모달을 열지 않는다.
- 화면 캡처(visual): 두 뷰포트에서 빈 화면·확인 화면·영어 화면 저장.
- `<img>` 경로가 EXIF 회전을 적용한다(회전 6 JPEG 64×48 → 캔버스 48×64). `createImageBitmap` 회전 옵션을 무시하는 브라우저에서 쓰는 두 번째 길의 근거다.

## 0.3.0에서 추가로 고정한 것

- **지역명(`tests/geo.test.mjs`)**: 청담동 좌표 → `서울 강남구 청담동 부근 · 37.5232, 127.0421`(영어 `near Cheongdam-dong, Gangnam-gu, Seoul`), 수원 팔달구(수민 님 집 근처), 17개 시·도 대표 좌표가 모두 이름을 얻음, 남·서 음수 좌표(시드니·상파울루·케이프타운·런던·뉴욕), 반경 밖 바다(동중국해·대서양·태평양)는 이름 없이 좌표만, 좌표 없음·범위 밖은 null·빈 문자열, 동·랜드마크(성수동·판교·시청·해운대)가 시·군·구보다 먼저, 서울–부산 거리 325~340km·위도 1도 111km, 표 크기(시·군·구 251·동 39·광역시 7·해외 88)와 이름 중복 없음·좌표·반경 유효, 같은 이름의 고성군은 시·도로 구분.
- **배지 상태(브라우저)**: 첫 화면 `data-state=idle`·`올리면 바로 확인`, GPS 사진은 `danger`·`위치 노출`·`서울 서초구 양재동 부근 · 37.4832, 127.0354`, 청담동 좌표는 `서울 강남구 청담동 부근 · 37.5232, 127.0421`, 기기·시각만 있는 PNG는 `caution`·`정보 노출`, 0건 JPEG는 `safe`·`숨은 정보 없음!`, 저장을 마친 뒤 `safe`, 영어 토글에서 `GPS EXPOSED`·`Posting this reveals where you were`·`near Yangjae-dong, Seocho-gu, Seoul`, 다른 사진 고르기 후 `idle` 복귀.

## 확인하지 못한 것 (성공으로 쓰지 않는다)

- **실기기**: iPhone Safari·Android Chrome에서 **사진첩 저장**(공유 시트 → 사진 저장), 회전 사진 표시, HEIC 실사진 처리는 미확인이다. 검증은 Chromium 에뮬레이션(390×844, `isMobile`, `hasTouch`, Android UA)이다.
- **공유 시트 경로**: Chromium에는 `navigator.share`가 없어 `canShareFile` 분기와 share 성공 흐름은 실행되지 않았다. 확인된 것은 미지원 시 **모달 폴백**뿐이다.
- **EXIF 회전의 브라우저별 차이**: Chromium에서 `imageOrientation:'from-image'`가 적용되는 것만 확인했다. Safari가 이 옵션을 무시할 경우 회전 결과가 달라질 수 있다.
- **HEIC 디코딩**: 실제 HEIC 사진으로 확인하지 않았다(Chromium은 열지 못하므로 오류 안내만 확인).
- **회전 옵션 무시 상황**: Chromium은 `imageOrientation`을 적용하므로 "브라우저가 옵션을 무시한 상태"를 실제로 만들지 못했다. 확인한 것은 판별식(단위 테스트)과 `<img>` 경로의 회전 적용(브라우저 테스트)뿐이며, Safari에서의 실제 동작은 미확인이다.
- **PNG 색 프로필**: ICC 프로필이 있는 PNG는 재저장 시 프로필이 빠져 색이 미세하게 달라질 수 있다. 측정하지 않았다.
- **경쟁 도구 비교·국내 검색량·사용성 시험·검색 등록·색인·광고·수익**: 미착수.
- **접근성 자동 검사**: axe 등 도구를 쓰지 않았다. 키보드 포커스·`aria-live`·표 머리글은 구현했으나 도구 검증은 없다.

## 라이브 배포 확인 (2026-12-01 23:04 KST)

- 공개 URL: https://tnals23000-ops.github.io/exif-cleaner/ — **HTTP/2 200**(`server: GitHub.com`, `last-modified: Tue, 01 Dec 2026 14:04:12 GMT`), 루트 `.nojekyll` 200.
- GitHub Pages: Source `Deploy from a branch` · Branch `main` · Folder `/ (root)` · `.nojekyll` 포함 · Enforce HTTPS 켜짐(기본 도메인이라 필수). `noindex,nofollow` 광고 없는 프리뷰.
- 배포 기준: PR [#2](https://github.com/tnals23000-ops/exif-cleaner/pull/2) 병합 커밋 `0fbf091b8887fa44438e077565cd03c4580e0cfe`.
- 배포본 = `main` 해시 일치(md5 앞 8자): `index.html` `76ed68f3…`, `src/app.js` `eb73f72e…`, `src/core.js` `ca4f11c9…`, `src/i18n.js` `31be0c11…`, `src/style.css` `609a0e7f…`, `.nojekyll` `d41d8cd9…` 모두 로컬과 동일.
- 라이브 조작(`scripts/live-check.mjs`, Playwright Chromium, EXIF·GPS를 넣은 JPEG를 실제로 업로드):

| 확인 | 1440×900 | 390×844 터치 |
|---|---|---|
| 배지 | `위치 정보 포함됨` · 5건 | `위치 정보 포함됨` · 5건 |
| 표시 항목 | 위치 `37.48320, 127.03539 · 42.5 m`, 촬영 기기 `Apple iPhone 15 Pro`, 렌즈, 촬영 일시, 소프트웨어 | 왼쪽과 같음 |
| 재검증 | `다시 읽어 확인 — 남은 정보 0건 ✓` | 같음 |
| 저장 | 내려받기 `live-photo-clean.jpg` 1,272바이트 → 재파싱 **항목 0건**, GPS `null`, 64×48 유지 | 길게 눌러 저장 모달 표시(공유 시트 미지원 브라우저) |
| pageerror / 가로 넘침 | 0건 / 없음 | 0건 / 없음 |
| 화면 | [qa/live/desktop-1440.png](../qa/live/desktop-1440.png) | [qa/live/mobile-390.png](../qa/live/mobile-390.png) · [모달](../qa/live/mobile-390-modal.png) |

- 회전 사진(orientation 6) 라이브 확인: 표시 항목 6건(`회전 방향 6 · 90° 시계 방향` 포함), 재검증 0건, pageerror 0건 — [qa/live/desktop-1440-rotated.png](../qa/live/desktop-1440-rotated.png). 라이브 실행은 내려받기 바이트를 검사하지 않았고(데스크톱 케이스만 검사), 회전 결과의 가로·세로 교차는 로컬 브라우저 테스트로 확인했다.
- **여전히 미확인**: 실기기 iPhone Safari·Android Chrome의 사진첩 저장과 회전 표시, HEIC 실사진, iOS 공유 시트 성공 경로. 이 확인은 Chromium 에뮬레이션이다.

## 0.2.0 라이브 재확인 (2026-12-01 23:20 KST)

회전 보강(0.2.0)을 병합한 뒤 같은 방법으로 라이브를 다시 확인했다.

- 배포 기준: PR [#4](https://github.com/tnals23000-ops/exif-cleaner/pull/4) 병합 커밋 `620990b8723e416c1c3b66b078cb71b06af6a3c7`, Pages 빌드 `built`.
- 배포본 md5가 `main`과 일치: `index.html`·`src/app.js`·`src/core.js`·`src/i18n.js`·`src/style.css`·`.nojekyll` 모두 동일.
- 라이브 조작(`scripts/live-check.mjs`): 1440×900 · 390×844 모두 HTTP 200, `위치 정보 포함됨` → `다시 읽어 확인 — 남은 정보 0건 ✓`, pageerror 0, 가로 넘침 없음. 내려받은 `live-photo-clean.jpg` 1,272바이트 → 재파싱 항목 0건·GPS `null`·64×48 유지. 회전(orientation 6) 케이스도 0건, 모바일 저장 모달 표시.
- 증거 화면은 위 `qa/live/` 파일을 이 실행으로 갱신했다.
- 미확인은 그대로다: 실기기 iPhone Safari·Android Chrome, HEIC 실사진, iOS 공유 시트 성공 경로, 회전 옵션을 무시하는 브라우저의 실제 동작.

## 0.2.1 라이브 재확인 (2026-12-01 23:22 KST)

첫 화면 배지 문구(0.2.1)를 병합한 뒤 라이브를 다시 확인했다.

- 배포 기준: PR [#7](https://github.com/tnals23000-ops/exif-cleaner/pull/7) 병합 커밋 `d297ed7d7a5c00d6fda5ca148883fb2973ea943c`, Pages 빌드 `built`, `last-modified: Tue, 01 Dec 2026 14:21:52 GMT`.
- 배포본 md5가 `main`과 일치(md5 앞 8자): `index.html` `f7897f70…`, `src/app.js` `8aa8348b…`, `src/core.js` `5dd2a764…`, `src/i18n.js` `a9d27cd2…`, `src/style.css` `cf6fe921…`.
- 배포된 HTML에서 배지 문구를 직접 확인했다: `data-i18n="stampBig">숨은 정보 없음!`, 그리고 `aria-hidden`이 남아 있지 않다.
- 라이브 조작(`scripts/live-check.mjs`): 1440×900 · 390×844 모두 HTTP 200, `위치 정보 포함됨` → `다시 읽어 확인 — 남은 정보 0건 ✓`, pageerror 0, 가로 넘침 없음. 모바일은 저장 시 사진첩 저장 모달이 뜨고, 회전(orientation 6) 케이스도 0건. 증거 화면은 [qa/live/desktop-1440.png](../qa/live/desktop-1440.png) · [qa/live/mobile-390.png](../qa/live/mobile-390.png)를 이 실행으로 갱신했다(첫 화면 배지가 `숨은 정보 없음!`).
- 화면 낭독기 낭독 순서는 `index.html` 구조로만 바꿨고 실제 스크린 리더로 확인하지 않았다.
- 미확인은 0.2.0과 같다: 실기기 iPhone Safari·Android Chrome, HEIC 실사진, iOS 공유 시트 성공 경로.

## 0.3.0 라이브 확인 (2026-12-01 23:38 KST)

업로드 상태 경고 배지와 오프라인 지역명(0.3.0)을 병합한 뒤 라이브를 확인했다.

- 배포 기준: PR [#10](https://github.com/tnals23000-ops/exif-cleaner/pull/10) 병합 커밋 `1ce2e7a9b35ba15e730b37a5a709a903ba24be8d`, GitHub Pages 빌드 `built`(같은 커밋), `last-modified: Tue, 01 Dec 2026 14:38:30 GMT`, HTTP/2 200.
- 배포본 md5가 `main`과 일치(md5 앞 8자): `index.html` `5575cb12…`, `src/app.js` `cf072eb5…`, `src/core.js` `5dd2a764…`, `src/geo.js` `651299d8…`, `src/geo-data.js` `32d5649a…`, `src/i18n.js` `ddce0560…`, `src/style.css` `c9393ac7…`.
- 라이브 조작(`scripts/live-check.mjs`, 청담동 좌표 `37.5232, 127.0421`를 넣은 JPEG 업로드):

| 확인 | 1440×900 | 390×844 터치 |
|---|---|---|
| 배지 상태 | `danger` · `지금 올리면 찍은 곳이 그대로 드러나요` / **`위치 노출`** / `서울 강남구 청담동 부근 · 37.5232, 127.0421` | 같음 |
| 표시 항목 | 위치 `37.52320, 127.04210 · 42.5 m`, 기기·렌즈·시각·소프트웨어 5건 | 같음 |
| 재검증·저장 | `남은 정보 0건 ✓`, 내려받은 `live-photo-clean.jpg` 1,272바이트 → 재파싱 **항목 0건**·GPS `null`·64×48 유지 | 사진첩 저장 모달 표시(공유 시트 미지원 브라우저) |
| pageerror / 가로 넘침 | 0건 / 없음 | 0건 / 없음 |
| 화면 | [qa/live/desktop-1440.png](../qa/live/desktop-1440.png) | [qa/live/mobile-390.png](../qa/live/mobile-390.png) |

- 회전(orientation 6) 케이스도 같은 청담동 좌표로 배지 `danger`·`위치 노출`, 표시 항목 6건(회전 방향 포함), 재검증 0건, pageerror 0건 — [qa/live/desktop-1440-rotated.png](../qa/live/desktop-1440-rotated.png).
- `qa/live/mobile-390.png`에 GPS가 든 사진이 올라간 `위치 노출` + `서울 강남구 청담동 부근 · 37.5232, 127.0421` 상태가 찍혔다.
- **여전히 미확인**: 실기기 iPhone Safari·Android Chrome의 사진첩 저장·회전 표시, HEIC 실사진, iOS 공유 시트 성공 경로. 지역명은 내장 좌표 표(경계 면적 중심) 기반이라 시·군·구 경계 근처에서는 이웃 지역으로 표시될 수 있다.
