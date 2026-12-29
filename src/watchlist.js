import { DAY, inWindow, isGitBranch, parseRepo, utcMillis } from './core.js';
import { dailyCommitRate, dailyRateLabel, hasActivityObservation, rateDifference, rollingActivity } from './activity-rate.js';
import { observedCount, releaseSource } from './period-evidence.js';
import { commitSource } from './sha-explorer.js';

export const WATCHLIST_KEY = 'memediff:watchlist:v1';
export const MAX_WATCHLIST = 12;
export const MAX_WATCHLIST_BACKUP_BYTES = 16 * 1024;
export const WATCHLIST_WEEKLY_SCOPE = 'Each project uses its own saved UTC window. Observed counts from partial collections are lower bounds. GitHub collection is capped at 1,000 commits and 500 releases per analysis and may stop earlier.';
const measurement = (count, complete) => complete || count > 0 ? count : null;
const validId = value => Number.isSafeInteger(value) && value > 0;
const validCount = (value, complete) => typeof complete === 'boolean' &&
  (complete || value !== null ? Number.isSafeInteger(value) && value >= 0 : true);

function validMeasurements(value) {
  return validCount(value.commits, value.commitsComplete) && validCount(value.releases, value.releasesComplete);
}

function canonicalName(value) {
  try { return typeof value === 'string' && parseRepo(value) === value; }
  catch { return false; }
}

function observedRelease(value, repo, start, end) {
  const date = utcMillis(value?.date);
  const url = releaseSource(repo, value?.url);
  if (!url || !(date >= start && date <= end)) return null;
  return {
    date: new Date(date).toISOString(),
    name: typeof value.name === 'string' ? value.name.trim().slice(0, 160) : '',
    url,
    prerelease: value.prerelease === true
  };
}

function savedChange(change, end) {
  const previous = utcMillis(change?.previousAt);
  if (!(previous < end)) return null;
  if (change.differentSource === true) return change;
  if (typeof change.clipped !== 'boolean' || !validMeasurements(change)) return null;
  // A legacy flag may claim full coverage even when the previous observation
  // predates the retained window. Only the change counts are lower bounds.
  if (!change.clipped && previous >= end - 30 * DAY) return change;
  return { ...change, clipped: true, commitsComplete: false, releasesComplete: false };
}

export function savedWatchlistObservation(value, expectedRepo = value?.repo) {
  const end = utcMillis(value?.observedAt);
  if (!value || value.repo !== expectedRepo || !canonicalName(value.repo) || !Number.isFinite(end) ||
      (value.branch !== null && !isGitBranch(value.branch)) || !validMeasurements(value)) return null;
  const change = savedChange(value.change, end);
  const week = value.week;
  const duration = end - utcMillis(week?.since);
  const validWeek = duration > 0 && duration <= 7 * DAY &&
    validCount(week.commits, value.commitsComplete) && validCount(week.releases, value.releasesComplete);
  const comparableWeek = validWeek && value.commitsComplete && change && !change.differentSource;
  const noWeeklyReleases = validWeek && value.releasesComplete && week.releases === 0;
  const weekly = validWeek ? {
    since: week.since,
    commits: week.commits,
    releases: week.releases,
    commit: value.commitsComplete && week.commits === 0 ? null : commitSource(value.repo, week.commitSha),
    release: noWeeklyReleases ? null : releaseSource(value.repo, week.release),
    rateDelta: comparableWeek && Number.isFinite(week.rateDelta) ? week.rateDelta : null
  } : null;
  const latest = observedRelease(value.latestRelease, value.repo, end - 30 * DAY, end);
  const noRelease = value.releasesComplete && value.releases === 0;
  const conflictsWithWeek = noWeeklyReleases && utcMillis(latest?.date) >= utcMillis(week.since);
  return { ...value, repositoryId: validId(value.repositoryId) ? value.repositoryId : null,
    change, week: weekly, latestRelease: noRelease || conflictsWithWeek ? null : latest };
}

export function summarizeSavedWeeks(observations) {
  const totals = { active: 0, quiet: 0, unknown: 0, missing: 0 };
  for (const last of observations) {
    if (!last?.week) totals.missing++;
    else if (last.week.commits > 0 || last.week.releases > 0) totals.active++;
    else if (last.commitsComplete && last.releasesComplete) totals.quiet++;
    else totals.unknown++;
  }
  return totals;
}

export function isStaleWatchlistObservation(observation, now) {
  return now - utcMillis(observation?.observedAt) > 7 * DAY;
}

export function watchlistObservationFreshness(observation, now) {
  const observedAt = utcMillis(observation?.observedAt);
  if (!(observedAt <= now)) return 'Observation age unknown';
  return isStaleWatchlistObservation(observation, now) ? 'Observation older than 7 days' : 'Observation within the last 7 days';
}

export function watchlistWeeklyRelease(observation) {
  const { week, latestRelease } = observation;
  if (!week?.release || (observation.releasesComplete && week.releases === 0)) return null;
  const date = utcMillis(latestRelease?.date);
  return latestRelease?.url === week.release && date >= utcMillis(week.since) && date <= utcMillis(observation.observedAt)
    ? latestRelease : { url: week.release };
}

function coveredCount(count, complete) {
  return `${observedCount(measurement(count, complete), complete)} (${complete ? 'complete' : 'incomplete'})`;
}

export function exportWatchlistWeeklySummary(storage, now = Date.now()) {
  const entries = readWatchlist(storage);
  const observations = entries.map(({ repo, last }) => savedWatchlistObservation(last, repo));
  const weeks = observations.filter(last => last?.week);
  if (!weeks.length) return null;
  const { active, quiet, unknown, missing } = summarizeSavedWeeks(observations);
  let stale = 0;
  let ageUnknown = 0;
  let partial = 0;
  for (const observation of weeks) {
    if (!observation.commitsComplete || !observation.releasesComplete) partial++;
    if (!(utcMillis(observation.observedAt) <= now)) ageUnknown++;
    else if (isStaleWatchlistObservation(observation, now)) stale++;
  }
  const recent = weeks.length - stale - ageUnknown;
  const lines = [
    'MemeDiff saved Watchlist weekly summary',
    WATCHLIST_WEEKLY_SCOPE,
    `${active} with observed activity · ${quiet} with confirmed zero activity · ${unknown} with unknown activity`,
    `Saved weekly observations: ${recent} within the last 7 days · ${stale} older than 7 days · ${ageUnknown} with unknown age`,
    `Projects with incomplete commit or release collection: ${partial}`,
    `Projects without saved weeks omitted: ${missing}`
  ];
  for (const observation of weeks) {
    const { repo, branch, observedAt, week, change, commitsComplete, releasesComplete } = observation;
    const duration = utcMillis(observedAt) - utcMillis(week.since);
    const rate = dailyCommitRate(week.commits, duration, commitsComplete);
    lines.push(
      '',
      `${repo} · ${branch ?? 'No default branch'}`,
      `Repository: https://github.com/${repo}`,
      `Observed at: ${observedAt}`,
      `UTC window: ${week.since} through ${observedAt}`,
      `${watchlistObservationFreshness(observation, now)}.`,
      `Commits: ${coveredCount(week.commits, commitsComplete)}`,
      `Public releases: ${coveredCount(week.releases, releasesComplete)}`,
      `Daily commit rate: ${dailyRateLabel(rate)}`
    );
    if (week.rateDelta !== null) {
      lines.push(`Daily rate change from the saved week ending ${change.previousAt}: ${dailyRateLabel(week.rateDelta, true)}`);
    }
    if (week.commit) {
      lines.push(`Observed commit: ${week.commit}`);
    }
    const release = watchlistWeeklyRelease(observation);
    if (release?.date) {
      const name = release.name.replace(/\s+/g, ' ') || 'Untitled release';
      const kind = release.prerelease ? 'prerelease' : 'release';
      lines.push(`Latest observed ${kind}: ${name} · ${release.date} · ${release.url}`);
    } else if (release) {
      lines.push(`Observed release: ${release.url}`);
    }
    if (change?.differentSource) {
      lines.push(`Change since ${change.previousAt}: Unknown (default branch or repository changed)`);
    } else if (change) {
      lines.push(
        `Since previous observation at ${change.previousAt}: ${coveredCount(change.commits, change.commitsComplete)} commits · ${coveredCount(change.releases, change.releasesComplete)} public releases`
      );
      if (change.clipped) lines.push('Earlier dates are outside the current collection.');
    }
  }
  return lines.join('\n') + '\n';
}

export function readWatchlist(storage) {
  const entries = JSON.parse(storage.getItem(WATCHLIST_KEY) ?? '[]');
  if (!Array.isArray(entries) || entries.length > MAX_WATCHLIST ||
      entries.some(entry => !canonicalName(entry?.repo)) ||
      new Set(entries.map(entry => entry.repo)).size !== entries.length) {
    throw new Error('Could not read the saved watchlist.');
  }
  return entries;
}

// A timestamp alone cannot distinguish two tabs writing different results in the same millisecond.
export function savedObservationKey(entry) {
  const last = savedWatchlistObservation(entry?.last);
  return last && last.repo === entry.repo ? JSON.stringify(entry.last) : null;
}

function save(storage, entries) {
  storage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
}

function observedAfter(rows, previousTime, window) {
  return rows.filter(row => {
    const time = utcMillis(row.date);
    return time > previousTime && time >= window.start && time <= window.end;
  }).length;
}

function sameSource(previous, report) {
  return previous.branch === report.branch &&
    (previous.repositoryId && report.repositoryId ? previous.repositoryId === report.repositoryId : previous.repo === report.repo);
}

function observedChange(previous, report, window) {
  const earlier = utcMillis(previous?.observedAt);
  if (!Number.isFinite(earlier) || earlier >= window.end) return null;
  if (!sameSource(previous, report)) {
    return { previousAt: previous.observedAt, differentSource: true };
  }
  const clipped = earlier < window.start;
  const commitsComplete = !clipped && report.coverage.commits;
  const releasesComplete = !clipped && report.coverage.releases;
  return {
    previousAt: previous.observedAt,
    clipped,
    commits: measurement(observedAfter(report.commits, earlier, window), commitsComplete),
    releases: measurement(observedAfter(report.releases, earlier, window), releasesComplete),
    commitsComplete,
    releasesComplete
  };
}

function weeklyObservation(report, previous) {
  const window = rollingActivity(report, 7);
  const totals = report.metrics?.[7];
  if (!window || !totals || window.durationMs <= 0) return null;
  const previousRate = previous?.week && sameSource(previous, report) ? dailyCommitRate(previous.week.commits,
    utcMillis(previous.observedAt) - utcMillis(previous.week.since), previous.commitsComplete) : null;
  const commit = report.commits.find(row => inWindow(row.date, window.end, 7) && commitSource(report.repo, row.sha));
  const release = report.releases.map(row => inWindow(row.date, window.end, 7) ? releaseSource(report.repo, row.url) : null).find(Boolean);
  return {
    since: new Date(window.start).toISOString(),
    commits: measurement(totals.commits, report.coverage.commits),
    releases: measurement(totals.releases, report.coverage.releases),
    rateDelta: rateDifference(previousRate, window.rate),
    commitSha: commit?.sha ?? null,
    release: release ?? null
  };
}

function observation(report, previous = null) {
  const window = rollingActivity(report, 30);
  const totals = report?.metrics?.[30];
  if (!window || window.durationMs <= 0 || !totals || report.source !== 'github-live' || !hasActivityObservation(report)) return null;
  let latestRelease = null;
  for (const row of report.releases) {
    const release = observedRelease(row, report.repo, window.start, window.end);
    if (release && (!latestRelease || release.date > latestRelease.date)) latestRelease = release;
  }
  return {
    repo: report.repo,
    repositoryId: report.repositoryId ?? null,
    branch: report.branch,
    observedAt: report.fetchedAt,
    commits: measurement(totals.commits, report.coverage.commits),
    releases: measurement(totals.releases, report.coverage.releases),
    commitsComplete: report.coverage.commits,
    releasesComplete: report.coverage.releases,
    change: observedChange(previous, report, window),
    week: weeklyObservation(report, previous),
    latestRelease
  };
}

export function addWatchedRepo(storage, input, current = null) {
  const repo = parseRepo(input);
  const entries = readWatchlist(storage);
  if (entries.some(entry => entry.repo === repo)) throw new Error('This repository is already on your watchlist.');
  if (entries.length >= MAX_WATCHLIST) throw new Error(`The watchlist can hold ${MAX_WATCHLIST} repositories.`);
  const last = current?.repo === repo ? observation(current) : null;
  save(storage, [...entries, { repo, last }]);
  return repo;
}

export function removeWatchedRepo(storage, repo) {
  const entries = readWatchlist(storage);
  const retained = entries.filter(entry => entry.repo !== repo);
  if (retained.length !== entries.length) save(storage, retained);
}

export function recordWatchedObservation(storage, requestedRepo, report, { preserveOnIncomplete = false } = {}) {
  const entries = readWatchlist(storage);
  const identity = validId(report.repositoryId) ? report.repositoryId : null;
  const related = entries.map(entry => ({
    entry,
    last: savedWatchlistObservation(entry.last, entry.repo)
  }))
    .filter(({ entry, last }) => entry.repo === requestedRepo || entry.repo === report.repo ||
      (identity !== null && last?.repositoryId === identity) || (last?.repositoryId === null && last.repo === report.repo));
  if (!related.length) return false;
  const existing = related.map(row => row.last).filter(Boolean);
  if (identity !== null && existing.some(last => last.repositoryId !== null && last.repositoryId !== identity)) {
    throw new Error('GitHub resolved this name to a different repository. The saved watchlist observation was kept.');
  }
  const newest = existing.sort((a, b) => utcMillis(b.observedAt) - utcMillis(a.observedAt))[0];
  if (utcMillis(newest?.observedAt) >= utcMillis(report.fetchedAt)) return false;
  const last = observation(report, newest);
  if (!last) return false;
  if (preserveOnIncomplete && newest && (!last.commitsComplete || !last.releasesComplete)) return false;
  const aliases = new Set(related.map(row => row.entry));
  const first = related[0].entry;
  save(storage, entries.filter(entry => entry === first || !aliases.has(entry))
    .map(entry => entry === first ? { repo: report.repo, last } : entry));
  return true;
}

export function exportWatchlist(storage) {
  return JSON.stringify({ schema: 1, repositories: readWatchlist(storage).map(entry => entry.repo) }, null, 2) + '\n';
}

export function importWatchlist(storage, text) {
  let backup;
  try { backup = JSON.parse(text); }
  catch { throw new Error('Choose a valid MemeDiff watchlist JSON file.'); }
  if (backup?.schema !== 1 || Object.keys(backup).length !== 2 || !Array.isArray(backup.repositories) ||
      backup.repositories.length > MAX_WATCHLIST || backup.repositories.some(repo => typeof repo !== 'string')) {
    throw new Error('Choose a valid MemeDiff watchlist JSON file.');
  }
  const incoming = [...new Set(backup.repositories.map(parseRepo))];
  const entries = readWatchlist(storage);
  const known = new Set(entries.map(entry => entry.repo));
  const added = incoming.filter(repo => !known.has(repo));
  if (entries.length + added.length > MAX_WATCHLIST) {
    throw new Error(`Import would exceed the ${MAX_WATCHLIST}-repository limit. Remove entries and try again.`);
  }
  if (added.length) save(storage, [...entries, ...added.map(repo => ({ repo, last: null, restored: true }))]);
  return { added: added.length, existing: incoming.length - added.length };
}
