import assert from 'node:assert/strict';
import test from 'node:test';
import { compareProjects, latestObservedRelease } from '../src/project-comparison.js';
import { DAY } from '../src/core.js';
import { fetchReport } from '../src/github.js';

const now = Date.parse('2026-11-30T03:15:00.375Z');

test('latest observed release uses each exact UTC cutoff without mutating the collection', () => {
  const date = offset => new Date(now + offset).toISOString();
  const row = (offset, name) => Object.freeze({ name, date: date(offset), prerelease: false,
    url: 'https://github.com/fixture/project/releases/tag/' + name });
  const week = row(-7 * DAY, 'week');
  const month = row(-30 * DAY, 'month');
  const report = { repo: 'fixture/project', fetchedAt: date(0), releases: Object.freeze([
    row(1, 'future'), month, week, row(-7 * DAY - 1, 'older'), { ...week, date: '2026-11-31T03:15:00Z' }
  ]) };
  assert.deepEqual(latestObservedRelease(report, 7), { name: 'week', url: week.url, publishedAt: week.date, prerelease: false });
  assert.equal(latestObservedRelease(report, 30).name, 'week');
  assert.equal(latestObservedRelease({ ...report, releases: [month] }, 7), null);
  assert.equal(latestObservedRelease({ ...report, releases: [month] }, 30).name, 'month');
  assert.equal(latestObservedRelease({ ...report, releases: [row(-30 * DAY - 1, 'outside')] }, 30), null);
  assert.equal(latestObservedRelease({ ...report, releases: [week, row(0, 'now')] }, 7).name, 'now');
});

test('release evidence keeps the newest title and only links to that repository’s GitHub tag', () => {
  const tag = 'https://github.com/Fixture/Project/releases/tag/series%2Fv1';
  const release = { name: 'Preview', date: new Date(now).toISOString(), prerelease: true };
  const result = url => latestObservedRelease({
    repo: 'fixture/project', fetchedAt: release.date,
    releases: [{ ...release, name: 'Earlier', date: new Date(now - 1000).toISOString(), url: tag }, { ...release, url }]
  }, 7);
  assert.deepEqual(result(tag), { name: 'Preview', publishedAt: release.date, prerelease: true, url: tag });
  const withUser = new URL(tag);
  withUser.username = 'fixture';
  for (const url of [null, tag.replace('Project', 'Other'), tag.replace('github.com', 'github.com.example.org'),
    tag.replace('https:', 'http:'), withUser.href, tag + '?q=1', tag + '#notes',
    tag.replace('releases/tag/series%2Fv1', 'issues/1'), tag.replace('tag/series%2Fv1', 'latest'),
    tag.replace('series%2Fv1', ''), tag + 'x'.repeat(2050)]) {
    assert.deepEqual(result(url), { name: 'Preview', publishedAt: release.date, prerelease: true, url: null });
  }
});

test('release metrics and the comparison agree at the seven-day boundary after filtering drafts and future rows', async () => {
  const release = (id, at) => ({ id, tag_name: 'v' + id, published_at: new Date(at).toISOString(),
    html_url: 'https://github.com/fixture/a/releases/tag/v' + id });
  const newest = { ...release(2, now - 7 * DAY), name: 'sdk@2-rc', prerelease: true };
  const rows = [release(1, now - 8 * DAY), newest, release(3, now + 1), { ...release(4, now), draft: true }];
  const report = await fetchReport('fixture/a', '', { now, fetcher: async url =>
    Response.json(url.endsWith('/fixture/a') ? { full_name: 'fixture/a', default_branch: 'main' } :
      url.includes('/releases?') ? rows : []) });
  assert.equal(report.metrics[7].releases, 1);
  assert.equal(report.metrics[30].releases, 2);
  const latest = latestObservedRelease(report, 7);
  assert.deepEqual(latest, { name: newest.name, publishedAt: newest.published_at, prerelease: true, url: newest.html_url });
  assert.deepEqual(latestObservedRelease(report, 30), latest);
});

test('a missing release type stays unknown in comparison without adding fields to schema 1', async () => {
  const item = { id: 7, published_at: new Date(now).toISOString(), tag_name: 'v7',
    html_url: 'https://github.com/fixture/project/releases/tag/v7' };
  const report = await fetchReport('fixture/project', '', { now, fetcher: async url =>
    Response.json(url.endsWith('/fixture/project') ? { full_name: 'fixture/project', default_branch: 'main' } :
      url.includes('/releases?') ? [item] : []) });
  assert.equal(latestObservedRelease(report, 7).prerelease, null);
  assert.equal(latestObservedRelease(report, 30).name, 'v7');
  assert.deepEqual(JSON.parse(JSON.stringify(report)).releases, [
    { id: 7, date: item.published_at, name: 'v7', prerelease: false, url: item.html_url }
  ]);
});

test('distinct repositories use the same UTC cutoff and preserve an unavailable project', async () => {
  const calls = [];
  const read = async (repo, token, options) => {
    calls.push({repo, token, now: options.now});
    if (repo === 'fixture/b') throw new Error('Public repository not found (404).');
    return {repo, remaining: '30'};
  };
  const result = await compareProjects('https://github.com/Fixture/A', 'fixture/b', {now, read});
  assert.deepEqual(calls, [{repo: 'fixture/a', token: '', now}, {repo: 'fixture/b', token: '', now}]);
  assert.equal(result.now, now);
  assert.deepEqual(result.projects.map(row => row.repo), ['fixture/a', 'fixture/b']);
  assert.match(result.projects[1].error, /404/);
});

test('normalized duplicates and canonical aliases do not make redundant queries', async () => {
  let calls = 0;
  const read = async () => { calls++; return {repo: 'fixture/b'}; };
  await assert.rejects(compareProjects('Fixture/A', 'https://github.com/fixture/a', {now, read}), /two different/);
  assert.equal(calls, 0);
  await assert.rejects(compareProjects('fixture/a', 'fixture/b', {now, read}), /same GitHub/);
  assert.equal(calls, 1);
});

test('a rename during collection cannot compare one GitHub repository against itself', async () => {
  const calls = [];
  const read = async (repo, token, options) => {
    calls.push([repo, options.reuseRepositoryMetadata]);
    return { repo, repositoryId: 742 };
  };
  await assert.rejects(compareProjects('fixture/old-name', 'fixture/new-name', { now, read }), /same GitHub/);
  assert.deepEqual(calls, [['fixture/old-name', undefined], ['fixture/new-name', undefined]]);
});

test('a confirmed exhausted quota stops collection before the second project', async () => {
  const calls = [];
  const read = async repo => { calls.push(repo); return {repo, remaining: '0'}; };
  const result = await compareProjects('fixture/a', 'fixture/b', {now, read});
  assert.deepEqual(calls, ['fixture/a']);
  assert.match(result.projects[1].error, /no remaining requests/);
});

test('a provider throttle on the first repository blocks the second request', async () => {
  const calls = [];
  const read = async (repo, token, {onRateLimit}) => {
    calls.push(repo);
    onRateLimit('GitHub API rate limit or access denied (429). Retry time unavailable.');
    throw new Error('GitHub returned HTTP 429.');
  };
  const result = await compareProjects('fixture/a', 'fixture/b', {now, read});
  assert.deepEqual(calls, ['fixture/a']);
  assert.match(result.projects[1].error, /rate limit/);
});

test('comparison commit evidence uses inclusive UTC bounds and refuses a different repository link', async () => {
  const { latestObservedCommit } = await import('../src/project-comparison.js');
  const row = offset => ({ sha: 'a'.repeat(40), date: new Date(now + offset).toISOString(),
    url: 'https://github.com/fixture/a/commit/' + 'a'.repeat(40) });
  const cutoff = row(-7 * DAY);
  const report = { repo: 'fixture/a', fetchedAt: row(0).date,
    commits: Object.freeze([row(-8 * DAY), row(1), cutoff, { ...row(0), date: '2026-11-31T00:00:00Z' }]) };
  assert.deepEqual(latestObservedCommit(report, 7), { url: cutoff.url, committedAt: cutoff.date });
  assert.equal(latestObservedCommit({ ...report, commits: [row(-7 * DAY - 1)] }, 7), null);
  assert.equal(latestObservedCommit({ ...report, repo: 'fixture/b' }, 30), null);
});

test('comparison text preserves partial, unknown and unavailable observations with single-line release names', async () => {
  const { projectComparisonText } = await import('../src/project-comparison.js');
  const report = {
    repo: 'fixture/a', branch: 'main', fetchedAt: new Date(now).toISOString(),
    coverage: { commits: false, releases: false }, commits: [],
    releases: [{ date: new Date(now - DAY).toISOString(), name: 'Preview\nInjected\u202e', url: 'https://github.com/fixture/a/releases/latest' }],
    metrics: { 7: { commits: 0, contributors: 0, releases: 1 } }
  };
  const text = projectComparisonText({ now, projects: [{ report }, { repo: 'fixture/b', error: 'Skipped.' }] }, 7);
  assert.match(text, /Partial collection/);
  assert.match(text, /Commits · Unknown/);
  assert.match(text, /Public releases · 1 observed/);
  assert.match(text, /Daily commit rate · Unknown/);
  assert.match(text, /Release type unknown · Preview Injected/);
  assert.match(text, /GitHub release link unavailable/);
  assert.doesNotMatch(text, /releases\/latest|\nInjected|\u202e/);
  assert.match(text, /fixture\/b\nReport unavailable. Skipped/);
  assert.equal(text.match(/Commits · /g).length, 1);
});
