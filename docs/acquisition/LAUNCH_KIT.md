# MemeDiff 홍보 자료

로고·소개 이미지·30초 가이드는 작업 폴더의 `docs/acquisition/media/`에 있습니다.

| 자료 | 사용처 |
| --- | --- |
| `memediff-intro.png` | Product Hunt 1270×760 갤러리, DEV·X 첨부. 실제 v2.6 모바일과 MemeDiff의 기록 보고서를 사용했습니다. |
| `memediff-logo-240.png` · `memediff-logo-400.png` | Product Hunt 로고와 디렉터리용 정사각형 아이콘. 기존 MemeDiff 로고를 사용했습니다. |
| `memediff-30s-guide.mp4` | 영어 화면 설명이 있는 무음 1280×720 영상. 기존 공개 사이트와 실제 GitHub 응답으로 촬영했습니다. |
| `memediff-30s-guide.gif` | 같은 안내 영상을 Product Hunt 갤러리 규격인 1270×760으로 변환했습니다. |
| [MemeDiff 분석 PNG](https://dnfl1999.github.io/memediff/assets/examples/dnfl1999-memediff.png) · [Vite 분석 PNG](https://dnfl1999.github.io/memediff/assets/examples/vitejs-vite.png) · [Hello-World 분석 PNG](https://dnfl1999.github.io/memediff/assets/examples/octocat-hello-world.png) | 실제 분석 결과 첨부. 이미지의 `Observed at`을 보존합니다. |
| [기록된 사례와 JSON](../examples/README.md) | 관측 시각, 데이터 범위, PNG와 JSON을 대조할 수 있습니다. |

소개 이미지 대체 텍스트는 “MemeDiff mobile GitHub analysis form beside a recorded MemeDiff report showing 55 commits and 0 public releases.”입니다. 홈페이지 대표 주소는 `https://dnfl1999.github.io/memediff/`입니다. 글과 이미지는 검토·승인 후 채널별로 사용합니다.

영문 [전문 보고서 견본](../examples/memediff-development-intelligence-report.html)은 기존 공개 보관본으로 만든 무료 설명 자료입니다. HTML 파일은 로컬 검토본입니다. 공개 게시 전에는 검증된 공개 샘플 링크와 아래 문구를 사용합니다.

> See how to read three recorded GitHub observations. Vite’s public release count is a lower bound, Hello-World has a complete zero-activity window, and MemeDiff’s observations illustrate how commit activity varies across periods.

## Product Hunt 원고

**Name** — MemeDiff

**Tagline** — Inspect public GitHub activity and export the evidence

**홈페이지와 가격** — [MemeDiff](https://dnfl1999.github.io/memediff/) · `Free`

**공개 대상** — Product Hunt에서 개발 도구와 오픈소스 프로젝트를 찾는 이용자입니다. `Developer Tools`와 `Open Source` 태그는 편집기에서 확인합니다.

**Description**

> Paste a public GitHub repository URL to see observed commits and releases, open the original evidence, and save a PNG or JSON report. Start with a dated sample or run a live query. MemeDiff is free and open source, and the analyzer works without a login or wallet.

**Maker comment**

> I maintain MemeDiff, a small tool for checking what happened in a public repository and keeping the evidence with the report. You can start with a recorded case or paste a GitHub URL. The Vite example shows how the tool handles partial collection. It recorded 127 commits and at least 14 public releases in its 30-day window, with the release scan capped. If you try it, I’d like to know which evidence link or download you looked for first, and whether you found it.

240px 로고, 갤러리 PNG와 30초 GIF를 출시 검토 자료로 준비했습니다. 사용자가 12월 1일 무료 출시를 예약했으며 실제 공개 및 공식 URL은 실행 기록에서 확인합니다. [출시 기록](../USER_ACQUISITION.md#product-hunt-출시-링크와-홈페이지-배지) · [제출 규격](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page)

## Product Hunt 출시 당일 공지

Product Hunt에서 MemeDiff의 실제 공개를 확인한 뒤 사용할 X 공지입니다. 글 끝에는 검증된 공식 출시 URL을 붙입니다. 사용자 계정과 문안의 게시 승인 대기 상태입니다.

> MemeDiff is live on Product Hunt. Try it with a public GitHub repo, follow an original commit link, and export the report. What piece of evidence was hardest to find?

## 추가 무료 채널 원고

### GitHub Community Show & Tell

이 원고는 초기 검토 자료입니다. 사용자가 제출한 Programming Help 기술 피드백 글은 [기존 게시글 확인 기록](../USER_ACQUISITION.md#github-community-댓글과-피드백)에서 추적합니다.

**Title** — MemeDiff keeps original GitHub links in a public activity report

> I maintain MemeDiff, a free, MIT-licensed tool for reviewing public GitHub activity. It shows observed commits and releases, links back to GitHub, and exports a PNG or JSON report.
>
> I’m testing whether the first report makes its evidence easy to find. Open the [dated Vite sample](https://dnfl1999.github.io/memediff/#sample-vite), follow an original commit link, then find the report download. Which step took the most effort? The [source is on GitHub](https://github.com/dnfl1999/memediff) if you want to see how the report is built.

### Hashnode 기술 글

**Title** — How to read a GitHub activity report when the release scan hits its limit

**Subtitle** — A dated Vite example with 127 commits, 14 observed releases, and a way to verify the source.

**편집기 설정** — Hashnode Free 블로그의 Markdown 편집기에 아래 본문을 사용합니다. 태그 후보는 GitHub, Open Source, Developer Tools입니다. 표지에는 기록된 Vite 보고서 PNG를 사용합니다. 대체 텍스트는 “MemeDiff report for Vite showing 127 commits and 14 observed releases”입니다. [Vite 보고서 이미지](../../assets/examples/vitejs-vite.png)

#### 본문

When I revisit a GitHub activity report, I start with the branch, the time window, and the observation timestamp. Those three details tell me what the report covers and when it was collected.

The recorded Vite example in MemeDiff contains 127 commits on `main` and 14 observed public releases. The 30-day window runs from `2026-10-27T06:38:20.845Z` to `2026-11-26T06:38:20.845Z`. Release collection reached the 500-record scan cap, so 14 is a lower bound for public releases in that window. [Dated Vite example](https://dnfl1999.github.io/memediff/#sample-vite) · [Saved JSON](https://dnfl1999.github.io/memediff/assets/examples/vitejs-vite.json)

You can check one record yourself from the saved report.

1. Open the dated Vite example and select **Download JSON**.
2. Check `branch`, `since`, and `fetchedAt` for the branch and observation window. `coverage.releases` is `false`, and `coverage.maxReleases` records the cap.
3. Open a `url` from the `commits` array and match the `sha` to the original GitHub commit.

Keep the observation window and source links with the JSON if you plan to compare it with a later snapshot. What information would help you audit a report for your own repository? [Try MemeDiff](https://dnfl1999.github.io/memediff/) · [MIT-licensed source](https://github.com/dnfl1999/memediff)

편집기에 옮긴 뒤 비공개 초안으로 저장하고, 미리보기에서 두 사례 링크와 커밋 대조 순서를 확인합니다. [채널별 게시 조건](CHANNELS.md#11월-27일-추가-확인한-무료-홍보-채널)

## Show HN 소개 구성안

HN의 게시 지침은 작성자가 직접 쓴 글을 요구합니다. 아래는 작성에 사용할 확인된 사실과 구성입니다. 제목이나 문장을 게시자가 자기 말로 작성합니다. [Show HN 규칙](https://news.ycombinator.com/showhn.html) · [HN 문구 지침](https://news.ycombinator.com/newsguidelines.html)

1. **제목 요소** — `Show HN` 접두어, MemeDiff, 공개 GitHub 근거를 볼 수 있는 도구라는 사실.
2. **개발 동기** — 유지보수자가 언제 원본 커밋·릴리스 링크를 다시 찾기 어려웠는지 실제 본인 경험 한 가지.
3. **직접 실행** — 정규 URL. 방문자는 계정 없이 공개 GitHub 저장소 분석 또는 기록 샘플을 열 수 있음.
4. **설계 사실** — 브라우저에서 공개 GitHub API 조회. 기본 브랜치 커밋과 공개 릴리스, 관측 UTC 창. PNG와 근거 링크가 든 JSON.
5. **제약과 토론 주제** — Vite 릴리스 수집 제한을 표시한 이유. 커밋 수 해석, 어떤 근거가 더 필요했는지 게시자의 기술 질문.

실제 게시 전에 본인 계정의 제출 가능 여부를 확인하고, 외부에서 업보트나 댓글을 요청하지 않습니다. [현재 Show HN 제한](https://news.ycombinator.com/showlim) · [제출 화면](https://news.ycombinator.com/submit)

## DEV Community `#showdev` 원고

**Title** — Keeping the original evidence in a public GitHub activity report

> A commit count tells me where to start looking. When I return to a report later, I want the original SHA, the observation time, and the limits of the collection. I maintain MemeDiff, a small open-source browser tool that keeps those pieces together.
>
> Paste a public GitHub repository URL and choose **Analyze GitHub**. Open **Recent commits** to inspect an original GitHub commit. A PNG is useful when sharing a snapshot, and the JSON keeps the source URLs and collection details.
>
> The dated Vite sample illustrates why coverage matters. During its recorded 30-day window, it observed 127 commits and at least 14 public releases. The release scan reached its limit, so the report shows the count with a plus sign. MemeDiff’s own sample shows 6 commits and 49 commits across two consecutive 15-day windows. Those numbers describe what the reports observed in those windows.
>
> [Try the recorded examples](https://dnfl1999.github.io/memediff/#samples), [run a public repository](https://dnfl1999.github.io/memediff/), or [read the MIT-licensed source](https://github.com/dnfl1999/memediff). When you audit a repository, which piece of evidence do you usually open first?

게시자는 본인 작업 경험에 맞게 첫 문단을 검토하고 커버 PNG를 선택합니다. `showdev`, `opensource`, `github` 태그를 고려하고 편집기의 AI 도움 공개 기능을 적용합니다. [DEV 태그 규칙](https://dev.to/t/showdev) · [AI 공개 기능](https://dev.to/devteam/introducing-ai-disclosure-on-dev-tools-for-nuance-clarity-and-better-feeds-34mk)

## 디렉터리용 간단한 설명

**AlternativeTo / GitHub 목록**

> MemeDiff is a free, MIT-licensed web app for inspecting public GitHub repository activity. Paste a repository URL to see observed commits, releases and source links, and export the report as PNG or JSON. Dated examples are available without a live API request. The app also has a separate Solana token information view.

AlternativeTo의 무료 공개 등록이 확인됐습니다. 등록 자료는 로컬 `memediff-logo-400.png`와 [v2.6 실제 화면](../qa/v26-after-desktop.png)입니다. [공개 등록 페이지](https://alternativeto.net/software/memediff/about/) · [공식 홈페이지](https://dnfl1999.github.io/memediff/) · [공개 소스](https://github.com/dnfl1999/memediff)

**Solana 도구 제출이 적합한 경우**

> MemeDiff is a free, open-source research utility with a separate Solana token information view. Paste a public Solana token address to view available market observations and the status of any recorded repository association. You can independently enter a public GitHub repository URL to inspect its commits and releases and save the observation as PNG or JSON. The public website works in a browser without a wallet or user account.

플랫폼 `Web`, 라이선스 `MIT`, 비용 `Free`, 코드 `https://github.com/dnfl1999/memediff`, 사용 `https://dnfl1999.github.io/memediff/`를 사용합니다. Alchemy에 제출할 때는 사용자 본인의 실제 X URL과 공개 400px PNG URL을 추가로 준비합니다.

## 30초 사용 가이드 자막

| 시간 | 화면과 행동 |
| --- | --- |
| 00–06초 | 홈페이지에서 **Try Sample Report**를 선택하고 저장된 보고서의 관측 시각을 봅니다. |
| 06–12초 | 첫 화면에 `https://github.com/dnfl1999/memediff`를 넣고 **Analyze GitHub**를 선택합니다. |
| 12–18초 | **Recent commits**에서 한 항목을 열어 GitHub 원본 커밋을 확인합니다. |
| 18–24초 | 보고서 위의 **PNG Receipt** 또는 **JSON**을 선택합니다. |
| 24–30초 | 내려받은 기록을 보관합니다. PNG에는 관측 시각이 표시되고, JSON에는 전체 수집 근거가 들어갑니다. |

이 안내 시간은 영상 길이입니다. 실제 API 조회 시간은 연결 및 GitHub 요청 한도에 따라 달라집니다. 영어 영상과 별도로 이 글을 한국어 안내로 사용할 수 있습니다.
