import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DAY } from '../src/core.js';
import { previewWatch, watchMessages, watchText, watchWindow } from '../src/watch.js';
import { runWatch } from '../scripts/watch.mjs';

const now = Date.parse('2027-01-04T00:00:00.000Z');
const window = watchWindow(now);
const iso = time => new Date(time).toISOString();
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const metadata = (full_name, id) => ({ full_name, id, default_branch: 'next/dev', private: false });
const commit = (digit, time, message = 'Update') => ({ sha: digit.repeat(40), commit: { message, committer: { date: iso(time) } } });
const release = (id, time) => ({ id, published_at: iso(time), name: 'v' + id, html_url: 'https://github.com/a/b/releases/tag/v' + id });

function api(reply) {
  const calls = [];
  const fetcher = async (input, options) => {
    const url = new URL(input);
    calls.push({ url, options });
    const [, , owner, name, kind] = url.pathname.split('/');
    const repo = owner + '/' + name;
    return reply?.(kind, repo, url) ?? json(kind ? [] : metadata(repo));
  };
  return { window, fetcher, calls };
}

test('the archived Vite week keeps the headline commit and all three release sources in both languages', async () => {
  const archive = JSON.parse(await readFile(new URL('../assets/examples/vitejs-vite.json', import.meta.url)));
  const source = api(kind => {
    if (kind === 'commits') return json([commit('a', Date.parse('2026-11-04T05:00:00Z'), 'fix: example')]);
    if (kind === 'releases') return json(archive.releases.map(r =>
      ({ id: r.id, published_at: r.date, name: r.name, html_url: r.url, prerelease: r.prerelease })));
  });
  source.window = watchWindow(Date.parse('2026-11-09T00:00:00Z'), true);
  const data = await previewWatch([archive.repo], source);
  const [project] = data.projects;
  assert.deepEqual(project.highlights.map(h => h.title), ['create-vite@9.3.4', 'plugin-legacy@8.2.4', 'example']);
  const url = 'https://github.com/vitejs/vite/releases/tag/v8.3.6';
  for (const lang of ['en', 'ko']) {
    const text = watchText(data, lang);
    assert.equal(text.split(url).length, 2);
    assert.doesNotMatch(text, /v8\.3\.7/);
  }
  assert.deepEqual(project.additionalReleases.map(item => item.url), [url]);
  assert.equal(source.calls.length, 3);
});

test('extra prereleases retain incomplete coverage and every URL exactly once across message parts', async () => {
  const rows = Array.from({ length: 55 }, (_, i) => ({
    ...release(900 + i, now - i), name: 'Release ' + i + '🌱'.repeat(80), prerelease: true
  }));
  const source = api((kind, repo, url) => {
    if (kind === 'releases') return url.searchParams.get('page') === '2' ? json({}, 502)
      : json([...rows, rows[0]], 200, { link: '<next>; rel="next"' });
  });
  const data = await previewWatch(['a/b'], source);
  assert.equal(data.complete, false);
  for (const lang of ['ko', 'en']) {
    const parts = watchMessages(data, lang);
    assert.ok(parts.length > 1);
    for (const part of parts) {
      assert.ok(part.length <= 4096);
      assert.match(part, /55\+|55건 이상/);
      assert.match(part, /a\/b/);
    }
    for (const row of rows) assert.equal(parts.filter(part => part.includes('\n' + row.html_url)).length, 1);
    assert.equal(parts.join('\n').split('/releases/tag/').length - 1, 55);
  }
  assert.equal(source.calls.length, 4);
});

test('one seven-day window uses only the default branch, unique records and the latest in-range titles', async () => {
  const source = api(kind => {
    if (kind === 'commits') return json([commit('a', window.start), commit('a', window.start),
      commit('b', now, 'Last\nbody'), commit('c', window.start - 1), commit('d', now + 1)]);
    if (kind === 'releases') return json([release(1, window.start), release(1, window.start),
      { ...release(2, now), prerelease: true }, { ...release(3, now), draft: true }, release(4, now + 1)]);
  });
  const result = await previewWatch(['a/b'], source);
  assert.equal(result.complete, true);
  assert.equal(source.calls.length, 3);
  const { url, options } = source.calls[1];
  assert.equal(url.searchParams.get('sha'), 'next/dev');
  assert.equal(Date.parse(url.searchParams.get('since')), window.start);
  assert.equal(Date.parse(url.searchParams.get('until')), now);
  assert.equal(options.credentials, 'omit');
  assert.deepEqual(options.headers, { Accept: 'application/vnd.github+json' });
  assert.equal(result.projects[0].totals, 'Commits 2 · Public releases 2');
  const text = watchText(result);
  assert.match(text, /Complete\nPrerelease · v2\nhttps:\/\/github.com\/a\/b\/releases\/tag\/v2\nRelease · v1\nhttps:\/\/github.com\/a\/b\/releases\/tag\/v1\nCommit · Last\nhttps:\/\/github.com\/a\/b\/commit\/b{40}$/);
  assert.doesNotMatch(text, /body|Update|v3/);
});

test('confirmed empty, partial, and private or missing repositories are distinct in the preview and the copy', async () => {
  const source = api((kind, repo) => {
    if (repo === 'a/missing') return json({}, 404);
    if (repo === 'a/partial' && kind === 'commits') return json({}, 500);
  });
  const data = await previewWatch(['a/zero', 'a/partial', 'a/missing'], source);
  assert.equal(data.complete, false);
  assert.deepEqual(data.projects.map(p => p.totals), ['Commits 0 · Public releases 0', 'Commits Unknown · Public releases 0', undefined]);
  assert.match(data.projects[2].status, /404.*public/);
  assert.equal(watchText(data).match(/No commits or public releases/g).length, 1);
  assert.match(watchText(data), /Incomplete collection/);
  const denied = api(() => json({ ...metadata('a/b'), private: true }));
  assert.match(watchText(await previewWatch(['a/b'], denied)), /Private repository/);
  assert.equal(denied.calls.length, 1);
});

test('page failures and unusable timestamps keep observed evidence as a lower bound', async () => {
  const source = api((kind, repo, url) => {
    if (kind === 'commits') return url.searchParams.get('page') === '1'
      ? json([commit('a', now)], 200, { link: '<next>; rel="next"' }) : json({}, 502);
    if (kind === 'releases') return json([{ published_at: 'invalid' }]);
  });
  const data = await previewWatch(['a/b'], source);
  assert.match(watchText(data), /Commits 1\+ · Public releases Unknown\nIncomplete collection\nCommit · Update/);
  assert.equal(data.complete, false);
});

test('selection rejects oversize lists before requests and counts canonical names and renamed aliases once', async () => {
  const source = api((kind, repo) => !kind ? json(metadata(repo === 'a/old' ? 'a/b' : repo, 19)) : undefined);
  await assert.rejects(previewWatch([], source), /1 to 3/);
  await assert.rejects(previewWatch(['a/b', 'a/c', 'a/d', 'a/e'], source), /1 to 3/);
  assert.equal(source.calls.length, 0);
  const result = await previewWatch(['A/B', 'https://github.com/a/b.git', 'a/old', 'a/c'], source);
  assert.equal(result.projects.length, 1);
  assert.deepEqual(result.projects[0].aliases, ['a/old', 'a/c']);
  assert.equal(source.calls.length, 5);
  const changed = await previewWatch(['a/b'], { ...source, identities: new Map([['a/b', 27]]) });
  assert.equal(changed.complete, false);
  assert.match(watchText(changed), /identity differs/);
  assert.equal(source.calls.length, 6);
  const renamed = await previewWatch(['a/old', 'a/b'], source);
  assert.equal(source.calls.length, 9);
  assert.deepEqual(renamed.projects.map(p => p.aliases), [['a/old']]);
});

test('source titles stay on one line and the copy preserves the complete long GitHub release URL', async () => {
  const source = api(kind => {
    if (kind === 'commits') return json([commit('a', now, 'Fix\r\u001b[1m\u202e issue\nbody')]);
    if (kind === 'releases') return json([{ ...release(1, now), name: 'v1\nextra',
      html_url: 'https://github.com/a/b/releases/tag/' + 'x'.repeat(500) }]);
  });
  const data = await previewWatch(['a/b'], source);
  assert.match(watchText(data), /Release · v1 extra\nhttps:\/\/github.com\/a\/b\/releases\/tag\/x{500}\nCommit · Fix/);
  assert.doesNotMatch(watchText(data), /[\r\u001b\u202e]|body/);
  assert.match(data.projects[0].highlights[0].url, /tag\/x{500}$/);
});

test('observed releases and tagged fixes or features outrank documentation, releases mentioned in commits and automation', async () => {
  const source = api(kind => {
    if (kind === 'releases') return json([{ ...release(1, now), tag_name: 'v2.7', name: 'Spring edition' }]);
    if (kind === 'commits') return json([commit('a', now, 'docs: help'), commit('b', now - 1, 'release: v9'),
      commit('c', now - 2, 'fix(ui): wrap titles'), commit('d', now - 3, 'fix(ui): wrap titles'),
      commit('e', now - 4, 'feat: export plain text'), commit('f', now - 5, 'test: add coverage')]);
  });
  const data = await previewWatch(['a/b'], source);
  const [project] = data.projects;
  assert.equal(project.totals, 'Commits 6 · Public releases 1');
  assert.deepEqual(project.highlights.map(h => [h.label, h.title]),
    [['Release', 'v2.7 · Spring edition'], ['New feature', 'export plain text'], ['Bug fix', 'ui · wrap titles']]);
  assert.match(project.highlights[2].url, /commit\/c{40}$/);
  assert.doesNotMatch(watchText(data), /v9|help|coverage/);
});

test('plain titles stay unclassified and distinct even when a merge and documentation are newer', async () => {
  const titles = ['Merge pull request #12', 'docs: notes', 'Open saved reports', 'Open saved reports',
    'Wrap narrow screens', 'Export comparisons', 'Older work'];
  const source = api(kind => kind === 'commits'
    ? json(titles.map((title, i) => commit(String(i), now - i, title))) : undefined);
  const data = await previewWatch(['a/b'], source);
  assert.deepEqual(data.projects[0].highlights.map(item => [item.label, item.title]),
    [['Commit', titles[2]], ['Commit', titles[4]], ['Commit', titles[5]]]);
  assert.equal(data.projects[0].totals, 'Commits 7 · Public releases 0');
  assert.match(data.projects[0].highlights[0].url, /commit\/2{40}$/);
  assert.doesNotMatch(watchText(data), /Merge pull|New feature|Bug fix|Older work/);
});

test('a documentation, test and automation week is described without inventing a feature', async () => {
  const source = api(kind => kind === 'commits' ? json([commit('a', now, 'docs: guide'), commit('b', now, 'test: fixtures'),
    { ...commit('c', now, 'fix: bump dependencies'), author: { login: 'update[bot]' } }]) : undefined);
  const text = watchText(await previewWatch(['a/b'], source));
  assert.match(text, /Observed commits only cover documentation, tests, automation\./);
  assert.match(text, /Documentation · guide/);
  assert.match(text, /Tests · fixtures/);
  assert.match(text, /Automation · fix: bump dependencies/);
  assert.doesNotMatch(text, /New feature|Bug fix|No commits/);
});

test('when neither collection succeeds the summary explicitly states failure', async () => {
  const data = await previewWatch(['a/b'], api(kind => kind ? json({}, 503) : undefined));
  assert.equal(data.projects[0].status, 'Collection failed');
  assert.match(watchText(data), /Commits Unknown · Public releases Unknown/);
  assert.doesNotMatch(watchText(data), /No commits|Commits 0/);
});

test('three maximum-length names and Unicode excerpts keep all counts, status and intact release links in the copy', async () => {
  const repos = ['a', 'b', 'c'].map(letter => letter.repeat(39) + '/' + letter.repeat(100));
  const source = api((kind, repo) => {
    if (kind === 'commits') return json([commit('a', now, 'feat: ' + '🌲'.repeat(150)), commit('b', now, 'fix: ' + '🌱'.repeat(150))]);
    if (kind === 'releases') return json([{ ...release(1, now), tag_name: 'v8', name: '🌿'.repeat(100),
      html_url: 'https://github.com/' + repo + '/releases/tag/v8' }]);
  });
  const data = await previewWatch([...repos, 'https://github.com/' + repos[0] + '.GiT'], source);
  const text = watchText(data);
  const parts = watchMessages(data);
  assert.ok(parts.length > 1 && parts.every(part => part.length <= 4096));
  assert.equal(text.match(/Commits 2 · Public releases 1\nComplete/g).length, 3);
  assert.equal(text.match(/New feature · /g).length, 3);
  assert.equal(text.match(/Bug fix · /g).length, 3);
  assert.equal(source.calls.length, 9);
  for (const repo of repos) assert.ok(text.includes('https://github.com/' + repo + '/releases/tag/v8'));
});

test('an API block stops the remaining requests, with no false zeros or automatic retries', async () => {
  for (const status of [401, 403, 429]) {
    const source = api(kind => kind === 'commits' ? json({}, status) : undefined);
    const data = await previewWatch(['a/b', 'a/c', 'a/d'], source);
    assert.equal(data.complete, false);
    assert.match(watchText(data), new RegExp(String(status)));
    assert.match(watchText(data), /Commits Unknown · Public releases Unknown/);
    assert.equal(watchText(data).match(/Skipped/g).length, 2);
    assert.doesNotMatch(watchText(data), /No commits or public releases/);
    assert.equal(source.calls.length, 2);
  }
});

test('the last full UTC week crosses New Year and assigns a Monday boundary exactly once', async () => {
  const before = watchWindow(now - 1, true), current = watchWindow(now, true);
  assert.equal(iso(current.start), '2026-12-28T00:00:00.000Z');
  assert.equal(iso(current.end), '2027-01-03T23:59:59.999Z');
  assert.equal(before.end + 1, current.start);
  const source = api(kind => kind === 'commits' ? json([commit('a', current.start), commit('b', now)]) : undefined);
  for (const [period, count] of [[before, 0], [current, 1], [watchWindow(now + 7 * DAY, true), 1]]) {
    const data = await previewWatch(['a/b'], { ...source, window: period });
    assert.equal(data.projects[0].totals, 'Commits ' + count + ' · Public releases 0');
  }
});

async function workspace(t) {
  const directory = await mkdtemp(join(tmpdir(), 'memediff-watch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('CLI preview writes no report. Weekly failure can retry and only a complete set suppresses repeats', async t => {
  const directory = await workspace(t);
  let fail = true;
  const source = api((kind, repo) => fail && kind === 'releases' && repo === 'a/c' ? json({}, 500) : undefined);
  const run = (args, time = now) => runWatch(args, { ...source, directory, now: time });
  const args = ['--weekly', 'a/b', 'a/c'];
  assert.equal((await run(['a/b'])).complete, true);
  assert.deepEqual(await readdir(directory), []);
  assert.equal((await run(args)).complete, false);
  assert.deepEqual(await readdir(directory), []);
  fail = false;
  const success = await run(args);
  assert.equal(success.complete, true);
  assert.equal(await readFile(success.file, 'utf8'), success.text + '\n');
  const calls = source.calls.length;
  assert.equal((await run(['--weekly', 'A/C', 'a/b', 'a/b'], now + 6 * DAY)).skipped, true);
  assert.equal(source.calls.length, calls);
  assert.notEqual((await run(args, now + 7 * DAY)).file, success.file);
  assert.equal((await readdir(directory)).length, 2);
});

test('CLI preserves the later reset time across reruns, even with nonzero remaining quota', async t => {
  const directory = await workspace(t);
  t.mock.method(Date, 'now', () => now);
  const first = api(() => json({}, 429, { 'retry-after': '10', 'x-ratelimit-remaining': '12', 'x-ratelimit-reset': String(now / 1000 + 90) }));
  const args = ['--weekly', 'a/b'];
  assert.equal((await runWatch(args, { ...first, directory, now })).complete, false);
  const retry = api();
  assert.equal((await runWatch(args, { ...retry, directory, now: now + 60_000 })).complete, false);
  assert.equal(retry.calls.length, 0);
  assert.equal((await runWatch(args, { ...retry, directory, now: now + 90_000 })).complete, true);
  assert.equal(retry.calls.length, 3);
});

test('overlapping weekly runs do not start a second collection or remove the active lock', async t => {
  const directory = await workspace(t);
  const args = ['--weekly', 'a/b'];
  let second;
  const source = api(async kind => {
    if (kind) return json([]);
    try { await runWatch(args, { directory, now, fetcher: api().fetcher }); }
    catch (error) { second = error; }
    return json(metadata('a/b'));
  });
  const first = await runWatch(args, { ...source, directory, now });
  assert.match(second.message, /already running/);
  assert.equal(first.complete, true);
  assert.equal((await readdir(directory)).length, 1);
});
