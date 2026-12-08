import { DAY, utcMillis } from './core.js';
import { formatNumber } from './format.js';

export function hasActivityObservation(report) {
  return Boolean(report && (report.coverage.commits || report.coverage.releases ||
    report.commits.length || report.releases.length));
}

export function dailyCommitRate(count, durationMs, complete) {
  if (complete !== true || !Number.isSafeInteger(count) || count < 0 ||
      !Number.isSafeInteger(durationMs) || durationMs <= 0) return null;
  return count * DAY / durationMs;
}

export function rateDifference(first, second) {
  return first === null || second === null ? null : second - first;
}

export function dailyRateLabel(rate, signed = false) {
  return rate === null ? 'Unknown' : `${signed && rate > 0 ? '+' : ''}${formatNumber(rate)} commits/day`;
}

export function rollingActivity(report, days) {
  const end = utcMillis(report?.fetchedAt);
  const since = report?.since === undefined ? end - 30 * DAY : utcMillis(report.since);
  if (!Number.isFinite(end) || !Number.isFinite(since) || ![7, 30].includes(days)) return null;
  const start = Math.max(since, end - days * DAY);
  if (start > end) return null;
  const durationMs = end - start;
  return { start, end, durationMs, rate: dailyCommitRate(report.metrics?.[days]?.commits, durationMs, report.coverage?.commits) };
}

export function dailyActivityBuckets(window, commits, releases) {
  if (!window) return [];
  const firstDay = Math.floor(window.start / DAY) * DAY;
  const lastDay = Math.floor(window.end / DAY) * DAY;
  const buckets = new Map();
  for (let day = firstDay; day <= lastDay; day += DAY) {
    buckets.set(day, { date: new Date(day).toISOString().slice(0, 10), commits: [], releases: [] });
  }
  for (const [kind, records] of [['commits', commits], ['releases', releases]]) {
    for (const record of records) {
      const time = utcMillis(record.date);
      if (time >= window.start && time <= window.end) {
        buckets.get(Math.floor(time / DAY) * DAY)[kind].push(record);
      }
    }
  }
  return [...buckets.values()];
}
