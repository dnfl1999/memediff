import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, summarize } from '../src/core.js';
import { addWatchedRepo, exportWatchlist, exportWatchlistWeeklySummary, importWatchlist, MAX_WATCHLIST, savedObservationKey,
  readWatchlist, recordWatchedObservation, removeWatchedRepo, savedWatchlistObservation, summarizeSavedWeeks, WATCHLIST_KEY } from '../src/watchlist.js';

const repo = 'fixture/project';
const first = Date.parse('2026-11-30T03:05:00Z');
const iso = time => new Date(time).toISOString();

function storage() {
  const entries = new Map();
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}

function report(end, { commits = [], releases = [], branch = 'main', complete = true } = {}) {
  const commitRows = commits.map((date, index) => ({ date: iso(date), sha: (index + 1).toString(16).padStart(40, '0') }));
  const releaseRows = releases.map((date, index) => ({ date: iso(date), url: `https://github.com/${repo}/releases/tag/v${index + 1}` }));
  return { repo, branch, source: 'github-live', fetchedAt: iso(end), since: iso(end - 30 * DAY),
    commits: commitRows, releases: releaseRows, metrics: summarize(commitRows, releaseRows, end),
    coverage: { commits: complete, releases: true } };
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

test('weekly observations preserve evidence and compare complete rates for the same branch', () => {
  const local = storage();
  const earlier = report(first, { commits: [first - 7 * DAY, first - 7 * DAY - 1], releases: [first] });
  addWatchedRepo(local, repo, earlier);
  const saved = () => savedWatchlistObservation(readWatchlist(local)[0].last);
  assert.deepEqual(saved().week, {
    since: iso(first - 7 * DAY),
    commits: 1,
    releases: 1,
    commit: `https://github.com/${repo}/commit/${earlier.commits[0].sha}`,
    release: earlier.releases[0].url,
    rateDelta: null
  });
  recordWatchedObservation(local, repo, report(first + DAY, { commits: [first, first + DAY] }));
  assert.equal(saved().week.rateDelta, 1 / 7);
  recordWatchedObservation(local, repo, report(first + 2 * DAY, { commits: [first + 2 * DAY], branch: 'other' }));
  assert.equal(saved().week.rateDelta, null);
  recordWatchedObservation(local, repo, report(first + 3 * DAY, { branch: 'other', complete: false }));
  assert.equal(saved().week.commits, null);
  assert.equal(saved().week.rateDelta, null);
});

test('an existing watchlist observation can gain weekly evidence after a refresh', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first));
  const entries = readWatchlist(local);
  delete entries[0].last.week;
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  assert.equal(savedWatchlistObservation(readWatchlist(local)[0].last).week, null);
  recordWatchedObservation(local, repo, report(first + DAY, { commits: [first + DAY] }));
  const last = savedWatchlistObservation(readWatchlist(local)[0].last);
  assert.equal(last.change.commits, 1);
  assert.equal(last.week.commits, 1);
  assert.equal(last.week.rateDelta, null);
});

test('latest saved release uses the newest valid evidence and keeps older observations readable', () => {
  const local = storage();
  const snapshot = report(first, { releases: [first - 31 * DAY, first - 2 * DAY, first - DAY, first + 1, first] });
  snapshot.releases[2].name = ' Release candidate ';
  snapshot.releases[2].prerelease = true;
  snapshot.releases[4].url = 'https://github.com/another/repo/releases/tag/wrong';
  addWatchedRepo(local, repo, snapshot);

  const { last } = readWatchlist(local)[0];
  const saved = savedWatchlistObservation(last);
  assert.deepEqual(saved.latestRelease, { date: iso(first - DAY), name: 'Release candidate',
    url: `https://github.com/${repo}/releases/tag/v3`, prerelease: true });
  const { latestRelease, ...legacy } = last;
  assert.equal(savedWatchlistObservation(legacy).latestRelease, null);
  for (const invalid of [
    { ...latestRelease, date: iso(first - 30 * DAY - 1) },
    { ...latestRelease, date: iso(first + 1) },
    { ...latestRelease, url: 'https://github.com/another/repo/releases/tag/wrong' }
  ]) {
    const recovered = savedWatchlistObservation({ ...legacy, latestRelease: invalid });
    assert.equal(recovered.latestRelease, null);
    assert.deepEqual(recovered.week, saved.week);
  }
});

test('weekly summary separates observed activity, complete zeros, incomplete values and missing weeks', () => {
  const local = storage();
  const saved = snapshot => {
    const entry = storage();
    addWatchedRepo(entry, repo, snapshot);
    return savedWatchlistObservation(readWatchlist(entry)[0].last);
  };
  addWatchedRepo(local, repo);
  const legacy = saved(report(first));
  assert.deepEqual(summarizeSavedWeeks([
    saved(report(first, { complete: false, releases: [first] })),
    saved(report(first - 2 * DAY)),
    saved(report(first, { complete: false })),
    savedWatchlistObservation(readWatchlist(local)[0].last),
    { ...legacy, week: null }
  ]), { active: 1, quiet: 1, unknown: 1, missing: 2 });
});

test('weekly download preserves separate UTC windows, coverage, changes and source links', () => {
  const local = storage();
  const other = 'fixture/quiet';
  addWatchedRepo(local, 'fixture/no-observation');
  assert.equal(exportWatchlistWeeklySummary(local), null);
  addWatchedRepo(local, repo, report(first));
  addWatchedRepo(local, other, { ...report(first + DAY), repo: other });
  const later = first + 31 * DAY;
  const snapshot = report(later, { commits: [later], releases: [later], complete: false });
  snapshot.releases[0].name = 'Release candidate\n 2';
  snapshot.releases[0].prerelease = true;
  recordWatchedObservation(local, repo, snapshot);
  const before = local.getItem(WATCHLIST_KEY);
  const content = exportWatchlistWeeklySummary(local, later);
  assert.ok(content.includes('1 with observed activity · 1 with confirmed zero activity · 0 with unknown activity'));
  assert.ok(content.includes('GitHub collection is capped at 1,000 commits and 500 releases per analysis'));
  assert.ok(content.includes('Projects without saved weeks omitted: 1'));
  assert.ok(!content.includes('fixture/no-observation'));
  assert.ok(content.includes(`Repository: https://github.com/${repo}`));
  assert.ok(content.includes(`Observed at: ${iso(later)}`));
  assert.ok(content.includes(`UTC window: ${iso(later - 7 * DAY)} through ${iso(later)}`));
  assert.ok(content.includes(`UTC window: ${iso(first - 6 * DAY)} through ${iso(first + DAY)}`));
  assert.ok(content.includes('Commits: 1 observed (incomplete)'));
  assert.ok(content.includes('Commits: 0 (complete)'));
  assert.ok(content.includes('Daily commit rate: Unknown'));
  assert.ok(content.includes(`Since previous observation at ${iso(first)}: 1 observed (incomplete) commits · 1 observed (incomplete) public releases`));
  assert.ok(content.includes('Earlier dates are outside the current collection.'));
  assert.ok(content.includes(`Observed commit: https://github.com/${repo}/commit/${'1'.padStart(40, '0')}`));
  assert.ok(content.includes(`Latest observed prerelease: Release candidate 2 · ${iso(later)} · https://github.com/${repo}/releases/tag/v1`));
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly text omits releases outside the saved week and retains legacy evidence links', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first, { releases: [first - 8 * DAY] }));
  assert.doesNotMatch(exportWatchlistWeeklySummary(local, first), /Observed release:|Latest observed/);

  recordWatchedObservation(local, repo, report(first + DAY, { releases: [first] }));
  const entries = readWatchlist(local);
  delete entries[0].last.latestRelease;
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  assert.match(exportWatchlistWeeklySummary(local, first + DAY), /Observed release: https:\/\/github\.com\/fixture\/project\/releases\/tag\/v1/);
});

test('weekly download flags older observations and excludes unrelated private fields', () => {
  const local = storage();
  const boundary = first + 7 * DAY;
  const snapshot = report(first, { commits: [first], releases: [first] });
  addWatchedRepo(local, repo, { ...snapshot, token: 'private-token-fixture' });
  const entries = readWatchlist(local);
  const last = entries[0].last;
  last.email = 'private-address@example.com';
  last.week.release = `https://github.com/${repo}/releases/tag/v1?access_token=fixture`;
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));

  const atBoundary = exportWatchlistWeeklySummary(local, boundary);
  const afterBoundary = exportWatchlistWeeklySummary(local, boundary + 1);
  const beforeObservation = exportWatchlistWeeklySummary(local, first - 1);
  assert.doesNotMatch(atBoundary, /Observation older than 7 days/);
  assert.match(atBoundary, /Observation within the last 7 days\./);
  assert.match(afterBoundary, /Observation older than 7 days\./);
  assert.match(beforeObservation, /Observation age unknown\./);
  assert.doesNotMatch(afterBoundary, /private-token-fixture|private-address@example\.com|access_token|Observed release:/);
  assert.ok(afterBoundary.includes(`Observed commit: https://github.com/${repo}/commit/${snapshot.commits[0].sha}`));
});

test('a confirmed repository rename merges aliases without discarding the previous observation', () => {
  const local = storage();
  const renamed = 'fixture/renamed';
  addWatchedRepo(local, repo, { ...report(first), repositoryId: 13 });
  addWatchedRepo(local, renamed);
  const next = { ...report(first + DAY, { commits: [first + DAY] }), repo: renamed, repositoryId: 13 };
  assert.equal(recordWatchedObservation(local, repo, next), true);
  const entries = readWatchlist(local);
  assert.deepEqual(entries.map(entry => entry.repo), [renamed]);
  assert.equal(entries[0].last.change.previousAt, iso(first));
  assert.equal(entries[0].last.change.commits, 1);
});

test('a reused repository name cannot replace saved activity from a different ID', () => {
  const local = storage();
  addWatchedRepo(local, repo, { ...report(first), repositoryId: 13 });
  const original = local.getItem(WATCHLIST_KEY);
  assert.throws(() => recordWatchedObservation(local, repo, { ...report(first + DAY), repositoryId: 14 }), /different repository/);
  assert.equal(local.getItem(WATCHLIST_KEY), original);
});

test('an interrupted comparison preserves saved coverage and can save a first partial observation', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first));
  const original = local.getItem(WATCHLIST_KEY);
  const next = report(first + DAY, { commits: [first + DAY] });
  const interrupted = { ...next, coverage: { ...next.coverage, releases: false } };
  const options = { preserveOnIncomplete: true };
  assert.equal(recordWatchedObservation(local, repo, interrupted, options), false);
  assert.equal(local.getItem(WATCHLIST_KEY), original);
  assert.equal(recordWatchedObservation(local, repo, next, options), true);
  assert.equal(readWatchlist(local)[0].last.observedAt, iso(first + DAY));

  const fresh = storage();
  addWatchedRepo(fresh, repo);
  assert.equal(recordWatchedObservation(fresh, repo, interrupted, options), true);
  const { last } = readWatchlist(fresh)[0];
  assert.equal(last.commits, 1);
  assert.equal(last.releases, null);
  assert.equal(last.releasesComplete, false);
});

test('retention notices require a valid matching observation including the saved week', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first));
  const original = local.getItem(WATCHLIST_KEY);
  const [entry] = readWatchlist(local);
  const key = savedObservationKey(entry);
  assert.ok(key);
  assert.equal(savedObservationKey(JSON.parse(original)[0]), key);
  for (const invalid of [undefined, { repo, last: null }, { repo, last: { observedAt: iso(first) } },
    { repo: 'fixture/other', last: entry.last }]) assert.equal(savedObservationKey(invalid), null);
  entry.last.week.commits = 1;
  assert.notEqual(savedObservationKey(entry), key);
  assert.equal(local.getItem(WATCHLIST_KEY), original);
});

test('backup files contain names only, merge duplicates and preserve existing observations', () => {
  const local = storage();
  addWatchedRepo(local, repo, { ...report(first), token: 'private-input', repositoryId: 13 });
  const initial = readWatchlist(local)[0];
  assert.deepEqual(JSON.parse(exportWatchlist(local)), { schema: 1, repositories: [repo] });
  const file = JSON.stringify({ schema: 1, repositories: ['https://github.com/Fixture/Project', 'ALPHA/Repo', 'alpha/repo'] });
  assert.deepEqual(importWatchlist(local, file), { added: 1, existing: 1 });
  const restored = { repo: 'alpha/repo', last: null, restored: true };
  assert.deepEqual(readWatchlist(local), [initial, restored]);
  assert.deepEqual(JSON.parse(exportWatchlist(local)), { schema: 1, repositories: [repo, restored.repo] });
  assert.deepEqual(importWatchlist(local, file), { added: 0, existing: 2 });
  assert.deepEqual(readWatchlist(local), [initial, restored]);
  assert.equal(recordWatchedObservation(local, restored.repo, { ...report(first + DAY), repo: restored.repo }), true);
  const analyzed = readWatchlist(local)[1];
  assert.equal(analyzed.last.observedAt, iso(first + DAY));
  assert.equal(analyzed.restored, undefined);
});

test('invalid or oversized merges leave the stored watchlist untouched', () => {
  const local = storage();
  for (let i = 0; i < MAX_WATCHLIST; i++) addWatchedRepo(local, `fixture/repo-${i}`);
  const before = local.getItem(WATCHLIST_KEY);
  for (const data of [
    { schema: 2, repositories: ['new/repo'] },
    { schema: 1, repositories: ['new/repo'], token: 'unsupported' },
    { schema: 1, repositories: ['new/repo', 'https://github.com/a/b/tree/main'] },
    { schema: 1, repositories: ['new/repo'] }
  ]) {
    assert.throws(() => importWatchlist(local, JSON.stringify(data)));
    assert.equal(local.getItem(WATCHLIST_KEY), before);
  }
});

test('mixed case clone URLs keep the watchlist and its previous observation readable', () => {
  const local = storage();
  addWatchedRepo(local, repo, report(first, { commits: [first] }));
  const [saved] = readWatchlist(local);
  assert.ok(saved.last);
  assert.equal(addWatchedRepo(local, 'https://github.com/Fixture/Other.GiT'), 'fixture/other');
  assert.deepEqual(readWatchlist(local)[0], saved);
  assert.deepEqual(JSON.parse(exportWatchlist(local)).repositories, [repo, 'fixture/other']);
  const original = local.getItem(WATCHLIST_KEY);
  assert.throws(() => addWatchedRepo(local, 'fixture/other.GIT'), /already/);
  assert.throws(() => addWatchedRepo(local, 'fixture/next.git.GIT'));
  assert.throws(() => importWatchlist(local, JSON.stringify({
    schema: 1, repositories: ['fixture/new', 'fixture/next.Git.git']
  })));
  assert.equal(local.getItem(WATCHLIST_KEY), original);
});

test('weekly export counts freshness only for included weeks at the seven-day boundary', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);
  const add = (name, end, options) => {
    const project = `fixture/${name}`;
    addWatchedRepo(local, project, { ...report(end, options), repo: project });
  };
  add('legacy', first - DAY);
  const entries = readWatchlist(local);
  delete entries[0].last.week;
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  addWatchedRepo(local, 'fixture/unobserved');
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  add('boundary', first);
  add('older', first - 1, { complete: false });
  add('recent', now - DAY, { commits: [now - DAY] });
  add('future', now + 1);
  const before = local.getItem(WATCHLIST_KEY);
  const content = exportWatchlistWeeklySummary(local, now);
  const header = content.split('\n\n')[0];
  assert.ok(header.includes('Saved weekly observations: 2 within the last 7 days · 1 older than 7 days · 1 with unknown age'));
  assert.ok(header.includes('Projects without saved weeks omitted: 2'));
  assert.ok(header.includes('1 with observed activity · 2 with confirmed zero activity · 1 with unknown activity'));
  assert.doesNotMatch(content, /fixture\/(legacy|unobserved)/);
  assert.equal(content.match(/Observation within the last 7 days\./g).length, 2);
  assert.equal(content.match(/Observation older than 7 days\./g).length, 1);
  assert.equal(content.match(/Observation age unknown\./g).length, 1);

  const later = exportWatchlistWeeklySummary(local, now + 1);
  assert.ok(later.split('\n\n')[0].includes('Saved weekly observations: 2 within the last 7 days · 2 older than 7 days · 0 with unknown age'));
  assert.equal(later.match(/Observation older than 7 days\./g).length, 2);
  assert.doesNotMatch(later, /Observation age unknown\./);
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly export counts each partially collected project once among included weeks', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);
  const entry = (name, end, commits, releases, commitsComplete, releasesComplete) => {
    const project = `fixture/${name}`;
    return { repo: project, last: {
      repo: project, branch: 'main', observedAt: iso(end),
      commits, releases, commitsComplete, releasesComplete,
      week: { since: iso(end - 7 * DAY), commits, releases }
    } };
  };
  const legacy = entry('legacy', first, 1, null, false, false);
  delete legacy.last.week;
  const entries = [legacy, { repo: 'fixture/unobserved', last: null }];
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  entries.push(entry('quiet', first, 0, 0, true, true));
  local.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  const completeHeader = exportWatchlistWeeklySummary(local, now).split('\n\n')[0];
  assert.match(completeHeader, /^Projects with incomplete commit or release collection: 0$/m);

  entries.push(
    entry('active', first + DAY, 2, 0, true, true),
    entry('partial-commits', first - 1, 1, 0, false, true),
    entry('partial-releases', first + 2 * DAY, 0, null, true, false),
    entry('partial-both', first + 3 * DAY, 3, 1, false, false)
  );
  entries.at(-1).last.unrelated = 'excluded-fixture-field';
  const before = JSON.stringify(entries);
  local.setItem(WATCHLIST_KEY, before);
  const content = exportWatchlistWeeklySummary(local, now);
  const header = content.split('\n\n')[0];
  assert.match(header, /^Projects with incomplete commit or release collection: 3$/m);
  assert.ok(header.includes('3 with observed activity · 1 with confirmed zero activity · 1 with unknown activity'));
  assert.ok(header.includes('Projects without saved weeks omitted: 2'));
  assert.ok(header.includes('4 within the last 7 days · 1 older than 7 days · 0 with unknown age'));
  assert.ok(content.includes('Commits: 1 observed (incomplete)\nPublic releases: 0 (complete)'));
  assert.ok(content.includes('Commits: 0 (complete)\nPublic releases: Unknown (incomplete)'));
  assert.ok(content.includes('Commits: 3 observed (incomplete)\nPublic releases: 1 observed (incomplete)'));
  assert.doesNotMatch(content, /fixture\/(legacy|unobserved)|excluded-fixture-field/);
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly exports attach release details only to matching evidence within each saved UTC window', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  const snapshot = report(first, { releases: [first - 2 * DAY, first - DAY] });
  snapshot.releases[1].name = 'Different candidate';
  snapshot.releases[1].prerelease = true;
  addWatchedRepo(local, repo, snapshot);
  const entries = readWatchlist(local);
  const { last } = entries[0];
  assert.equal(last.week.release, snapshot.releases[0].url);
  assert.equal(last.latestRelease.url, snapshot.releases[1].url);

  const addRelease = (name, end, date) => {
    const project = `fixture/${name}`;
    const url = `https://github.com/${project}/releases/tag/v1`;
    const saved = {
      repo: project, branch: 'main', observedAt: iso(end),
      commits: 0, releases: 1, commitsComplete: true, releasesComplete: true,
      week: { since: iso(end - 7 * DAY), commits: 0, releases: 1, release: url }
    };
    if (date !== null) saved.latestRelease = {
      date: iso(date), name: `${name} candidate`, url, prerelease: true, unrelated: 'excluded-release-field'
    };
    entries.push({ repo: project, last: saved });
    return url;
  };
  const matching = addRelease('matching', first + DAY, first - 6 * DAY);
  const legacy = addRelease('legacy', first - DAY, null);
  const outside = addRelease('outside', first, first - 7 * DAY - 1);
  const future = addRelease('future', first, first + 1);
  const atEnd = addRelease('boundary', first, first);
  const before = JSON.stringify(entries);
  local.setItem(WATCHLIST_KEY, before);

  const content = exportWatchlistWeeklySummary(local, now);
  const evidence = content.split('\n').filter(line => /^(Observed release:|Latest observed )/.test(line));
  assert.deepEqual(evidence, [
    `Observed release: ${snapshot.releases[0].url}`,
    `Latest observed prerelease: matching candidate · ${iso(first - 6 * DAY)} · ${matching}`,
    `Observed release: ${legacy}`,
    `Observed release: ${outside}`,
    `Observed release: ${future}`,
    `Latest observed prerelease: boundary candidate · ${iso(first)} · ${atEnd}`
  ]);
  assert.ok(!content.includes(snapshot.releases[1].url));
  assert.doesNotMatch(content, /Different candidate|outside candidate|future candidate|excluded-release-field/);
  assert.equal(exportWatchlistWeeklySummary(local, now + DAY).includes(`Observed release: ${snapshot.releases[0].url}`), true);
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly export treats observations from a different repository as missing without changing storage', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  const end = first - DAY;
  const snapshot = report(end, { commits: [end], releases: [end], complete: false });
  snapshot.releases[0].name = 'Unrelated candidate';
  snapshot.releases[0].prerelease = true;
  addWatchedRepo(local, repo, snapshot);
  const [entry] = readWatchlist(local);
  const mismatched = { repo: 'fixture/watched', last: entry.last };
  assert.equal(savedObservationKey(mismatched), null);
  assert.equal(savedWatchlistObservation(mismatched.last, mismatched.repo), null);
  assert.equal(savedWatchlistObservation(entry.last, entry.repo).repo, entry.repo);
  assert.ok(savedWatchlistObservation(mismatched.last).week.commit);
  assert.equal(savedWatchlistObservation(mismatched.last).week.release, snapshot.releases[0].url);
  const onlyMismatch = JSON.stringify([mismatched]);
  local.setItem(WATCHLIST_KEY, onlyMismatch);
  assert.equal(exportWatchlistWeeklySummary(local, now), null);
  assert.equal(local.getItem(WATCHLIST_KEY), onlyMismatch);

  const quiet = 'fixture/quiet';
  const legacy = { repo: quiet, last: {
    repo: quiet, branch: 'main', observedAt: iso(first),
    commits: 0, releases: 0, commitsComplete: true, releasesComplete: true,
    week: { since: iso(first - 7 * DAY), commits: 0, releases: 0 }
  } };
  const mixed = JSON.stringify([mismatched, legacy]);
  local.setItem(WATCHLIST_KEY, mixed);
  const content = exportWatchlistWeeklySummary(local, now);
  assert.ok(content.includes('0 with observed activity · 1 with confirmed zero activity · 0 with unknown activity'));
  assert.ok(content.includes('Saved weekly observations: 1 within the last 7 days · 0 older than 7 days · 0 with unknown age'));
  assert.match(content, /^Projects with incomplete commit or release collection: 0$/m);
  assert.match(content, /^Projects without saved weeks omitted: 1$/m);
  assert.ok(content.includes(`${quiet} · main`));
  assert.ok(content.includes(`UTC window: ${iso(first - 7 * DAY)} through ${iso(first)}`));
  assert.ok(content.includes('Commits: 0 (complete)\nPublic releases: 0 (complete)'));
  assert.doesNotMatch(content, /fixture\/(watched|project)|Unrelated candidate|Observed commit:|Observed release:|Latest observed/);
  assert.ok(!content.includes(snapshot.commits[0].sha));
  assert.ok(!content.includes(snapshot.releases[0].url));
  assert.ok(!content.includes(iso(end)));
  assert.equal(local.getItem(WATCHLIST_KEY), mixed);

  local.setItem(WATCHLIST_KEY, onlyMismatch);
  assert.equal(exportWatchlistWeeklySummary(local, now + DAY), null);
  assert.equal(local.getItem(WATCHLIST_KEY), onlyMismatch);
});

test('saved weeks suppress conflicting zero-count links but keep partial evidence and older releases', () => {
  const url = `https://github.com/${repo}/releases/tag/previous`;
  const last = {
    repo, branch: 'main', observedAt: iso(first), commits: 1, releases: 1,
    commitsComplete: true, releasesComplete: true,
    week: { since: iso(first - 7 * DAY), commits: 0, releases: 0, commitSha: 'c'.repeat(40), release: url },
    latestRelease: { name: 'Previous', date: iso(first - 7 * DAY), url }
  };
  const before = JSON.stringify(last);
  const quiet = savedWatchlistObservation(last);
  assert.equal(quiet.week.commit, null);
  assert.equal(quiet.week.release, null);
  assert.equal(quiet.latestRelease, null);
  const prior = savedWatchlistObservation({ ...last, latestRelease: { ...last.latestRelease, date: iso(first - 7 * DAY - 1) } });
  assert.equal(prior.latestRelease.url, url);
  assert.equal(prior.week.release, null);
  const partial = savedWatchlistObservation({ ...last, commitsComplete: false, releasesComplete: false });
  assert.equal(partial.week.commit, `https://github.com/${repo}/commit/${last.week.commitSha}`);
  assert.equal(partial.week.release, url);
  assert.equal(partial.latestRelease.url, url);
  assert.equal(JSON.stringify(last), before);
});

test('refreshes ignore mismatched saved observations for identity, recency and change comparisons', () => {
  const local = storage();
  const watched = 'fixture/watched';
  addWatchedRepo(local, repo, { ...report(first, { commits: [first] }), repositoryId: 13 });
  const [entry] = readWatchlist(local);
  const mixed = JSON.stringify([{ repo: watched, last: entry.last }]);
  local.setItem(WATCHLIST_KEY, mixed);

  const unrelated = { ...report(first + DAY), repositoryId: 13 };
  assert.equal(recordWatchedObservation(local, repo, unrelated), false);
  assert.equal(local.getItem(WATCHLIST_KEY), mixed);
  assert.equal(exportWatchlistWeeklySummary(local, first + DAY), null);

  const current = { ...report(first - DAY), repo: watched, repositoryId: 14 };
  assert.equal(recordWatchedObservation(local, watched, current), true);
  const [updated] = readWatchlist(local);
  assert.equal(updated.repo, watched);
  assert.equal(updated.last.repo, watched);
  assert.equal(updated.last.repositoryId, 14);
  assert.equal(updated.last.observedAt, current.fetchedAt);
  assert.equal(updated.last.change, null);
  assert.equal(updated.last.week.rateDelta, null);
  const content = exportWatchlistWeeklySummary(local, first);
  assert.ok(content.includes(`${watched} · main`));
  assert.ok(content.includes('Commits: 0 (complete)'));
  assert.doesNotMatch(content, /fixture\/project|Since previous observation|Daily rate change/);
});

test('weekly export suppresses release evidence only for confirmed zero-release weeks', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  const entry = (name, end, releases, releasesComplete, details) => {
    const project = `fixture/${name}`;
    const url = `https://github.com/${project}/releases/tag/v1`;
    const last = {
      repo: project, branch: 'main', observedAt: iso(end),
      commits: 0, releases: 1, commitsComplete: true, releasesComplete,
      week: { since: iso(end - 7 * DAY), commits: 0, releases, release: url }
    };
    if (details) last.latestRelease = {
      date: iso(end), name: `${name} candidate`, url, prerelease: true,
      unrelated: 'excluded-release-detail'
    };
    return { repo: project, last };
  };
  const zero = entry('zero', first, 0, true, true);
  const zeroLegacy = entry('zero-legacy', first - DAY, 0, true, false);
  const positive = entry('positive', first + DAY, 1, true, true);
  const legacy = entry('legacy', first, 1, true, false);
  const partial = entry('partial', first + 2 * DAY, 0, false, false);
  const before = JSON.stringify([zero, zeroLegacy, positive, legacy, partial]);
  local.setItem(WATCHLIST_KEY, before);

  const content = exportWatchlistWeeklySummary(local, now);
  const [, zeroText, zeroLegacyText, positiveText, legacyText, partialText] = content.split('\n\n');
  for (const section of [zeroText, zeroLegacyText]) {
    assert.ok(section.includes('Public releases: 0 (complete)'));
    assert.doesNotMatch(section, /Latest observed |Observed release:|candidate|\/releases\/tag\//);
  }
  assert.ok(positiveText.includes('Public releases: 1 (complete)'));
  assert.ok(positiveText.includes(`Latest observed prerelease: positive candidate · ${iso(first + DAY)} · ${positive.last.week.release}`));
  assert.ok(legacyText.includes(`Observed release: ${legacy.last.week.release}`));
  assert.ok(partialText.includes('Public releases: Unknown (incomplete)'));
  assert.ok(partialText.includes(`Observed release: ${partial.last.week.release}`));
  assert.doesNotMatch(content, /excluded-release-detail/);
  assert.ok(!exportWatchlistWeeklySummary(local, now + DAY).includes(zero.last.week.release));
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly export suppresses commit evidence only for confirmed zero-commit weeks', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  const entry = (name, end, commits, commitsComplete, digit) => {
    const project = `fixture/${name}`;
    return { repo: project, last: {
      repo: project, branch: 'main', observedAt: iso(end),
      commits: 3, releases: 0, commitsComplete, releasesComplete: true,
      week: { since: iso(end - 7 * DAY), commits, releases: 0, commitSha: digit.repeat(40) }
    } };
  };
  const zero = entry('zero', first, 0, true, 'a');
  const positive = entry('positive', first + DAY, 2, true, 'b');
  const partial = entry('partial', first - DAY, 1, false, 'c');
  const unknown = entry('unknown', first + 2 * DAY, 0, false, 'd');
  const missing = entry('missing-count', first + 3 * DAY, null, false, 'e');
  zero.last.week.unrelated = 'excluded-commit-field';
  const entries = [zero, positive, partial, unknown, missing];
  const before = JSON.stringify(entries);
  local.setItem(WATCHLIST_KEY, before);

  const content = exportWatchlistWeeklySummary(local, now);
  const [, zeroText, positiveText, partialText, unknownText, missingText] = content.split('\n\n');
  assert.ok(zeroText.includes(`${zero.repo} · main`));
  assert.ok(zeroText.includes('Commits: 0 (complete)'));
  assert.doesNotMatch(zeroText, /Observed commit:|\/commit\//);
  assert.ok(!content.includes(zero.last.week.commitSha));
  assert.doesNotMatch(content, /excluded-commit-field/);
  for (const [saved, section, count] of [
    [positive, positiveText, '2 (complete)'],
    [partial, partialText, '1 observed (incomplete)'],
    [unknown, unknownText, 'Unknown (incomplete)'],
    [missing, missingText, 'Unknown (incomplete)']
  ]) {
    assert.ok(section.includes(`${saved.repo} · main`));
    assert.ok(section.includes(`UTC window: ${saved.last.week.since} through ${saved.last.observedAt}`));
    assert.ok(section.includes(`Commits: ${count}`));
    assert.ok(section.includes(`Observed commit: https://github.com/${saved.repo}/commit/${saved.last.week.commitSha}`));
  }
  const later = exportWatchlistWeeklySummary(local, now + DAY);
  assert.ok(!later.includes(zero.last.week.commitSha));
  assert.equal(later.match(/^Observed commit:/gm).length, 4);
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly exports treat clipped legacy changes as incomplete without altering saved weeks', () => {
  const local = storage();
  const now = first + 7 * DAY;
  assert.equal(exportWatchlistWeeklySummary(local, now), null);

  const entry = (project, end, commits, releases, clipped) => ({
    repo: project, last: {
      repo: project, branch: 'main', observedAt: iso(end),
      commits, releases, commitsComplete: true, releasesComplete: true,
      week: { since: iso(end - 7 * DAY), commits, releases },
      change: {
        previousAt: iso(end - (clipped ? 31 : 7) * DAY), clipped,
        commits, releases, commitsComplete: true, releasesComplete: true
      }
    }
  });
  const zero = entry(repo, first, 0, 0, true);
  const positive = entry('fixture/positive', first + DAY, 3, 2, true);
  const complete = entry('fixture/complete', first + 2 * DAY, 0, 1, false);
  const changed = entry('fixture/changed', first - DAY, 0, 0, false);
  changed.last.change = { previousAt: iso(first - 8 * DAY), differentSource: true };
  zero.last.change.unrelated = 'excluded-change-field';
  const before = JSON.stringify([zero, positive, complete, changed]);
  local.setItem(WATCHLIST_KEY, before);

  const content = exportWatchlistWeeklySummary(local, now);
  const [header, zeroText, positiveText, completeText, changedText] = content.split('\n\n');
  assert.ok(header.includes('2 with observed activity · 2 with confirmed zero activity · 0 with unknown activity'));
  assert.match(header, /^Projects with incomplete commit or release collection: 0$/m);
  assert.ok(zeroText.includes('Commits: 0 (complete)\nPublic releases: 0 (complete)'));
  assert.ok(zeroText.includes(`Since previous observation at ${zero.last.change.previousAt}: Unknown (incomplete) commits · Unknown (incomplete) public releases`));
  assert.ok(positiveText.includes('Commits: 3 (complete)\nPublic releases: 2 (complete)'));
  assert.ok(positiveText.includes(`Since previous observation at ${positive.last.change.previousAt}: 3 observed (incomplete) commits · 2 observed (incomplete) public releases`));
  for (const section of [zeroText, positiveText]) {
    assert.ok(section.includes('Earlier dates are outside the current collection.'));
    assert.doesNotMatch(section, /^Since previous observation .*\(complete\)/m);
  }
  assert.ok(completeText.includes(`Since previous observation at ${complete.last.change.previousAt}: 0 (complete) commits · 1 (complete) public releases`));
  assert.ok(changedText.includes(`Change since ${changed.last.change.previousAt}: Unknown (default branch or repository changed)`));
  assert.doesNotMatch(changedText, /Since previous observation/);
  assert.doesNotMatch(completeText + changedText, /Earlier dates are outside the current collection/);
  assert.doesNotMatch(content, /excluded-change-field/);
  assert.equal(local.getItem(WATCHLIST_KEY), before);

  const interrupted = report(now, { commits: [now], complete: false });
  assert.equal(recordWatchedObservation(local, repo, interrupted, { preserveOnIncomplete: true }), false);
  assert.equal(exportWatchlistWeeklySummary(local, now), content);
  const later = exportWatchlistWeeklySummary(local, now + DAY);
  assert.equal(later.split('\n\n')[1].includes('Unknown (incomplete) commits · Unknown (incomplete) public releases'), true);
  assert.equal(local.getItem(WATCHLIST_KEY), before);
});

test('weekly exports detect changes beyond 30 days even when saved clipping flags are false', () => {
  const local = storage();
  const entry = (project, elapsed, commits, releases) => ({
    repo: project, last: {
      repo: project, branch: 'main', observedAt: iso(first),
      commits, releases, commitsComplete: true, releasesComplete: true,
      week: { since: iso(first - 7 * DAY), commits, releases },
      change: {
        previousAt: iso(first - elapsed), clipped: false,
        commits, releases, commitsComplete: true, releasesComplete: true
      }
    }
  });
  const boundary = entry(repo, 30 * DAY, 0, 0);
  const older = entry('fixture/older', 30 * DAY + 1, 0, 0);
  const positive = entry('fixture/positive', 31 * DAY, 2, 1);
  assert.deepEqual(savedWatchlistObservation(boundary.last).change, boundary.last.change);
  for (const { last } of [older, positive]) {
    assert.deepEqual(savedWatchlistObservation(last).change, {
      ...last.change, clipped: true, commitsComplete: false, releasesComplete: false
    });
  }
  const before = JSON.stringify([boundary, older, positive]);
  local.setItem(WATCHLIST_KEY, before);

  for (const now of [first, first + 8 * DAY]) {
    const content = exportWatchlistWeeklySummary(local, now);
    const [header, boundaryText, olderText, positiveText] = content.split('\n\n');
    assert.ok(olderText.includes(`Since previous observation at ${older.last.change.previousAt}: Unknown (incomplete) commits · Unknown (incomplete) public releases`));
    assert.ok(positiveText.includes(`Since previous observation at ${positive.last.change.previousAt}: 2 observed (incomplete) commits · 1 observed (incomplete) public releases`));
    assert.ok(boundaryText.includes(`Since previous observation at ${boundary.last.change.previousAt}: 0 (complete) commits · 0 (complete) public releases`));
    assert.doesNotMatch(boundaryText, /Earlier dates are outside the current collection/);
    for (const section of [olderText, positiveText]) {
      assert.ok(section.includes('Earlier dates are outside the current collection.'));
    }
    assert.ok(olderText.includes('Commits: 0 (complete)\nPublic releases: 0 (complete)'));
    assert.ok(header.includes('1 with observed activity · 2 with confirmed zero activity · 0 with unknown activity'));
    assert.match(header, /^Projects with incomplete commit or release collection: 0$/m);
    assert.equal(local.getItem(WATCHLIST_KEY), before);
  }
});
