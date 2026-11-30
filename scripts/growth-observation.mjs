import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DAY, utcMillis } from '../src/core.js';
import { associationHealth, recordedRefreshFailure } from '../src/index-health.js';
import { githubReadStop, indexURL, repository, repoURL, runURL, validId } from './index-monitor-data.mjs';

const homepage = 'https://dnfl1999.github.io/memediff/';
const repoApi = `https://api.github.com/repos/${repository}`;
const discussion = 'https://github.com/orgs/community/discussions/214158?sort=new';
const listing = 'https://alternativeto.net/software/memediff/about/';
const seoulDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const observationSources = ['site', 'repo', 'feedback', 'community', 'alternativeTo', 'index', 'pages', 'productHunt', 'analytics'];
const unknown = reason => ({ state: 'unknown', reason });
const count = value => Number.isSafeInteger(value) && value >= 0;
const isoTime = value => Number.isFinite(utcMillis(value));

export async function observeGrowth({ now = Date.now(), fetcher = fetch, githubToken } = {}) {
  let githubStop;
  async function read(url, parse) {
    const origin = new URL(url).origin;
    const api = origin === 'https://api.github.com';
    const github = api || origin === 'https://github.com';
    if (github && githubStop) return unknown(`GitHub reads paused after ${githubStop}`);
    const headers = { Accept: api ? 'application/vnd.github+json' : 'text/html, application/json' };
    if (api && githubToken) headers.Authorization = `Bearer ${githubToken}`;
    let response;
    try {
      response = await fetcher(url, { headers, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(12000) });
    } catch (error) {
      return unknown(error?.name === 'TimeoutError' ? 'timeout' : 'network or redirect error');
    }
    if (github) githubStop = githubReadStop(response);
    if (!response.ok) return unknown(`HTTP ${response.status}`);
    try {
      return { state: 'observed', ...await parse(response) };
    } catch {
      return unknown('unexpected response');
    }
  }

  const [site, repo, feedback, community, alternativeTo, index, pages] = [
    await read(homepage, async response => {
      const html = await response.text();
      if (!/<title>[^<]*MemeDiff/i.test(html)) throw new Error('Missing site title');
      return {
        directAnalysis: html.includes('id="repo"') && html.includes('id="analyze"'),
        sampleReports: html.includes('id="samples"'),
        googleTag: html.includes('name="google-site-verification"'),
        bingTag: html.includes('name="msvalidate.01"')
      };
    }),
    await read(repoApi, async response => {
      const { full_name, default_branch, stargazers_count, forks_count } = await response.json();
      if (full_name !== repository || default_branch !== 'main' || !count(stargazers_count) || !count(forks_count)) {
        throw new Error('Invalid repository metrics');
      }
      return { stars: stargazers_count, forks: forks_count };
    }),
    await read(`${repoApi}/issues?state=all&sort=updated&per_page=50`, async response => {
      const issues = await response.json();
      if (!Array.isArray(issues) || !issues.every(issue => validId(issue.number) && typeof issue.title === 'string')) {
        throw new Error('Invalid issue list');
      }
      return {
        complete: !/rel="next"/.test(response.headers.get('link') ?? ''),
        feedbackIssues: issues.filter(issue => !issue.pull_request && /^\[feedback\]/i.test(issue.title)).map(issue => issue.number),
        operationsIssue: issues.find(issue => issue.number === 1)?.state ?? null
      };
    }),
    await read(discussion, async response => {
      const html = await response.text();
      if (!html.includes('Feedback on comparing GitHub repository activity across different time periods')) {
        throw new Error('Unexpected discussion');
      }
      const commentIds = [...new Set([...html.matchAll(/id="discussioncomment-(\d+)"/g)].map(match => match[1]))];
      if (!commentIds.length) throw new Error('Discussion comments not rendered');
      return { visibleComments: commentIds.length, commentIds };
    }),
    await read(listing, async response => {
      const html = await response.text();
      if (!/<title>[^<]*MemeDiff/i.test(html) || !html.includes(homepage)) throw new Error('Unexpected product listing');
      return { listed: true };
    }),
    await read(indexURL, async response => {
      const published = await response.json();
      if (published?.schema !== 2 || !isoTime(published.checkedAt) || utcMillis(published.checkedAt) > now || !Array.isArray(published.entries)) {
        throw new Error('Invalid deployed index');
      }
      const states = { fresh: 0, expiring: 0, expired: 0, invalid: 0 };
      for (const entry of published.entries) {
        let state;
        try { state = associationHealth(entry.mint, published, now).state; } catch { state = 'invalid'; }
        states[Object.hasOwn(states, state) ? state : 'invalid']++;
      }
      return { checkedAt: published.checkedAt, entries: published.entries.length, ...states, retainedFailure: recordedRefreshFailure(published, now) };
    }),
    await read(`${repoApi}/actions/workflows/pages.yml/runs?branch=main&per_page=1`, async response => {
      const run = (await response.json()).workflow_runs?.[0];
      if (!validId(run?.id) || !isoTime(run.created_at) || typeof run.status !== 'string') throw new Error('Invalid Pages run');
      return { status: run.status, conclusion: run.conclusion, startedAt: run.created_at, url: runURL(run.id) };
    })
  ];
  return {
    repository, observedAt: new Date(now).toISOString(), site, repo, feedback, community, alternativeTo, index, pages,
    productHunt: unknown('requires confirmation on the official launch page'),
    analytics: unknown('requires the MemeDiff Umami dashboard')
  };
}

const value = (source, render) => source.state === 'observed' ? render(source) : `Unknown (${source.reason})`;
const present = result => result ? '확인' : '미표시';
const measuredCount = measurement => measurement == null ? 'Unknown' : `${measurement}건`;

function dailySummary(data) {
  const { site, repo, feedback, community, alternativeTo, index, pages, productHunt, analytics } = data;
  return [
    '## MemeDiff 공개 운영 점검', '', `관측 시각 ${data.observedAt}`, '',
    `- 공개 홈 GitHub 분석 ${value(site, row => `${present(row.directAnalysis)}, 샘플 ${present(row.sampleReports)}`)}. [홈페이지](${homepage})`,
    `- GitHub Star·Fork ${value(repo, row => `${row.stars}·${row.forks}`)}. [저장소](${repoURL})`,
    `- 저장소 피드백 ${value(feedback, row => `${row.feedbackIssues.length}건${row.complete ? '' : ' (조회 범위 내)'}`)}, 운영 이슈 ${feedback.operationsIssue ?? 'Unknown'}. [이슈](${repoURL}/issues)`,
    `- GitHub Community 공개 화면의 댓글 ${value(community, row => `${row.visibleComments}건`)}. [게시글](${discussion})`,
    `- AlternativeTo ${value(alternativeTo, () => '공개 등록 확인')}. [공개 페이지](${listing})`,
    `- Forks 인덱스 ${value(index, row => `${row.entries}건, 유효 ${row.fresh + row.expiring}건, 만료 ${row.expired}건, 검증 불가 ${row.invalid}건`)}. [인덱스](${indexURL})`,
    ...(index.retainedFailure ? [`- 공개 인덱스의 갱신 기록 ${index.retainedFailure.reason}. [기존 기록 재사용](${index.retainedFailure.url})`] : []),
    `- 최근 Pages 실행 ${value(pages, row => row.conclusion ?? row.status)}. [실행 기록](${pages.url ?? `${repoURL}/actions/workflows/pages.yml`})`,
    `- Product Hunt ${value(productHunt)}, Umami ${value(analytics)}.`
  ].join('\n');
}

export function summarizeGrowthWeek(observations, now = Date.now()) {
  const windowDays = new Set(Array.from({ length: 7 }, (_, offset) => seoulDay.format(now - offset * DAY)));
  const days = new Map();
  for (const row of observations) {
    const time = utcMillis(row?.observedAt);
    if (row?.repository !== repository || !Number.isFinite(time) || time > now) continue;
    if (!observationSources.every(key => row[key]?.state === 'unknown' || row[key]?.state === 'observed')) continue;
    const day = seoulDay.format(time);
    if (!windowDays.has(day)) continue;
    if (!days.has(day) || time > utcMillis(days.get(day).observedAt)) days.set(day, row);
  }
  const daily = [...days.values()].sort((a, b) => utcMillis(a.observedAt) - utcMillis(b.observedAt));
  const repoDays = daily.filter(day => day.repo?.state === 'observed' && count(day.repo.stars) && count(day.repo.forks));
  const start = repoDays[0]?.repo, end = repoDays.at(-1)?.repo;
  const feedbackDays = daily.filter(day => day.feedback.complete === true && Array.isArray(day.feedback.feedbackIssues));
  const communityDays = daily.filter(day => Array.isArray(day.community.commentIds));
  const newIds = (rows, select) => {
    if (rows.length < 2) return null;
    const first = new Set(select(rows[0]));
    return select(rows.at(-1)).filter(id => !first.has(id));
  };
  return {
    days: daily.length,
    homepageObserved: daily.filter(day => day.site?.state === 'observed').length,
    directAnalysisAvailable: daily.filter(day => day.site?.state === 'observed' && day.site.directAnalysis === true).length,
    stars: repoDays.length > 1 ? end.stars - start.stars : null,
    forks: repoDays.length > 1 ? end.forks - start.forks : null,
    feedbackAdded: newIds(feedbackDays, row => row.feedback.feedbackIssues),
    commentsAdded: newIds(communityDays, row => row.community.commentIds),
    latest: daily.at(-1) ?? null
  };
}

async function run(mode, path) {
  let summary;
  if (mode === 'daily') {
    const observation = await observeGrowth({ githubToken: process.env.GH_TOKEN });
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(observation, null, 2)}\n`);
    summary = dailySummary(observation);
  } else if (mode === 'weekly') {
    const runs = await readdir(path, { withFileTypes: true });
    const observations = [];
    let unavailable = 0;
    for (const folder of runs.filter(entry => entry.isDirectory())) {
      try { observations.push(JSON.parse(await readFile(resolve(path, folder.name, 'observation.json'), 'utf8'))); }
      catch { unavailable++; }
    }
    if (unavailable) console.warn(`${unavailable} daily artifacts were missing or unreadable.`);
    const week = summarizeGrowthWeek(observations);
    const latestSite = week.latest?.site;
    let priority = '출시 전후 실제 사용 지표와 공개 피드백 확인';
    if (week.feedbackAdded?.length || week.commentsAdded?.length) priority = '새 피드백의 사용 단계와 장애 여부 검토';
    if (latestSite && !(latestSite.state === 'observed' && latestSite.directAnalysis)) priority = '공개 홈페이지와 GitHub 분석 진입점 재확인';
    summary = [
      '## MemeDiff 최근 7일 공개 운영 점검', '', `일별 관측 ${week.days}/7일`, '',
      `- 홈페이지 확인 ${week.homepageObserved}일, GitHub 분석 진입점 확인 ${week.directAnalysisAvailable}일. [홈페이지](${homepage})`,
      `- 공개 Star·Fork 증감 ${week.stars ?? 'Unknown'}·${week.forks ?? 'Unknown'}. [저장소](${repoURL})`,
      `- 새로 관측된 피드백 이슈 ${measuredCount(week.feedbackAdded?.length)}. [이슈](${repoURL}/issues)`,
      `- 새로 관측된 Community 댓글 ${measuredCount(week.commentsAdded?.length)}. [게시글](${discussion})`,
      '- 외부 방문자·유입·분석·다운로드 집계는 Umami 확인이 필요합니다.',
      `- 다음 점검 우선순위는 ${priority}입니다.`,
      week.latest ? '\n' + dailySummary(week.latest) : '- 비교에 사용할 공개 일별 기록을 기다리는 중입니다.'
    ].join('\n');
  } else {
    throw new Error('Use daily with an output JSON path or weekly with a daily artifact directory.');
  }
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , mode = 'daily', path = 'qa-results/growth/observation.json'] = process.argv;
  await run(mode, path);
}
