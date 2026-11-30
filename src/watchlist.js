import { isGitBranch, parseRepo, utcMillis } from './core.js';
import { hasActivityObservation, rollingActivity } from './activity-rate.js';

export const WATCHLIST_KEY = 'memediff:watchlist:v1';
export const MAX_WATCHLIST = 12;
export const MAX_WATCHLIST_BACKUP_BYTES = 16 * 1024;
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

export function savedWatchlistObservation(value) {
  if (!value || !canonicalName(value.repo) || !Number.isFinite(utcMillis(value.observedAt)) ||
      (value.branch !== null && !isGitBranch(value.branch)) || !validMeasurements(value)) return null;
  const change = value.change;
  const previousTime = utcMillis(change?.previousAt);
  const validChange = previousTime < utcMillis(value.observedAt) &&
    (change.differentSource === true || (typeof change.clipped === 'boolean' && validMeasurements(change)));
  return { ...value, repositoryId: validId(value.repositoryId) ? value.repositoryId : null, change: validChange ? change : null };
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

function save(storage, entries) {
  storage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
}

function observedAfter(rows, previousTime, window) {
  return rows.filter(row => {
    const time = utcMillis(row.date);
    return time > previousTime && time >= window.start && time <= window.end;
  }).length;
}

function observedChange(previous, report, window) {
  const earlier = utcMillis(previous?.observedAt);
  if (!Number.isFinite(earlier) || earlier >= window.end) return null;
  const linkedIdentity = previous.repositoryId !== null && previous.repositoryId === report.repositoryId;
  if ((!linkedIdentity && previous.repo !== report.repo) || previous.branch !== report.branch) {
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

function observation(report, previous = null) {
  const window = rollingActivity(report, 30);
  const totals = report?.metrics?.[30];
  if (!window || window.durationMs <= 0 || !totals || report.source !== 'github-live' || !hasActivityObservation(report)) return null;
  return {
    repo: report.repo,
    repositoryId: report.repositoryId ?? null,
    branch: report.branch,
    observedAt: report.fetchedAt,
    commits: measurement(totals.commits, report.coverage.commits),
    releases: measurement(totals.releases, report.coverage.releases),
    commitsComplete: report.coverage.commits,
    releasesComplete: report.coverage.releases,
    change: observedChange(previous, report, window)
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

export function recordWatchedObservation(storage, requestedRepo, report) {
  const entries = readWatchlist(storage);
  const identity = validId(report.repositoryId) ? report.repositoryId : null;
  const related = entries.map(entry => ({ entry, last: savedWatchlistObservation(entry.last) }))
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
  if (added.length) save(storage, [...entries, ...added.map(repo => ({ repo, last: null }))]);
  return { added: added.length, existing: incoming.length - added.length };
}
