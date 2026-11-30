# MemeDiff 사용자 확보 계획

## 2026-11-30 Product Hunt 출시 준비

출시 대상은 **v2.6.0**입니다. 11월 27일 메이커가 확인한 예약 표시는 **2026년 12월 1일 한국 17시·베트남 15시**입니다. 출시 준비와 초기 사용 관찰 기간에는 신규 기능 개발을 보류합니다.

| 확인 항목 | 11월 30일 결과 |
| --- | --- |
| Product Hunt 예약·공식 링크·배지 | 메이커 확인 기록은 **Scheduled**입니다. 메이커 대시보드 재확인과 해당 출시의 공식 URL·Embed 코드는 접근 대기입니다. [출시 링크와 배지](#product-hunt-출시-링크와-홈페이지-배지) |
| Umami 사전 관측 | MemeDiff 대시보드 접근 대기입니다. 현재 방문자·이벤트는 미확인입니다. 확인된 11월 27일 관측과 출시 전후 집계 구간은 [측정 기록](#출시-전후-24시간-비교)에 있습니다. |
| AlternativeTo | **공개 등록 확인.** 11월 27일에 등록된 앱 페이지가 로그인 없이 공개됐고 공식 홈페이지와 GitHub를 연결합니다. 공개 페이지의 댓글·리뷰는 0건입니다. [공개 등록 페이지](https://alternativeto.net/software/memediff/about/) |
| GitHub Community | **Unanswered**, 공개 댓글 2건으로 외부 기술 의견 1건과 자동 안내 1건입니다. 두 댓글의 하위 답글은 각각 0건입니다. MemeDiff 저장소에는 운영 이슈 1건과 사용자 피드백 이슈 0건이 있습니다. [게시글과 댓글](https://github.com/orgs/community/discussions/214158?sort=new) · [저장소 이슈](https://github.com/dnfl1999/memediff/issues?q=is%3Aissue) |
| Hashnode | Vite 사례의 관측 시각, 집계 범위, 원본 대조 절차를 검토해 게시용 원고를 준비했습니다. 편집기 접근과 비공개 초안 저장 확인은 대기입니다. [게시용 원고](acquisition/LAUNCH_KIT.md#hashnode-기술-글) |

## 2026-11-27 실행 기록

11월 27일 13시 40분 KST부터 프로젝트의 공개 검색 결과, GitHub 응답과 관련 서비스 알림을 확인했습니다. 출시 버전은 v2.6.0입니다. Forks 갱신 장애는 [기존 Monitor](https://github.com/dnfl1999/memediff/actions/workflows/index-health-monitor.yml)와 [운영 이슈 #1](https://github.com/dnfl1999/memediff/issues/1)에서 추적합니다.

| 항목 | 확인된 결과 | 당시 상태 |
| --- | --- | --- |
| Umami | 사용자가 11월 27일 최근 24시간 대시보드를 직접 확인했습니다. 지표는 아래 출시 전후 비교표에 있습니다. | 11월 26일부터의 전체 기간 및 `production` 필터 집계는 미확인입니다. |
| Google Search Console | 11월 26일 소유권 확인 태그 배포를 확인했습니다. [배포 기록](https://github.com/dnfl1999/memediff/actions/runs/45785778139) | 대시보드의 소유권 확인, 사이트맵 처리, 홈페이지 색인 요청 결과 및 실제 색인 여부는 미확인입니다. |
| Bing Webmaster Tools | 11월 26일 소유권 확인 태그 배포를 확인했습니다. [배포 기록](https://github.com/dnfl1999/memediff/actions/runs/45790623634) | 사이트 등록, 소유권, 사이트맵 처리 및 색인 상태는 미확인입니다. 대시보드에서 상태를 확인한 뒤 미완료 항목을 진행합니다. |
| Product Hunt | 사용자가 **MemeDiff** 무료 출시를 예약했습니다. 예약 표시는 **2026년 12월 1일 한국 17시, 베트남 15시**입니다. | 사용자 확인 상태 **Scheduled**. 실제 공개와 MemeDiff의 공식 출시 URL·배지 코드는 미확인입니다. [예약 화면 공유 안내](https://help.producthunt.com/en/articles/15706445-how-to-share-a-scheduled-launch) |
| AlternativeTo | 2026년 11월 27일 **MemeDiff** 무료 등록을 신청했습니다. 가격 `Free`, 라이선스 `Open Source`, 유사 서비스 **Open HUB**·**GitStats**, 결제 0원입니다. | 신청 당일 기록은 **심사 대기**였습니다. [공개 등록 확인](#alternativeto-후속-확인) |
| X·Telegram·DEV | X의 진정성 규정, Telegram 스팸 안내 및 DEV `#showdev` 게시 조건을 확인했습니다. | 이번 실행에서 게시 0건. 채널과 게시 내용 승인 대기입니다. |
| GitHub Community | **Programming Help**에 제출된 [Feedback on comparing GitHub repository activity across different time periods](https://github.com/orgs/community/discussions/214158)의 공개 상태를 확인했습니다. | **Unanswered**. 외부 기술 의견 1건을 [피드백 기록](#github-community-댓글과-피드백)에 반영했습니다. |
| Hashnode | 사용자가 다음 무료 채널로 선택했습니다. 기존 Vite 표본으로 [편집기에 넣을 기술 글](acquisition/LAUNCH_KIT.md#hashnode-기술-글)을 준비했습니다. | 무료 호스팅 블로그의 편집기 접근 대기. Hashnode에 저장된 초안과 공개 글은 미확인입니다. [공식 무료 플랜](https://hashnode.com/) |
| 외부 참여 | MemeDiff 저장소의 사용자 피드백 이슈 0건, [GitHub Community 외부 기술 의견 1건](https://github.com/orgs/community/discussions/214158#discussioncomment-19946163)입니다. [저장소](https://github.com/dnfl1999/memediff)의 Star 0개 및 Fork 0개를 확인했습니다. | [참여 기록](acquisition/FIELD_LOG.md)의 확인된 외부 사용성 평가 참여자는 0명입니다. 사이트 방문과 분석 이용자 수는 미확인입니다. |

## 출시 확인 및 측정

### Product Hunt 출시 링크와 홈페이지 배지

MemeDiff의 사전 출시 대시보드에서 예약 시각, 해당 출시 링크와 **Embed** 코드를 확인합니다. 공개 검색과 프로젝트 관련 알림에서 MemeDiff 출시 링크를 찾지 못했습니다. 생성된 배지의 링크 대상과 이미지 출처를 확인하고, 공유 가능한 링크와 공개 배지 코드만 기록합니다. [사전 출시 대시보드 안내](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid) · [공식 배지 안내](https://help.producthunt.com/en/articles/2731371-how-to-add-a-product-hunt-badge-to-your-website) · [예약 출시의 공개 범위](https://help.producthunt.com/en/articles/15706445-how-to-share-a-scheduled-launch)

홈페이지에서 외부 이미지를 참조하는 배지를 사용하려면 현재 `img-src` 정책에 실제 배지 이미지 출처가 허용되어야 합니다. 배지의 링크·이미지와 계정에서 제공되는 옵션은 **Embed** 코드를 기준으로 확인합니다. [홈페이지 보안 정책](../index.html)

12월 1일에는 메이커 계정 밖에서 해당 출시 페이지가 열리는지 확인하고, 실제 공개 시각과 처음 공개를 확인한 시각을 함께 기록합니다. [출시 당일 공지 원고](acquisition/LAUNCH_KIT.md#product-hunt-출시-당일-공지)에는 검증된 출시 링크를 사용합니다. 첫 사용 과제는 공개 저장소 분석, 원본 커밋 확인, 보고서 다운로드입니다. [Product Hunt 홍보 안내](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid)

### AlternativeTo 후속 확인

11월 30일 공개 페이지에서 등록일 11월 27일, `Free`, `Open Source (MIT)`, 유사 서비스 Open HUB·GitStats를 확인했습니다. 출시 후 점검에서는 이 페이지의 리뷰·댓글과 Umami에 표시된 `alternativeto.net` 유입을 확인합니다. [MemeDiff 공개 페이지](https://alternativeto.net/software/memediff/about/)

### GitHub Community 댓글과 피드백

| 확인일 KST | 주소 및 공개 상태 | 외부 댓글과 피드백 | 진행 상태 |
| --- | --- | --- | --- |
| 2026년 11월 30일 | [게시글 #214158 최신순](https://github.com/orgs/community/discussions/214158?sort=new), **Unanswered** | 공개 댓글 2건. 자동 안내 1건, 외부 기술 의견 1건. 두 댓글의 하위 답글은 각각 0건입니다. | 아래 기술 의견과 답글 초안을 유지합니다. |
| 2026년 11월 27일 18시 20분 | 비로그인 요청으로 [게시글 #214158](https://github.com/orgs/community/discussions/214158)의 본문과 댓글을 확인했습니다. HTTP 200, **Unanswered**입니다. | 공개 댓글 2건 중 자동 안내 1건, 외부 기술 의견 1건입니다. 각 댓글의 하위 답글은 0건입니다. | 기술 의견과 답글 초안을 아래에 기록했습니다. |

11월 27일 17시 45분 KST의 GitHub Actions 댓글은 자동 접수 안내입니다. [자동 안내 원문](https://github.com/orgs/community/discussions/214158#discussioncomment-19945552)

11월 27일 18시 07분 KST에 외부 작성자가 다음 기술 의견을 남겼습니다. [기술 의견 원문](https://github.com/orgs/community/discussions/214158#discussioncomment-19946163)

- **기간 비교**에서 일·주당 활동률과 원시 건수를 함께 제시하고, 주간 통계 API의 집계값은 추세 확인에 활용하자는 제안입니다. [GitHub 저장소 통계 API](https://docs.github.com/en/rest/metrics/statistics#get-the-last-year-of-commit-activity)
- **부분 수집**에서는 가져온 페이지 수와 다음 페이지 유무를 보고서와 JSON에 남기고, 어떤 커밋 날짜를 기준으로 삼는지 표시하자는 제안입니다. 현재 v2.6.0은 기본 브랜치의 커미터 시각을 사용하고 불완전 수집 상태와 경고를 내보냅니다. [수집 코드](../src/github.js) · [JSON 내보내기](../src/app.js)
- **API 호출**에서는 요청당 100건, 캐시와 ETag, 남은 요청 수와 재개 시각 안내, 선택적 인증을 제안했습니다. 현재 코드에 요청당 100건과 제한 헤더 확인이 있습니다. GitHub가 문서화한 `304`의 기본 한도 제외 조건에는 `Authorization` 헤더가 포함됩니다. [수집 코드](../src/github.js) · [GitHub 조건부 요청 안내](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#use-conditional-requests)

#### 외부 댓글 답글 초안

> Thanks for the detailed feedback. MemeDiff uses default-branch committer timestamps and carries the incomplete-collection flag in its saved JSON. Pairing the observed counts with a per-day rate and exposing the pagination state would make the comparison easier to interpret. I’ve recorded those ideas and your suggestions on request limits. What coverage detail would help you most when deciding whether two saved reports are comparable?

이후 의견은 원문 링크, 시각, 요청 내용과 답변 상태를 함께 기록합니다. 외부 기술 의견과 실제 사용 후기의 출처를 확인해 중복을 제외합니다.

### 출시 전후 24시간 비교

예약 표시 기준 잠정 비교 구간은 KST **11월 30일 17시~12월 1일 17시**와 **12월 1일 17시~12월 2일 17시**입니다. Product Hunt가 안내하는 일반 공개 시각은 12월 1일 태평양시간 00시 01분(한국 17시 01분·베트남 15시 01분)입니다. 해당 출시의 실제 공개 시각을 확인해 전·후 구간을 함께 확정합니다. [Product Hunt 출시 FAQ](https://help.producthunt.com/en/articles/17734646-8-launch-faq-and-myths)

| 지표 | 11월 27일 사용자 확인 최근 24시간 | 11월 30일 사전 점검 | 출시 직전 24시간 |
| --- | --- | --- | --- |
| 방문자 · 방문 · 페이지뷰 | 0 · 0 · 0 | 미확인 | 대기 |
| 전체 이벤트 · 고유 이벤트 | 1 · 1. 이벤트 이름과 QA 여부 미확인. | 미확인 | 대기 |
| 유입 경로 | 미확인 | 미확인 | 대기 |
| 분석 시작 · 성공 · 실패 | 미확인 | 미확인 | 대기 |
| PNG · JSON 다운로드 요청 | 미확인 | 미확인 | 대기 |

MemeDiff 대시보드에서 시간대, 집계 구간과 관측 시각을 기록합니다. 전후 비교에는 Umami **Match All**로 `Path is /memediff/`와 `Tag is production`을 적용하고 운영자·QA 제외 여부를 확인합니다. 11월 27일 수치는 필터 적용 여부가 미확인인 사전 관측값입니다. 유입은 `producthunt.com`, `alternativeto.net`, 그 밖의 표시된 출처와 직접·미분류를 각각 기록합니다. [Umami 필터 안내](https://docs.umami.is/docs/filters)

분석은 `analysis_start`, `analysis_success`, `analysis_failure`의 이벤트 수를 기록합니다. 다운로드는 `report_download_requested`의 `format` 속성으로 `png`와 `json`을 각각 집계합니다. 확인한 시간 범위와 필터에서 표시된 집계만 옮기고, 값이나 세부 분류를 볼 수 없으면 **미확인**으로 기록합니다. [MemeDiff 이벤트 정의](../src/analytics.js)

### 출시 당일 관측

공개 여부, 공식 제품 페이지와 해당 출시 링크, 실제 공개·관측 시각, 해당 출시의 업보트·댓글 수를 확인합니다. Umami 방문자·유입 경로·분석 시작 및 성공·PNG/JSON 다운로드 요청은 공개 시각부터 관측 시각까지 기록합니다. 실제 사용 경험이 담긴 피드백은 Product Hunt 댓글, GitHub Community 게시글, MemeDiff 피드백 이슈의 원문 링크와 시각을 대조합니다. [Product Hunt 출시 안내](https://help.producthunt.com/en/articles/17734646-8-launch-faq-and-myths) · [MemeDiff 피드백 이슈](https://github.com/dnfl1999/memediff/issues)

### 출시 후 24시간 결과

실제 공개 시각으로부터 24시간이 지난 후 다음 표를 확정합니다. 각 수치에는 출처와 관측 시각을 남깁니다. 동일한 사용 의견은 한 번 집계하고, 메이커·자동 안내와 기술 의견은 사용자 경험 기록에서 구분합니다.

| 항목 | 출시 후 24시간 결과 |
| --- | --- |
| 집계 시작·종료, 확인 시각, 시간대 | 대기 |
| 공식 제품·출시 URL, 공개 상태, 업보트·댓글 | 대기 |
| 방문자·방문·페이지뷰, 전체·고유 이벤트 | 대기 |
| Product Hunt 등 확인된 유입 경로, 직접·미분류 | 대기 |
| 분석 시작·성공·실패 | 대기 |
| PNG 다운로드 요청·JSON 다운로드 요청 | 대기 |
| 실제 사용자 피드백과 근거 링크 | 대기 |

### 출시 및 홍보 검토안

| 대상 | 사용할 자료와 실행 조건 |
| --- | --- |
| Product Hunt 공개 무료 출시 | [게시 문안과 메이커 댓글](acquisition/LAUNCH_KIT.md#product-hunt-원고), [로컬 로고·소개 이미지·30초 안내 자료](acquisition/LAUNCH_KIT.md#memediff-홍보-자료)를 사용합니다. |
| AlternativeTo 무료 공개 등록 | [공개 등록 페이지](https://alternativeto.net/software/memediff/about/)의 리뷰·댓글과 유입을 추적합니다. 참고 자료는 [디렉터리 설명](acquisition/LAUNCH_KIT.md#디렉터리용-간단한-설명)과 [실제 화면](qa/v26-after-desktop.png)입니다. |
| X | 사용자 소유 계정에서 [기존 X 다섯 번째 초안](#x-5개)으로 첫 사용 의견을 요청합니다. 대상 계정과 문안을 확인받아 한 건을 게시합니다. [X 진정성 규정](https://help.x.com/en/rules-and-policies/authenticity) |
| Telegram | 프로젝트 소개가 허용된 개발자 그룹 한 곳에서 [개발자용 초안](#telegram-2개)을 검토합니다. 그룹 규칙과 필요 시 관리자 허가를 확인하고, 대상 그룹과 문안을 사용자에게 확인받습니다. [Telegram 스팸 안내](https://telegram.org/faq_spam) |
| DEV Community `#showdev` | [기존 DEV 글](acquisition/LAUNCH_KIT.md#dev-community-showdev-원고)을 사용해 공개 GitHub 근거 확인 방법과 실제 Vite 사례를 소개합니다. 문안 승인 후 편집기의 AI 도움 공개 기능을 적용합니다. [태그 규칙](https://dev.to/t/showdev) · [AI 공개 기능](https://dev.to/guidelines-for-ai-assisted-articles-on-dev/) |

## 프로젝트 시작 현황 (2026-11-26)

2026년 11월 26일 16:33 KST, 기준 `main` `c4a74bfb0acf08b16d6a00c32428ce8246d3ed71`에서 GitHub를 인증 조회했습니다. 제품은 v2.6.0이며 신규 분석 기능은 실제 이용에서 수집한 피드백으로 우선순위를 다시 정할 때까지 보류합니다.

| 대상 | 시작 관측 |
| --- | --- |
| GitHub Stars / Forks / Subscribers | **0 / 0 / 0** |
| GitHub Traffic 14일 | 11월 12–25일 UTC. 조회 **3회**, 고유 조회 지표 **1**. 클론 **537회**, 고유 클론 지표 **181**. 저장소 활동이며 운영자·자동화가 포함될 수 있습니다. |
| 외부 유입 | GitHub 저장소의 인기 referrer 응답은 HTTP 200, 목록 0건. 홈페이지 외부 유입은 **Unknown**입니다. |
| 사용자 Feedback Issue | 저장소의 열린·닫힌 이슈 전체 조회에서 사용자 피드백 **0건**. 운영 이슈 #1만 있으며 열린 상태, 댓글 2개였습니다. |
| 홈페이지 방문자·분석 이용자 | **Unknown**. 초기 로드 외부 요청 0건, 브라우저 스크립트 전부 같은 출처. 방문자 수집 태그 없이 현재 GitHub Traffic만으로 홈페이지 방문과 분석 이용을 측정할 수 없습니다. |
| 초기 외부 참여자 | **0명 확인, 미확보**. 이번 공개 브라우저 검사는 QA로만 기록합니다. |

[GitHub Traffic](https://github.com/dnfl1999/memediff/graphs/traffic) · [지표 정의](https://docs.github.com/en/rest/metrics/traffic) · [GitHub 이슈 전체](https://github.com/dnfl1999/memediff/issues?q=is%3Aissue) · [공개 홈페이지](https://dnfl1999.github.io/memediff/)

- [측정·검색 등록 안내](acquisition/SETUP.md) — Umami Hobby 설정, 운영자·QA 제외, Google·Bing 소유권 인증과 사이트맵 제출.
- [무료 등록처와 채널별 규칙](acquisition/CHANNELS.md) — 확인한 등록 경로와 자격, 비용·심사 여부, 사용자 직접 작업.
- [홍보 원고·공개 자료](acquisition/LAUNCH_KIT.md) — Product Hunt·DEV 원고, Show HN 작성 구성, 서비스 소개 이미지와 30초 사용 가이드.
- [사용자 모집과 주간 기록](acquisition/FIELD_LOG.md) — 바로 보낼 수 있는 참가 안내, 5명 모집 계획, 30일 목표·시작 실적과 복사할 주간 양식.

공개 홈페이지에서 기록 샘플과 비로그인 실제 GitHub 분석을 실행했습니다. 원본 커밋이 HTTP 200으로 열렸고 PNG와 JSON 내보내기가 완료됐습니다. 공개 Forks 인덱스는 HTTP 200, 유효 0개·만료 117개였고 v2.6 배포의 117개 연결 데이터와 검증 시각이 일치했습니다. 최종 확인한 Monitor 실행은 성공했습니다. 외부 장애 후속 관리는 운영 이슈 #1에서 이어갑니다. [검증한 원본 커밋](https://github.com/dnfl1999/memediff/commit/c4a74bfb0acf08b16d6a00c32428ce8246d3ed71) · [공개 인덱스](https://dnfl1999.github.io/memediff/data/forks-index.json) · [Monitor 실행](https://github.com/dnfl1999/memediff/actions/runs/45772883670) · [운영 이슈 #1](https://github.com/dnfl1999/memediff/issues/1)

## 출발점과 첫 사용 경험

v2.6 개편 전 조사에서는 저장소 Stars, Forks, Subscribers, Topics가 각각 0개였습니다. 개편으로 토픽 7개와 홈페이지의 첫 사용 경로를 적용했습니다. [GitHub Traffic의 범위](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)

| 제약 | v2.5 공개 화면에서 관찰한 내용 | v2.6 흐름 |
| --- | --- | --- |
| 첫 화면에서 목적 이해 | 슬로건과 CA 분석이 먼저 보였습니다. 홈 주요 동작 5개 중 3개가 저장 파일 도구였습니다. | 첫 문장에 GitHub 커밋과 릴리스를 확인하는 목적을 표시합니다. 파일 도구는 Saved Reports에 모았습니다. |
| GitHub 저장소 분석 시작 | PC·360px 모바일 모두 첫 화면에서 저장소 입력이 숨겨져 있었습니다. | 첫 화면에 주소 입력과 Analyze GitHub가 있습니다. 결과가 준비되면 키보드 포커스가 보고서 제목으로 이동합니다. |
| 입력값 없이 결과 확인 | 기존 데모는 공식 CA 조회를 실행했습니다. Forks 연결이 만료된 경우 시장정보는 볼 수 있었지만 자동 GitHub 보고서는 열리지 않았습니다. | Live GitHub Demo는 명시적 클릭으로 MemeDiff 저장소를 직접 조회합니다. Sample Report는 관측 시각과 수집 상태가 표시된 정적 사례를 엽니다. |
| 결과 활용 | 기본 흐름을 이해하기 전에 파일 종류를 선택하는 버튼이 노출됐습니다. | 사용법을 분석, 근거 확인, 다운로드·비교의 세 단계로 안내합니다. GitHub 검색과 토큰 기록 옵션은 접을 수 있습니다. |

개편 전후 공개 화면에서 입력 위치, 버튼 수, 첫 화면을 확인했습니다. 우선 검증할 사용자 과제는 URL을 붙여 첫 보고서를 보거나, 샘플에서 원본 근거를 찾고 PNG·JSON의 사용처를 설명하는 것입니다. 사용자 인터뷰 결과는 아직 없습니다. [개편 전 PC](qa/v26-before-desktop.png) · [개편 후 PC](qa/v26-after-desktop.png) · [개편 전 360px 모바일](qa/v26-before-mobile.png) · [개편 후 360px 모바일](qa/v26-after-mobile.png) · [공개 샘플](https://dnfl1999.github.io/memediff/#samples)

## 발견 가능성과 피드백

저장소 소개를 무료 GitHub 활동 분석 도구 중심으로 수정하고 `crypto-research`, `data-visualization`, `developer-activity`, `github`, `github-analytics`, `open-source`, `solana` 토픽을 적용했습니다. README 첫 부분의 분석·샘플 진입점과 홈페이지 title, 설명, Open Graph, 내부 링크를 맞췄습니다. 사이트맵은 기존 홈페이지 정규 URL을 사용합니다. 공개 Google 검색은 트래픽 확인 화면으로 연결돼 노출을 판정할 수 없었습니다. [GitHub 토픽](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics) · [측정·검색 등록 안내](acquisition/SETUP.md)

홈페이지 Feedback에서 의견 전용 GitHub Issues 양식을 엽니다. 유용했던 근거, 분석에서 막힌 단계, 필요한 결과, 오류 메시지를 받아 검토합니다. 공개 이슈에는 저장소와 재현 순서처럼 필요한 정보만 기록하고 개인정보를 지웁니다. Forks 상태는 운영 이슈 #1에서 관리합니다. [피드백 양식](https://github.com/dnfl1999/memediff/issues/new?template=feedback.md) · [운영 이슈 #1](https://github.com/dnfl1999/memediff/issues/1)

## 홈페이지 방문자 측정 후보

2026년 11월 26일 기준 공식 문서를 비교했습니다. 기존 홈페이지 주소에서 별도 계정이나 추적 연결을 적용하기 전 검토할 항목입니다.

| 후보 | 비용과 GitHub Pages | 개인정보와 기본 지표 | 분석·다운로드 이벤트, 재방문, QA 제외 |
| --- | --- | --- | --- |
| GitHub Traffic | 공개 저장소 기본 기능. 기존 GitHub 권한으로 조회합니다. | 최근 14일 저장소 조회·고유 조회자·클론. 홈페이지 페이지뷰는 제공하지 않습니다. | 홈페이지 이벤트·재방문 측정과 QA 제외 규칙은 제공하지 않습니다. [GitHub REST 지표](https://docs.github.com/en/rest/metrics/traffic) |
| Cloudflare Web Analytics | 무료. 프록시나 DNS 변경 없이 기존 GitHub Pages에 비컨을 수동 설치할 수 있습니다. | 쿠키 기반 식별을 사용하지 않는 페이지뷰·방문과 성능 집계입니다. 개인 수준 재방문은 판별할 수 없습니다. | 커스텀 이벤트는 제공되지 않습니다. 프록시를 쓰지 않는 이 사이트에서는 경로 규칙을 쓸 수 없으므로 QA 환경에서 비컨 자체를 제외하는 편이 안전합니다. [비프록시 설치](https://developers.cloudflare.com/web-analytics/get-started/) · [수집](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/) · [이벤트 FAQ](https://developers.cloudflare.com/web-analytics/faq/) · [규칙](https://developers.cloudflare.com/web-analytics/configuration-options/rules/) |
| Google Analytics 4 | 표준 GA4는 무료. GitHub Pages에 웹 스트림과 태그를 설정할 수 있습니다. | 표준 웹 설정의 퍼스트파티 쿠키로 사용자·세션과 페이지뷰를 구분합니다. 재방문은 브라우저 상태와 쿠키 제한의 영향을 받습니다. | 분석 시작·완료와 앱에서 생성하는 PNG·JSON에 커스텀 이벤트를 연결할 수 있습니다. 개발자 디버그 및 내부 IP 필터는 테스트 상태에서 확인한 뒤 적용합니다. [Google Analytics](https://marketingplatform.google.com/about/analytics/) · [쿠키](https://support.google.com/analytics/answer/11397207) · [재방문](https://support.google.com/analytics/answer/12253918) · [이벤트](https://developers.google.com/analytics/devguides/collection/ga4/events) · [필터](https://support.google.com/analytics/answer/13296761) |
| Umami | Cloud Hobby 무료, 한 사이트의 월 최대 10만 이벤트. 자체 호스팅은 별도 실행 환경과 데이터베이스가 필요합니다. GitHub Pages는 스크립트를 제공할 수 있습니다. | 쿠키 없이 페이지뷰와 세션을 집계합니다. 기본 익명 세션은 IP·브라우저 정보와 회전하는 솔트에 의존합니다. 반복 방문은 같은 식별 구간 안에서의 추정치입니다. | 커스텀 이벤트를 지원합니다. 테스트 브라우저는 추적 초기화 전에 제외하고 운영 호스트만 허용할 수 있습니다. [요금](https://umami.is/pricing) · [지표 정의](https://docs.umami.is/docs/metric-definitions) · [이벤트](https://docs.umami.is/docs/track-events) · [테스트 방문 제외](https://docs.umami.is/docs/exclude-my-own-visits) · [설정](https://docs.umami.is/docs/tracker-configuration) |

도입 전에는 저장소 Traffic, 실제 사용성 관찰, 의견 이슈를 각각 기록하기로 했습니다. 이벤트 측정 후보로 Umami Cloud Hobby를 선택했고, 운영 측정 코드의 배포 결과는 위 실행 기록에 있습니다.

승인 후 사용할 이벤트 정의, 초기 수집 제한과 테스트 방법은 [측정·검색 등록 안내](acquisition/SETUP.md)에 있습니다.

## 홍보 초안

영어권 개발자와 공개 근거를 확인하려는 사용자를 대상으로 작성했습니다. 각 초안은 직접 검토 후 해당 채널 규칙이 허용하는 곳에만 수동 게시할 수 있습니다.

### X 5개

1. Paste a public GitHub URL into MemeDiff to inspect commits and releases, open the evidence, and download PNG or JSON. Free, open source, and no login. https://dnfl1999.github.io/memediff/
2. A recorded Vite example in MemeDiff shows 127 commits and 14 observed releases in 30 days. The release collection reached its cap, and the report shows that limitation. https://dnfl1999.github.io/memediff/#sample-vite
3. What does a quiet report look like? GitHub’s Hello-World sample showed 0 commits and 0 public releases in its recorded 30-day window. See the timestamp and source links. https://dnfl1999.github.io/memediff/#sample-hello-world
4. MemeDiff’s own recorded example shows 6 commits in one 15-day window and 49 in the next. See the cutoff and download the evidence before drawing conclusions. https://dnfl1999.github.io/memediff/#sample-memediff
5. I’m building MemeDiff to make public GitHub evidence easier to use. Try a sample, then tell me where you got stuck or what you’d want from the report. https://dnfl1999.github.io/memediff/#feedback

### Telegram 2개

**For a developer community**

I’m working on MemeDiff, a free tool that turns public GitHub activity into a report you can share. Paste a public repo URL, inspect original commit and release links, then export PNG or JSON. The homepage also has recorded examples, including a Vite report that shows its release collection limit. If you try it, I’d like to hear whether you found the source evidence you needed. https://dnfl1999.github.io/memediff/

**For a research community**

For anyone checking a project’s development history, MemeDiff shows dated public GitHub observations so you can inspect the original records. A sample for MemeDiff itself compares 6 commits in one 15-day window with 49 in the next, and publishes the cutoff and source. You can open the examples without a live API query. https://dnfl1999.github.io/memediff/#samples

### Reddit 1개

**Title** — I built an open-source GitHub activity viewer with downloadable evidence. Where does the workflow still get in your way?

I maintain MemeDiff. It takes a public GitHub URL, shows the default-branch commits and public releases in a recorded window, and lets you inspect the source or save a PNG or JSON report. I wanted an easier way to get back to the evidence after saving a report.

The homepage has recorded examples covering an active repo, a quiet public example repository, and a project whose activity changed across two equal windows. The Vite example labels release collection as capped. You can try the samples before running a live query, and the code is open source.

If the community permits project feedback, I’d appreciate a specific usability check. Can you find an original commit or release, tell how current the observation is, and find a download without help? What took more clicks than expected? https://dnfl1999.github.io/memediff/ · https://github.com/dnfl1999/memediff

### GitHub 프로젝트 소개문

MemeDiff is a free, open-source GitHub activity analyzer. Paste a public repository URL to inspect observed commits, releases and original source links. Compare recorded observations, download PNG or JSON evidence, or start with a timestamped sample. A separate Solana CA analyzer shows market observations and the status of any verified repository association. https://dnfl1999.github.io/memediff/

## 다음 실행

Product Hunt 출시 당일 관측과 공개 후 24시간 결과를 기록하고, Hashnode에 기존 Vite 기술 글의 비공개 초안을 준비합니다. [주간 일정과 확인 기준](acquisition/FIELD_LOG.md)
