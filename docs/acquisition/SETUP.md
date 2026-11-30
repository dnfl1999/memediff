# 방문자 측정과 검색 등록

프로젝트 주소는 `https://dnfl1999.github.io/memediff/`입니다. 2026년 11월 26일 Umami 연결과 Google·Bing 소유권 확인 태그를 배포했습니다. [Umami 배포](https://github.com/dnfl1999/memediff/actions/runs/45782591849) · [Google 태그 배포](https://github.com/dnfl1999/memediff/actions/runs/45785778139) · [Bing 태그 배포](https://github.com/dnfl1999/memediff/actions/runs/45790623634)

## Umami Cloud Hobby

Hobby는 월 **0달러**, 웹사이트 **1개**, 월 최대 **10만 이벤트**, 분석 데이터 **6개월 보관**입니다. 페이지뷰와 이벤트는 각각 1건이고, 추가로 저장하는 이벤트 속성도 사용량에 포함됩니다. 제출 화면에서 Hobby를 선택하고 Usage에서 한도를 확인합니다. 유료 체험은 종료 후 과금되는 상품이므로 선택하지 않습니다. 초과 시점에 Hobby가 데이터를 어떻게 처리하는지는 공개 요금표의 Hobby 항목에 따로 명시되어 있지 않습니다. 한도에 가까워지면 측정을 중지하고 확인합니다. [요금 및 사용량](https://umami.is/pricing) · [Cloud FAQ](https://docs.umami.is/docs/cloud/faq)

### 출시 지표 확인

1. Umami의 **Websites → MemeDiff → View**에서 대시보드 시간대와 표시된 집계 기간을 확인합니다. [Umami 필터 안내](https://docs.umami.is/docs/filters)
2. 비교할 기간을 선택하고 **Match All**에서 `Path is /memediff/`와 `Tag is production`을 적용합니다. **Overview**에서 방문자·방문·페이지뷰와 유입 경로를, **Events**에서 이벤트 수와 `format`별 다운로드 요청을 확인합니다. [출시 전후 비교](../USER_ACQUISITION.md#출시-전후-24시간-비교)
3. 운영자가 제품 화면을 점검할 때는 Analytics opt-out 또는 `?analytics=off`를 사용합니다. 새 브라우저 프로필과 사이트 데이터 초기화 후에는 제외 상태를 다시 확인합니다. [운영자 방문 제외](https://docs.umami.is/docs/exclude-my-own-visits)

### v2.6.0 운영 수집 범위

MemeDiff는 `/memediff/` 운영 경로에서 `production` 태그와 고정 페이지 경로로 이벤트를 전송합니다. 유입은 허용된 HTTPS 출처의 호스트만 기록합니다. [운영 수집 코드](../../src/analytics.js)

| 측정값 | 기록할 데이터 |
| --- | --- |
| 페이지뷰·방문자 | 홈의 페이지뷰와 익명 방문자 추정치를 분리합니다. 유입은 허용된 외부 referrer의 출처에서 집계합니다. 앱이 referrer를 보내지 않는 채널은 `Direct/Unknown`으로 둡니다. |
| `sample_open` | 홈의 샘플 앵커로 진입하거나 홈에 표시된 샘플 링크를 직접 눌렀을 때 기록합니다. 개발 브랜치에서는 홈의 사례 링크 클릭도 같은 범주로 검증합니다. |
| `analysis_start`, `analysis_success`, `analysis_failure` | GitHub 또는 Solana 분석의 시작·성공·실패 이벤트입니다. 대시보드에서 이벤트 수와 완료 이용자의 익명 추정치를 구분합니다. |
| `report_download_requested` | PNG나 JSON 다운로드를 요청하기 시작한 시점. 형식은 고정 값 `png` 또는 `json`이며 파일 저장 성공 여부는 별도입니다. |

QA에서는 수집 요청을 가로채 전송 직전의 고정 경로·이벤트 이름·허용 속성을 검증합니다. 집계 기록에는 확인 시각, 기간, 시간대, 필터와 운영자·QA 제외 확인 여부를 함께 남깁니다. [이벤트 정의](https://docs.umami.is/docs/track-events)

홈페이지에 도착하면 허용된 외부 출처를 도메인으로 집계합니다. 개발 브랜치의 공유 링크에서 시작한 분석과 Watchlist 재분석은 기존 GitHub 분석 이벤트에 포함됩니다. 현재 데이터로는 진입점을 구별할 수 없습니다. 사례 페이지 자체의 방문·홈으로 이동, 프로젝트 비교의 별도 이용, Hashnode 출처를 추가하려면 범위 승인이 필요합니다. referrer를 제공하지 않는 브라우저에서는 출처를 미확인으로 둡니다.

Umami의 웹 태그는 쿠키를 쓰지 않습니다. 기본 수집 항목에는 페이지·referrer, 브라우저·OS·기기, 언어·화면 크기, 대략적 위치가 있습니다. 방문자 추정은 사이트 ID·IP·브라우저 정보·회전 솔트로 만든 세션 식별자에 기반합니다. 원본 IP는 표준 세션 레코드의 필드로 저장되지 않지만 전송·위치 계산 과정에서 처리되고 운영·보안 로그에 남을 수 있습니다. 공유 네트워크나 브라우저 변경, 월 단위 기본 솔트 회전, 차단 도구 때문에 방문자·반복 이용 지표는 추정치입니다. 재방문 5명 목표에는 동의한 참여자의 두 번째 실제 사용을 따로 확인합니다. [수집 항목 및 세션 정의](https://docs.umami.is/docs/metric-definitions) · [Cloud 개인정보 처리 및 DPA](https://umami.is/privacy)

## 검색 상태 확인

아래 공개 검색과 URL 응답은 11월 26일 관측입니다. 소유권 태그 배포 이후의 사이트맵 처리와 실제 색인 상태는 각 서비스 대시보드에서 확인합니다.

| 검사 | 관측 |
| --- | --- |
| Google 공개 검색 | `site:dnfl1999.github.io/memediff/`와 `"MemeDiff" "dnfl1999.github.io/memediff"`를 비로그인 상태에서 확인했습니다. 두 요청 모두 Google의 트래픽 확인 화면이 반환돼 공개 노출은 **Unknown**입니다. URL 검사는 속성 확인 후 가능합니다. |
| 홈페이지 | HTTP 200, `robots` 메타 `index,follow`, HTTP `X-Robots-Tag` 없음. canonical은 `https://dnfl1999.github.io/memediff/`입니다. |
| 사이트맵 | HTTP 200, 정규 URL 한 개를 포함합니다. 제출할 주소는 `https://dnfl1999.github.io/memediff/sitemap.xml`입니다. |
| robots.txt | `/memediff/robots.txt`는 HTTP 200이며 `Allow: /`와 사이트맵 주소가 있습니다. 호스트 루트 `/robots.txt`는 HTTP 404입니다. 크롤러 규칙 파일은 호스트 루트에서 읽으므로 프로젝트 경로 파일을 근거로 제출 여부를 판단하지 않습니다. |

[공개 홈페이지](https://dnfl1999.github.io/memediff/) · [사이트맵](https://dnfl1999.github.io/memediff/sitemap.xml) · [프로젝트 robots.txt](https://dnfl1999.github.io/memediff/robots.txt) · [Google `site:` 결과 해석](https://developers.google.com/search/docs/monitor-debug/search-operators/all-search-site) · [robots.txt 위치](https://developers.google.com/search/docs/crawling-indexing/robots/intro)

### Google Search Console

1. 소유자가 Google 계정으로 로그인해 **속성 추가 → URL 접두어**에 `https://dnfl1999.github.io/memediff/`를 입력합니다. 후행 `/`까지 유지합니다. [Search Console](https://search.google.com/search-console/about) · [속성 추가](https://support.google.com/webmasters/answer/34592)
2. 소유권 확인에서 **HTML 태그**를 선택합니다. 발급된 `google-site-verification` 메타 태그를 복사해 배포할 수 있도록 전달합니다. 홈페이지 원본 `<head>`에 추가하고, 배포 후 공개 페이지 소스에서 태그를 확인합니다. HTML 파일을 선택하면 발급된 파일이 프로젝트 주소 바로 아래에서 HTTP 200으로 열리도록 배포에 포함해야 합니다. DNS 변경은 필요하지 않습니다. [소유권 확인](https://support.google.com/webmasters/answer/9008080)
3. 사용자가 **확인**을 누르고 **Sitemaps**에서 `sitemap.xml`을 제출합니다. **URL 검사**에 정규 홈페이지를 입력해 실제 색인 상태를 기록합니다. 필요하면 라이브 테스트 후 색인 생성을 한 번 요청합니다. 제출 상태와 실제 색인 상태는 각각 기록합니다. [사이트맵 보고서](https://support.google.com/webmasters/answer/7451001) · [URL 검사](https://support.google.com/webmasters/answer/9012289)

### Bing Webmaster Tools

1. 계정 소유자가 로그인해 **Add a site**로 같은 전체 URL을 추가합니다. [Bing Webmaster Tools](https://www.bing.com/webmasters/) · [사이트 추가](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)
2. **Meta tag authentication**을 선택하면 `msvalidate.01` 태그를 홈페이지 `<head>`에 추가해 배포합니다. XML 인증을 고르면 `BingSiteAuth.xml`이 프로젝트 주소 바로 아래에서 제공되어야 합니다. Google 속성 자동 가져오기도 가능하며, 이 방법은 Bing에 Search Console 접근을 허용하는 선택입니다. [인증 옵션](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)
3. 사용자가 **Verify**를 완료하고 **Sitemaps → Submit sitemap**에 전체 `https://dnfl1999.github.io/memediff/sitemap.xml` 주소를 제출합니다. 사이트맵 처리와 URL 색인 상태를 주간 기록에 적습니다. [Bing 사이트맵](https://www.bing.com/webmasters/help/Sitemaps-3b5cf6ed)
