import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY } from '../src/core.js';
import { dailyActivityBuckets, dailyCommitRate, dailyRateLabel, rateDifference, rollingActivity } from '../src/activity-rate.js';

test('equal, unequal and fractional UTC periods use actual elapsed time', () => {
  const first = dailyCommitRate(12, 6 * DAY, true);
  assert.equal(first, 2);
  assert.equal(rateDifference(first, dailyCommitRate(12, 6 * DAY, true)), 0);
  assert.equal(rateDifference(first, dailyCommitRate(9, 4.5 * DAY, true)), 0);
  assert.equal(dailyRateLabel(rateDifference(first, dailyCommitRate(9, 3 * DAY, true)), true), '+1 commits/day');
});

test('a complete zero is a measurement and incomplete or zero-length rates stay unknown', () => {
  assert.equal(dailyCommitRate(0, DAY, true), 0);
  for (const [count, duration, complete] of [[0, DAY, false], [5, DAY, false], [1, 0, true], [null, DAY, true], [-1, DAY, true]]) {
    assert.equal(dailyCommitRate(count, duration, complete), null);
  }
  assert.equal(dailyRateLabel(rateDifference(1, null), true), 'Unknown');
});

test('rolling rates use selected bounds and support prior records without a since field', () => {
  const fetchedAt = '2026-11-30T11:23:13.050Z';
  const report = { fetchedAt, metrics: { 7: { commits: 7 }, 30: { commits: 30 } }, coverage: { commits: true } };
  assert.equal(rollingActivity(report, 7).durationMs, 7 * DAY);
  assert.equal(rollingActivity(report, 30).end, Date.parse(fetchedAt));
  assert.equal(rollingActivity(report, 30).rate, 1);
  const short = { ...report, since: '2026-11-29T23:23:13.050Z' };
  assert.equal(rollingActivity(short, 7).durationMs, DAY / 2);
  assert.equal(rollingActivity(short, 7).rate, 14);
  assert.equal(rollingActivity({ ...report, since: 'invalid' }, 30), null);
});

test('UTC activity dates include both observed edges and keep empty dates visible', () => {
  const first = { date: '2024-02-28T23:59:59.999Z' };
  const last = { date: '2024-03-01T00:00:00.000Z' };
  const window = { start: Date.parse(first.date), end: Date.parse(last.date) };
  const commits = [{ date: '2024-02-28T23:59:59.998Z' }, first];
  const releases = [last, { date: '2024-03-01T00:00:00.001Z' }, { date: '2024-02-30T00:00:00Z' }];
  assert.deepEqual(dailyActivityBuckets(window, commits, releases), [
    { date: '2024-02-28', commits: [first], releases: [] },
    { date: '2024-02-29', commits: [], releases: [] },
    { date: '2024-03-01', commits: [], releases: [last] }
  ]);
});
