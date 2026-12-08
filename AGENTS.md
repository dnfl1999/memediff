# MemeDiff 작업 지침

## 최우선 규정 — GitHub 계정 보호

모든 작업과 자동 재개 시 이 규정을 먼저 확인한다. `dnfl1999` 계정 보호를 개발, 테스트, 배포, 사용자 확보, 지속 작업보다 우선한다. 공식 규정 위반 가능성이 있는 작업은 중단한다.

- [GitHub Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service), [Acceptable Use Policies](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies), [Community Guidelines](https://docs.github.com/en/site-policy/github-terms/github-community-guidelines), [API Rate Limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [GitHub Actions 이용 규정](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#actions)을 준수한다.
- GitHub Pages는 무료 오픈소스 분석, 공개 견본, 기술 문서에 사용한다. GitHub Issues는 기술 문의, 분석 기능 개선, 오픈소스 프로젝트 피드백에 사용한다. Pages와 Issues에서 상업적 주문·견적·결제 접수를 운영하지 않는다. [Pages 사용 한도](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [Pages 이용 약관](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#pages)
- `dnfl1999/memediff`의 실질적인 개발, 버그 수정, 필요한 커밋과 PR·CI, 합리적인 주기의 운영 점검과 검증된 배포만 수행한다. 사용자 요청으로 선택한 공개 저장소의 읽기 전용 분석은 서비스의 정상 동작이다. 활동 기록이나 기여도 증가를 위한 작업, 불필요한 커밋 분할과 반복 푸시를 금지한다.
- 대량 Issue·PR, 자동 댓글과 반복 홍보, 무작위 외부 저장소 접근·수정, 자동 Star·Fork·Follow, 가짜 계정·사용자, 인위적인 기여도, 토큰 보상을 통한 참여 유도, 암호화폐 채굴 및 관련 연산, Actions 자원 남용을 금지한다.
- GitHub API는 필요한 요청만 보낸다. 가능한 경우 순차 처리, 캐시, 조건부 요청을 사용한다. `401`, `403`, `429`, abuse detection을 살핀다. 인증 차단이나 한도 응답은 관련 요청을 즉시 중단하며 `Retry-After`와 `X-RateLimit-Reset`을 모두 준수한다. 반복 실패 시 자동 재시도를 중단한다. 다른 계정·토큰, IP·VPN·프록시로 제한을 우회하거나 반복 인증하지 않는다. `rrokmmc`와 `dnfl1999`를 혼용하지 않는다.
- Actions는 필요한 작업만 실행하고 중복을 줄인다. 실행 시간과 재시도 횟수에 한도를 두고 작업별 최소 권한을 사용한다. 실패 원인을 확인하고 필요한 경우에만 재실행한다. 예약 작업도 같은 기준을 지키며 안전하게 허용된 읽기·검증 범위 안에서 실행한다.
- 계정 경고, Flagged·Restricted·정지, 비정상 활동, abuse detection, 인증 차단, 반복 `403`·`429`, GitHub 운영팀 경고 또는 인증정보 노출 의심이 발생하면 관련 외부 작업과 GitHub 자동 쓰기·자동화를 중단하고 즉시 사용자에게 보고한다. 일반 개발 오류는 계정 제한과 구분한다. 제한이 의심되는 동안 안전한 오프라인 로컬 개발만 진행하고, 안전 확인과 사용자 승인 후에만 외부 작업을 재개한다.
- 2단계 인증 상태와 외부 앱의 권한을 확인하고 토큰에는 최소 권한만 사용한다. 계정 설정·비밀번호·토큰·SSH 키·보안 권한은 임의 변경하지 않는다. 비밀정보와 개인정보를 저장소·로그·보고서에 노출하거나 불필요하게 저장하지 않는다. 커밋 전에 스테이징 대상의 비밀정보를 검사한다. 공개 홈페이지와 빌드 결과물에 개인 API 토큰을 포함하지 않는다.

## 개발 작업 메모리 관리

- 작업 시작 전에 시스템 메모리와 Git 작업 상태를 확인한다. Windows에서는 가용 물리 메모리, 커밋 사용량과 한도를 확인한다. 테스트를 시작하기 직전과 테스트 묶음 사이에도 같은 수치를 확인한다.
- Windows에서 가용 물리 메모리와 시스템 커밋 여유가 각각 2 GiB 이상일 때 테스트를 시작한다. 측정이 실패하거나 메모리가 부족하면 신규 테스트를 보류하고 현재 작업을 보존한다.
- 테스트는 워크스페이스당 한 번에 한 실행만 유지한다. Playwright는 `workers: 1` 또는 `--workers=1`을 사용한다. 큰 테스트는 파일이나 기능 단위로 나눠 순차 실행한다.
- 테스트가 끝나면 브라우저와 하위 프로세스를 정상적으로 닫는다. 남은 Node.js 또는 Chromium 정리 대상은 현재 작업이 시작한 PID 중 실행 경로와 부모 프로세스로 소유권을 확인한 종료 대상에 한정한다.
- 기능 단위로 변경과 테스트 결과를 확인한 뒤 해당 파일만 스테이징하고 로컬에서 커밋한다. OOM이나 실행 오류가 발생하면 미커밋 변경을 보존하고 마지막 정상 커밋을 기준으로 작업을 재개한다.
