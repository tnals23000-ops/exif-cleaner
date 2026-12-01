# S004 cleanshot · 서비스 작업 지침

공통 규칙은 운영 저장소의 [AGENTS.md](https://github.com/tnals23000-ops/low-involvement-web-ops/blob/main/AGENTS.md)와 [피클 협업 규칙](https://github.com/tnals23000-ops/low-involvement-web-ops/blob/main/%ED%94%BC%ED%81%B4_%ED%98%91%EC%97%85%EA%B7%9C%EC%B9%99.md)을 따른다. 이 문서는 이 저장소에만 적용되는 규칙이다.

## 지켜야 하는 성질

- **브라우저 내 처리**: 사진 바이트를 서버로 보내지 않는다. 외부 API·폰트·분석 스크립트·광고를 넣지 않는다. CSP(`connect-src 'none'`)를 약화시키지 않는다.
- **0건 검증**: 결과 파일을 만든 뒤 **반드시 다시 파싱해 남은 항목이 0건인지 확인**하고 화면에 표시한다. 검증에 실패한 파일은 "저장 가능"으로 취급하지 않는다. 이 확인을 생략하거나 문구만 남기는 변경은 금지한다.
- **무손실 경로 보존**: 회전 값이 1이거나 없는 JPEG는 세그먼트만 잘라내 원본 바이트를 유지한다. 재인코딩으로 바꾸면 화질 손실이 생기므로, 바꾸려면 이 문서·CHANGELOG·화면 안내를 함께 고친다.
- **회전 정합**: 회전 값이 2~8인 JPEG는 회전을 적용해 다시 그린다. 지운 파일이 눕거나 뒤집히면 실패다.
- **한국어 기본**: 정적 HTML은 한국어, `lang="ko"`. 정적 문구는 `index.html`(한국어) + `src/i18n.js`의 `en`, 동적 문구는 `messages.ko`·`messages.en` 두 곳에 함께 둔다. 한쪽에만 추가하지 않는다.
- **글꼴**: `'Helvetica Neue', Helvetica, 'Apple SD Gothic Neo', 'Noto Sans KR', Arial, sans-serif`, `tabular-nums`, 한국어 `keep-all`. 외부 폰트 로드 금지.
- **저장 경로**: 휴대폰은 공유 시트 → (실패·미지원 시) 길게 눌러 사진첩 저장 모달, 데스크톱은 내려받기. 실기기에서 확인하기 전에는 "사진첩 저장 확인"으로 쓰지 않는다.
- **과장 금지**: "완전 삭제", "100% 안전"처럼 범위를 넘는 표현을 쓰지 않는다. 지우지 않는 것(파일 이름·크기·영상)을 화면과 기획에 남긴다.

## 작업 절차

- 이슈 → 브랜치(`pickle/...` 또는 `codex/...`) → PR → 검토·병합. `main` 직접 수정 금지.
- 새 동작은 실패하는 테스트를 먼저 두고 구현한다.
- 병합 전: `npm run check`, `npm test`, `npm run test:browser` 전부 통과. 브라우저 테스트는 pageerror 0건을 픽스처로 강제한다.
- 화면·문구·동작이 바뀌면 `CHANGELOG.md`에 날짜·버전·이유를 남기고, 검증 결과는 `docs/verification.md`에 갱신한다.
- 저장 업로드는 배포가 아니다. 공개 URL에서 실제 동작을 확인해야 배포 완료로 본다.
- `noindex,nofollow`는 광고 없는 프리뷰 상태 표시다. 검색 노출을 시작하려면 그 결정과 호스트·canonical 정책을 먼저 문서화한다.
