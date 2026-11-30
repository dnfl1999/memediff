import assert from 'node:assert/strict';
import test from 'node:test';
import { observeGrowth, summarizeGrowthWeek } from '../scripts/growth-observation.mjs';

const repository = 'dnfl1999/memediff';
const checkedAt = '2026-11-18T20:44:01.396Z';

test('growth observations keep unavailable metrics unknown and scope GitHub authentication', async () => {
  const fetcher = async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'api.github.com') assert.equal(options.headers.Authorization, 'Bearer test-value');
    else assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.redirect, 'error');
    if (url.hostname === 'api.github.com' && url.pathname === `/repos/${repository}`) {
      return new Response(JSON.stringify({ full_name: repository, default_branch: 'main', stargazers_count: 0, forks_count: 0 }));
    }
    if (url.pathname.endsWith('/issues')) {
      return new Response(JSON.stringify([{ number: 1, title: 'Operations', state: 'open' }, { number: 2, title: '[Feedback] title' }]), {
        headers: { Link: '<https://api.github.com/>; rel="next"' }
      });
    }
    if (url.pathname.endsWith('forks-index.json')) {
      return new Response(JSON.stringify({ schema: 2, checkedAt, entries: [null] }));
    }
    return new Response('unavailable', { status: 403 });
  };
  const data = await observeGrowth({ now: Date.parse('2026-11-30T03:00:00Z'), fetcher, githubToken: 'test-value' });
  assert.deepEqual(data.repo, { state: 'observed', stars: 0, forks: 0 });
  assert.deepEqual(data.feedback, { state: 'observed', complete: false, feedbackIssues: [2], operationsIssue: 'open' });
  assert.equal(data.index.fresh, 0);
  assert.equal(data.index.invalid, 1);
  assert.deepEqual(data.site, { state: 'unknown', reason: 'HTTP 403' });
  assert.equal(data.analytics.state, 'unknown');
  assert.equal(data.productHunt.state, 'unknown');
});

test('weekly growth compares up to seven Seoul dates without counting duplicate or future observations', async () => {
  const snapshot = await observeGrowth({ now: Date.parse('2026-11-30T03:00:00Z'), fetcher: async () => new Response(null, { status: 503 }) });
  const observation = (observedAt, stars, feedback, comments) => ({
    ...snapshot, observedAt, repo: { state: 'observed', stars, forks: 1 },
    feedback: { state: 'observed', complete: true, feedbackIssues: feedback },
    community: { state: 'observed', commentIds: comments }
  });
  const old = observation('2026-11-23T14:00:00Z', 50, [], []);
  const first = observation('2026-11-24T03:00:00Z', 1, [2], ['12']);
  const sameDay = observation('2026-11-24T04:00:00Z', 2, [2], ['12']);
  const latest = observation('2026-11-30T03:00:00Z', 5, [2, 3], ['12', '13']);
  const future = observation('2026-11-30T05:00:00Z', 100, [7], ['17']);
  const now = Date.parse('2026-11-30T04:00:00Z');
  const week = summarizeGrowthWeek([latest, old, sameDay, first, future], now);
  assert.equal(week.days, 2);
  assert.equal(week.stars, 3);
  assert.equal(week.forks, 0);
  assert.deepEqual(week.feedbackAdded, [3]);
  assert.deepEqual(week.commentsAdded, ['13']);
  assert.equal(summarizeGrowthWeek([latest], now).stars, null);
});

test('growth observation stops GitHub reads on authentication and throttle responses', async () => {
  for (const status of [401, 403, 429]) {
    const githubCalls = [];
    const result = await observeGrowth({ fetcher: async input => {
      const url = new URL(input);
      if (['api.github.com', 'github.com'].includes(url.hostname)) {
        githubCalls.push(url.href);
        return new Response(null, { status });
      }
      return new Response(null, { status: 503 });
    } });
    assert.equal(githubCalls.length, 1);
    assert.equal(result.repo.reason, `HTTP ${status}`);
    assert.equal(result.pages.reason, `GitHub reads paused after HTTP ${status}`);
  }
});
