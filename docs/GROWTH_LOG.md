# MemeDiff 성장 운영 기록

사용성 참여와 장기 목표는 [참여 기록](acquisition/FIELD_LOG.md), 출시 수치와 홍보 상태는 [사용자 확보 기록](USER_ACQUISITION.md)에 기록합니다.

## 2026년 11월 30일 출시 전 점검

### 공개 서비스와 저장소

- 시작 시 로컬 `main`의 문서 커밋 `6c825c9`는 원격보다 한 커밋 앞서 있었습니다. 원격 `54c6bef`를 다시 확인한 뒤 검토한 문서 커밋을 일반 푸시하고 원격 SHA를 대조했습니다. [문서 커밋](https://github.com/dnfl1999/memediff/commit/6c825c99e7c1aa59122d0eb30438f6382ca7db87)
- 공개 v2.6.0 홈페이지는 HTTP 200을 반환했습니다. 공개 PC·모바일 진입 시나리오 6건이 통과했습니다. 360px에서 입력과 분석 버튼을 확인했고, 오프라인 샘플 3개와 제한 안내의 샘플 이동도 확인했습니다. 비로그인 실제 GitHub 데모는 저장소·커밋·릴리스 요청 3건이 모두 HTTP 200이었고 보고서를 표시했습니다. [공개 홈페이지](https://dnfl1999.github.io/memediff/)
- 로컬 빌드, 단위 테스트 194건과 기존 PC·모바일 전체 회귀 테스트 152건이 통과했습니다. 이번 운영 커밋에는 읽기 전용 점검 스크립트와 워크플로가 들어 있습니다. [자동화 커밋](https://github.com/dnfl1999/memediff/commit/2cc2d353ded71ce80f13c9c0a88960a87e70cc87)
- 공개 Forks 인덱스는 117건이며 유효 0건, 만료 117건입니다. 인덱스의 마지막 검증 시각은 `2026-11-18T20:44:01.396Z`입니다. 최신 정기 Pages 실행은 Forks 갱신 단계의 DNS `ENOTFOUND`에서 실패했고 진단 기록은 생성됐습니다. 별도 Index Health Monitor의 정기 실행은 성공했습니다. 현재 공개 사이트는 기존 배포를 제공하며 운영 이슈 #1은 열려 있습니다. [공개 인덱스](https://dnfl1999.github.io/memediff/data/forks-index.json) · [정기 Pages 실행](https://github.com/dnfl1999/memediff/actions/runs/46308049135) · [Monitor 실행](https://github.com/dnfl1999/memediff/actions/runs/46331315837) · [운영 이슈 #1](https://github.com/dnfl1999/memediff/issues/1)
- 원격 Topics 7개와 README 첫 사용 안내를 현재 공개 기능과 대조했습니다. Google·Bing 소유권 확인 태그는 공개 HTML에 표시되고 공개 사이트맵은 공식 홈페이지 URL 한 개를 반환합니다. 대시보드의 확인·사이트맵 처리 상태는 **BLOCKED**이며 실제 색인과 검색 유입은 **Unknown**입니다. [저장소](https://github.com/dnfl1999/memediff) · [공개 사이트맵](https://dnfl1999.github.io/memediff/sitemap.xml) · [검색 등록 기록](acquisition/SETUP.md#검색-상태-확인)

### 실제 외부 신호와 출시 준비

| 항목 | 확인 결과 |
| --- | --- |
| 자발적 GitHub 반응 | 공개 Star 0개, Fork 0개, 저장소의 피드백 이슈 0건입니다. [저장소](https://github.com/dnfl1999/memediff) · [이슈](https://github.com/dnfl1999/memediff/issues?q=is%3Aissue) |
| 기술 의견 | GitHub Community의 외부 기술 의견 1건과 자동 안내 1건입니다. 공개 댓글 각각의 하위 답글은 0건입니다. 실제 사용성 평가 참여와 다음 개선 요구는 별도로 확인합니다. [기술 의견](https://github.com/orgs/community/discussions/214158#discussioncomment-19946163) |
| AlternativeTo | 공개 등록 페이지와 공식 홈페이지·소스를 확인했습니다. 공개 댓글과 리뷰는 0건입니다. 자동 점검의 HTTP 403 응답은 해당 실행에서 **Unknown**으로 기록합니다. [공개 페이지](https://alternativeto.net/software/memediff/about/) |
| Product Hunt | 기존 메이커 기록은 12월 1일 한국 17시·베트남 15시, **Scheduled**입니다. 메이커 대시보드 재확인, 공식 출시 URL과 배지는 **BLOCKED**입니다. 자료와 실제 공개 전후 24시간 양식이 준비돼 있습니다. [출시 기록](USER_ACQUISITION.md#2026-11-30-product-hunt-출시-준비) |
| Umami | 제공된 MemeDiff 대시보드의 연결을 재시도했습니다. 서비스 전용 브라우저 세션 접근이 **BLOCKED**여서 최신 방문자·이벤트·분석 성공률·다운로드와 유입은 **Unknown**입니다. 반복 이용은 동의한 참여에서 확인합니다. [측정 기록](USER_ACQUISITION.md#출시-전후-24시간-비교) |
| Hashnode와 기타 채널 | Vite 실측 기술 원고와 기존 홍보 문안을 검토했습니다. Hashnode 편집기 접근은 **BLOCKED**입니다. X·Telegram·Reddit·DEV에 사용할 위치와 문안은 [채널 기록](acquisition/CHANNELS.md)에서 검토합니다. [Hashnode 원고](acquisition/LAUNCH_KIT.md#hashnode-기술-글) |

Product Hunt는 실제 사용과 의견을 요청하는 출시 문안을 준비합니다. Hashnode에서는 기술 내용과 출처를 중심으로 작성하고, DEV의 AI 도움 공개 지침을 따릅니다. X·Telegram·Reddit은 반복·비동의 게시를 제한하며 Reddit은 개별 커뮤니티 규칙을 함께 적용합니다. [Product Hunt](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid) · [Hashnode](https://hashnode.com/code-of-conduct) · [DEV](https://dev.to/guidelines-for-ai-assisted-articles-on-dev/) · [X](https://help.x.com/en/rules-and-policies/authenticity) · [Telegram](https://telegram.org/faq_spam) · [Reddit](https://support.reddithelp.com/hc/en-us/articles/360043504051-Spam)

### 예약 점검

ChatGPT 데스크톱과 지원되는 웹 환경의 Scheduled 기능을 확인했습니다. 현재 세션에는 새 Scheduled 작업을 생성하는 기능이 노출되지 않았습니다. Windows Task Scheduler 서비스는 실행 중이며 MemeDiff 관련 기존 작업은 조회되지 않았습니다. 저장소 공개 점검은 GitHub Actions의 표준 공개 저장소 러너에서 실행합니다. [ChatGPT 예약 작업](https://learn.chatgpt.com/docs/automations?surface=app) · [GitHub Actions 사용 범위](https://docs.github.com/en/actions/concepts/billing-and-usage)

| 점검 | 예정 시각 KST | 범위 |
| --- | --- | --- |
| 매일 | 17시 11분 | 홈페이지 진입점, 공개 Star·Fork, 피드백 이슈와 공개 Community 댓글, AlternativeTo, Forks 만료, 최근 Pages 실행. 공개 HTTP 응답을 읽고 집계 JSON을 14일 보관합니다. |
| 매주 | 월요일 17시 29분 | 최근 7개 한국 날짜에서 확인된 일별 기록, 공개 지표 증감, 추가 피드백과 서비스 상태를 정리합니다. |

워크플로의 `active` 상태를 확인했습니다. 일일 수동 실행은 관측 JSON을 생성했고 주간 수동 실행은 그 파일을 읽어 7일 중 관측 1일을 집계했습니다. GitHub Actions의 큐에 따라 실제 예약 실행 시각은 달라질 수 있습니다. Product Hunt와 Umami 수치는 해당 페이지에서 확인해 출시 당일과 실제 공개 후 24시간 기록에 반영합니다. [워크플로](https://github.com/dnfl1999/memediff/actions/workflows/growth-observation.yml) · [일일 실행](https://github.com/dnfl1999/memediff/actions/runs/46343387348) · [주간 실행](https://github.com/dnfl1999/memediff/actions/runs/46343591694) · [GitHub 일정 동작](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) · [출시 측정](USER_ACQUISITION.md#출시-전후-24시간-비교)

로컬에서는 공개 점검과 주간 집계를 같은 스크립트로 재실행할 수 있습니다. 일별 출력 폴더에는 실행마다 별도 하위 경로를 사용합니다. [점검 스크립트](../scripts/growth-observation.mjs)

```sh
node scripts/growth-observation.mjs daily qa-results/growth-history/example/observation.json
node scripts/growth-observation.mjs weekly qa-results/growth-history
```

### 경쟁 서비스와 사용 목적

아래 사용층과 재방문 이유는 11월 30일에 확인한 제품 동선에서 도출한 가설입니다. MemeDiff의 실제 요구는 사용성 참여와 의견으로 검증합니다.

| 서비스 | 사용자와 무료로 확인할 수 있는 핵심 동선 | 재방문·발견·공유 | MemeDiff에 적용할 판단 |
| --- | --- | --- | --- |
| GitHub Insights 탭 | 저장소 관리자와 기여자가 저장소 안에서 커밋·기여자·네트워크 그래프를 봅니다. 일부 그래프는 GitHub Free의 공개 저장소에서 제공되고 트래픽은 저장소 접근 조건이 적용됩니다. | 저장소 링크 안에서 현재 활동을 쉽게 확인합니다. | GitHub 원본 링크를 유지하고, 관측 범위가 기록된 JSON·PNG로 외부 검토를 돕습니다. [공식 그래프 안내](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/about-repository-graphs) |
| Open HUB | 오픈소스 사용자와 조사자가 공개 프로젝트의 커밋·기여·언어를 보고 프로젝트를 비교합니다. | 프로젝트 자체 페이지와 비교 화면에서 활동 변화를 찾아볼 수 있습니다. | 사용자가 선택한 GitHub 저장소에 바로 들어가는 흐름과 수집 한계 표시의 가치를 검증합니다. [공개 프로젝트](https://openhub.net/p/git) · [프로젝트 비교](https://openhub.net/p/_compare) |
| GitStats | Git 작업 사본에 접근하는 개발자가 무료 오픈소스 도구로 시간대·작성자·파일 통계의 HTML을 생성합니다. | 새 Git 이력을 받아 보고서를 재생성하며 결과 HTML은 따로 공유할 수 있습니다. | 공개 저장소 URL에서 설치 없이 시작하고, 날짜가 남은 결과를 다시 열어 비교하는 흐름을 개선합니다. [GitStats 공식 사이트](https://gitstats.sourceforge.net/) |
| ecosyste.ms | 여러 오픈소스 생태계를 조사하거나 도구를 만드는 사람이 공개 API로 저장소 메타데이터와 커밋 데이터를 봅니다. | 인덱스와 API를 반복 조회해 다른 도구나 분석에서 사용합니다. | 짧은 분석 과제에서 원본으로 돌아갈 수 있는 링크와 명시적 수집 범위를 우선합니다. [Repos](https://repos.ecosyste.ms/) · [Commits](https://commits.ecosyste.ms/) |
| Electric Capital Developer Report | 암호화폐 생태계 조사자가 공개 대시보드에서 생태계별 월간 개발자 활동과 시계열을 비교합니다. | 생태계 추세와 정기 보고서, 공개 데이터를 통해 장기간 변화를 살펴봅니다. | 개별 저장소의 구체적 근거와 관측 시각에 집중합니다. 생태계 집계는 특정 토큰 CA와 저장소의 공식 관계를 확인하는 데 사용할 수 없습니다. [Developer Report](https://www.developerreport.com/) |

### 출시 안정화 이후 우선순위

1. **GitHub Repository Share Link**를 우선 검토합니다. 수신자가 공유받은 공개 저장소를 다시 입력하는 단계를 줄인다는 가설입니다. `?repo=owner%2Frepository`의 단일 값을 기존 `parseRepo`로 정규화하고 GitHub 입력만 채웁니다. 사용자가 **Analyze GitHub**를 선택할 때 분석을 시작합니다. 기존 `?ca=`의 입력·공유 동작을 보존하며, 두 공개 대상이 함께 주어진 경우 기존 CA 흐름을 우선합니다. 생성 URL에는 고정 홈페이지와 하나의 정규화된 저장소 값만 넣습니다. 중복·잘못된 값, 360px, 키보드·클립보드 대체 동작과 사용자 선택 전 GitHub·Forks API 요청 0건을 검증합니다. 평가에는 기존의 분석 시작·성공과 참여자 피드백을 사용합니다. [기존 링크 코드](../src/share.js) · [저장소 입력 검증](../src/core.js)
2. **활동률과 API 범위 안내**는 외부 기술 의견에서 확인한 개선 후보입니다. 관측 커밋 원시 수와 실제 UTC 관측 길이로 일평균을 계산하고, 부분 수집은 별도로 표시합니다. 현재 `per_page=100`, 단계별 수집 상한, `Retry-After`·제한 해제 안내, 일부 GitHub 422의 1회 재시도, 기록 샘플 대체 경로가 있습니다. 실 API 데모의 세 요청은 HTTP 200이었으며 남은 요청 헤더가 59→58→57이었습니다. 실제 실패가 늘 때 페이지 범위와 권한·요청 한도 구분부터 다듬습니다. [외부 기술 의견](https://github.com/orgs/community/discussions/214158#discussioncomment-19946163) · [수집 코드](../src/github.js) · [GitHub API 제한](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
3. **My Watchlist**의 가치는 같은 프로젝트를 다시 확인할 때 드러납니다. 초기에는 실제 재방문과 반복 사용 단계가 확인된 뒤 선별합니다. 브라우저 로컬의 저장소 이름과 관측 시각, 기존 baseline 재사용을 우선하고 분석은 항목별 명시적 선택에서 실행합니다. 등록 한도와 저장 공간, 오래된 관측의 표시를 검증합니다. [반복 사용 집계 기준](acquisition/FIELD_LOG.md#30일-목표와-시작-실적)

출시 전후에는 공개 분석과 내보내기를 보존합니다. 다음 작업은 실제 공개 확인과 24시간 측정이며, 제품 변경은 안정화 이후 확보한 신호에 따라 선택합니다.
