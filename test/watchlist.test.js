import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY } from '../src/core.js';
import { addWatchedRepo, MAX_WATCHLIST, readWatchlist, recordWatchedObservation, removeWatchedRepo, WATCHLIST_KEY } from '../src/watchlist.js';

const repo = 'fixture/project';
const first = Date.parse('2026-11-30T03:05:00Z');
const iso = time => new Date(time).toISOString();

function storage() {
  const entries = new Map();
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}

function report(end, { commits = [], releases = [], branch = 'main', complete = true } = {}) {
  return { repo, branch, source: 'github-live', fetchedAt: iso(end), since: iso(end - 30 * DAY),
    commits: commits.map(date => ({ date: iso(date) })), releases: releases.map(date => ({ date: iso(date) })),
    metrics: { 30: { commits: commits.length, releases: releases.length } }, coverage: { commits: complete, releases: true } };
}

test('watchlist bounds, duplicate validation and removal leave existing baselines alone', () => {
  const local = storage();
  local.setItem('memediff:v1:baseline', 'saved');
  assert.equal(addWatchedRepo(local, 'https://github.com/Fixture/Project'), repo);
  assert.throws(() => addWatchedRepo(local, repo), /already/);
  for (let i = 1; i < MAX_WATCHLIST; i++) addWatchedRepo(local, `fixture/repo-${i}`);
  assert.throws(() => addWatchedRepo(local, 'fixture/overflow'), /can hold/);
  removeWatchedRepo(local, repo);
  assert.equal(local.getItem('memediff:v1:baseline'), 'saved');
  assert.equal(readWatchlist(local).length, MAX_WATCHLIST - 1);
});

test('only watched repositories store observations and older results cannot replace them', () => {
  const local = storage();
  assert.equal(recordWatchedObservation(local, repo, report(first)), false);
  assert.equal(local.getItem(WATCHLIST_KEY), null);
  addWatchedRepo(local, repo);
  assert.equal(recordWatchedObservation(local, repo, { ...report(first), token: 'not stored' }), true);
  assert.equal(local.getItem(WATCHLIST_KEY).includes('not stored'), false);
  assert.equal(recordWatchedObservation(local, repo, report(first - 1)), false);
  const next = report(first + DAY, { commits: [first, first + 1, first + DAY], releases: [first + DAY] });
  assert.equal(recordWatchedObservation(local, repo, next), true);
  const { last } = readWatchlist(local)[0];
  assert.equal(last.observedAt, next.fetchedAt);
  assert.deepEqual(last.change, { previousAt: iso(first), clipped: false, commits: 2, releases: 1, commitsComplete: true, releasesComplete: true });
});

test('missing older coverage and a different branch keep changes unknown where appropriate', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first));
  recordWatchedObservation(local, repo, report(first + 31 * DAY, { releases: [first + 31 * DAY], complete: false }));
  const { last } = readWatchlist(local)[0];
  assert.equal(last.commits, null);
  assert.equal(last.change.clipped, true);
  assert.equal(last.change.commits, null);
  assert.equal(last.change.releases, 1);
  assert.equal(last.change.releasesComplete, false);
  recordWatchedObservation(local, repo, report(first + 32 * DAY, { branch: 'other' }));
  assert.equal(readWatchlist(local)[0].last.change.differentSource, true);
});
