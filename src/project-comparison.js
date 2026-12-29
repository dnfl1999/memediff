import { DAY, inWindow, parseProjectPair, utcMillis } from './core.js';
import { fetchReport } from './github.js';
import { iso, releaseSource, observedCount, periodRange } from './period-evidence.js';
import { commitSource } from './sha-explorer.js';
import { dailyRateLabel, hasActivityObservation, rollingActivity } from './activity-rate.js';

function latestInWindow(rows, fetchedAt, days) {
  const now = utcMillis(fetchedAt);
  let latest = null;
  let latestTime = -Infinity;
  for (const row of rows) {
    const at = utcMillis(row.date);
    if (at > latestTime && inWindow(row.date, now, days)) {
      latest = row;
      latestTime = at;
    }
  }
  return latest;
}

export function latestObservedCommit(report, days) {
  const row = latestInWindow(report.commits, report.fetchedAt, days);
  if (!row) return null;
  const url = commitSource(report.repo, row.sha);
  return url && url === row.url ? { url, committedAt: iso(utcMillis(row.date)) } : null;
}

export function latestObservedRelease(report, days) {
  const latest = latestInWindow(report.releases, report.fetchedAt, days);
  if (!latest) return null;
  // A repository's /releases/latest URL can point to a different version tomorrow.
  const source = releaseSource(report.repo, latest.url);
  const prefix = '/' + report.repo.toLowerCase() + '/releases/tag/';
  const path = source && new URL(source).pathname.toLowerCase();
  const url = path?.startsWith(prefix) && path.length > prefix.length && !/[?#]/.test(source) ? source : null;
  return {
    name: latest.name?.trim() || latest.tag?.trim() || 'Unnamed release',
    publishedAt: iso(utcMillis(latest.date)),
    prerelease: latest.typeUnknown || typeof latest.prerelease !== 'boolean' ? null : latest.prerelease,
    url
  };
}

export function collectionWarning(result) {
  const { report, rateLimit, collectionInterrupted } = result;
  if (!report) return 'Report unavailable. ' + (rateLimit || result.error);
  const missing = [];
  if (!report.coverage.commits) missing.push('commits');
  if (!report.coverage.releases) missing.push('public releases');
  const reason = rateLimit || (collectionInterrupted ? 'Collection interrupted.' : '');
  if (!missing.length && !reason && hasActivityObservation(report)) return '';
  const state = hasActivityObservation(report) ? 'Partial collection.' : 'Activity unavailable.';
  return [state, missing.length ? 'Incomplete: ' + missing.join(' and ') + '.' : '', reason].filter(Boolean).join(' ');
}

export function projectFigures(report, days) {
  const metrics = report.metrics[days];
  const rate = rollingActivity(report, days)?.rate ?? null;
  const count = (value, complete) => observedCount(value > 0 || complete ? value : null, complete);
  return [
    ['Commits', count(metrics.commits, report.coverage.commits)],
    ['Public releases', count(metrics.releases, report.coverage.releases)],
    ['Linked GitHub authors', count(metrics.contributors, report.coverage.commits)],
    ['Daily commit rate', dailyRateLabel(rate)]
  ];
}

export function releaseType(prerelease) {
  return prerelease === null ? 'Release type unknown' : prerelease ? 'Pre-release' : 'Regular release';
}

export function projectComparisonText({ now, projects }, days) {
  const lines = ['MemeDiff · Project comparison · ' + days + ' days',
    'Shared UTC window · ' + periodRange(now - days * DAY, now + 1),
    'Observed counts are lower bounds when collection is incomplete. Unknown means no count was confirmed.'];
  // Repository data must not add lines or change the direction of the following evidence.
  const singleLine = value => value.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  for (const item of projects) {
    const { report } = item;
    const repo = report?.repo ?? item.repo;
    lines.push('', repo, 'https://github.com/' + repo);
    const warning = collectionWarning(item);
    if (warning) lines.push(singleLine(warning));
    if (!report) continue;
    lines.push('Default branch · ' + singleLine(report.branch ?? 'Unavailable'));
    for (const [label, value] of projectFigures(report, days)) lines.push(label + ' · ' + value);
    const commit = latestObservedCommit(report, days);
    if (commit) lines.push('Latest observed commit · ' + commit.committedAt, commit.url);
    const release = latestObservedRelease(report, days);
    if (release) {
      lines.push('Latest observed release · ' + release.publishedAt,
        releaseType(release.prerelease) + ' · ' + singleLine(release.name), release.url ?? 'GitHub release link unavailable.');
    }
  }
  return lines.join('\n') + '\n';
}

export async function compareProjects(first, second, { now = Date.now(), signal, read = fetchReport } = {}) {
  const [a, b] = parseProjectPair(first, second);

  async function observe(repo) {
    signal?.throwIfAborted();
    let rateLimit;
    let collectionInterrupted = false;
    try {
      const report = await read(repo, '', { now, signal,
        onRateLimit: message => { rateLimit = message; },
        onCollectionError: () => { collectionInterrupted = true; } });
      return { repo, report, rateLimit, collectionInterrupted };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { repo, error: error.message, rateLimit };
    }
  }

  const left = await observe(a);
  if (left.report?.repo === b) throw new Error('Both inputs resolve to the same GitHub repository.');
  const right = left.rateLimit || left.report?.remaining === '0'
    ? { repo: b, error: left.rateLimit ?? 'GitHub reported no remaining requests after the first collection.' }
    : await observe(b);
  if (left.report && right.report &&
      (left.report.repo === right.report.repo || (left.report.repositoryId && left.report.repositoryId === right.report.repositoryId))) {
    throw new Error('Both inputs resolve to the same GitHub repository.');
  }
  return { now, projects: [left, right] };
}
