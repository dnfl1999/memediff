import { parseRepo, utcMillis } from './core.js';
import { rollingActivity } from './activity-rate.js';

export const WATCHLIST_KEY = 'memediff:watchlist:v1';
export const MAX_WATCHLIST = 12;
const measurement = (count, complete) => complete || count > 0 ? count : null;

export function readWatchlist(storage) {
  const entries = JSON.parse(storage.getItem(WATCHLIST_KEY) ?? '[]');
  if (!Array.isArray(entries) || entries.length > MAX_WATCHLIST ||
      entries.some(entry => typeof entry?.repo !== 'string' || parseRepo(entry.repo) !== entry.repo) ||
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
  if (previous.repo !== report.repo || previous.branch !== report.branch) {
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
  if (!window || window.durationMs <= 0 || !totals || report.source !== 'github-live') return null;
  if (!report.coverage.commits && !report.coverage.releases && totals.commits === 0 && totals.releases === 0) return null;
  return {
    repo: report.repo,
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
  let changed = false;
  const next = entries.map(entry => {
    if (entry.repo !== requestedRepo && entry.repo !== report.repo) return entry;
    const lastTime = utcMillis(entry.last?.observedAt);
    if (lastTime >= utcMillis(report.fetchedAt)) return entry;
    const last = observation(report, entry.last);
    if (!last) return entry;
    changed = true;
    return { ...entry, last };
  });
  if (changed) save(storage, next);
  return changed;
}
