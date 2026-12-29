import assert from 'node:assert/strict';
import test from 'node:test';
import { githubQuota } from '../src/github-quota.js';
import { fetchReport } from '../src/github.js';
import { searchRepositories } from '../src/discovery.js';

const now = Date.parse('2026-11-30T03:15:00Z');
const metadata = { full_name: 'fixture/quota', default_branch: 'main', private: false };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test('quota guidance recognizes delta seconds, HTTP dates and an exhausted primary reset', () => {
  const reset = String((now + 90_000) / 1000);
  const primary = githubQuota(new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset, 'retry-after': '60' }), now);
  assert.match(primary.guidance, /Retry after 60 seconds.*03:16:30 UTC/);
  assert.match(githubQuota(new Headers({ 'retry-after': new Date(now + 60000).toUTCString() }), now).guidance, /03:16:00 UTC/);
  assert.equal(githubQuota(new Headers({ 'x-ratelimit-remaining': 'bad', 'retry-after': '1/2' }), now).guidance, 'Retry time unavailable.');
});

test('quota exhaustion skips additional calls and does not confirm empty activity', async () => {
  const calls = [];
  const limits = [];
  const snapshot = await fetchReport('fixture/quota', '', { now, onRateLimit: message => limits.push(message), fetcher: async url => {
    calls.push(new URL(url).pathname);
    return json(metadata, 200, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.ceil((Date.now() + 60_000) / 1000)) });
  } });
  assert.deepEqual(calls, ['/repos/fixture/quota']);
  assert.equal(limits.length, 1);
  assert.match(limits[0], /Retry at/);
  assert.deepEqual([snapshot.coverage.commits, snapshot.coverage.releases], [false, false]);
  assert.equal(snapshot.evidence.length, 1);
});

test('a search throttle stops a queued report and uses the later server retry time', async t => {
  let wallTime = now;
  t.mock.method(Date, 'now', () => wallTime);
  const calls = [];
  const fetcher = async input => {
    const path = new URL(input).pathname;
    calls.push(path);
    if (path === '/search/repositories') return json({}, 429, {
      'retry-after': '60', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((now + 90_000) / 1000)
    });
    return json(path.endsWith('/quota') ? metadata : []);
  };
  const report = () => fetchReport('fixture/quota', '', { fetcher, now });
  await Promise.all([
    assert.rejects(searchRepositories('quota', { fetcher }), /429.*03:16:30 UTC/),
    assert.rejects(report(), /429.*03:16:30 UTC/)
  ]);
  wallTime += 60_000;
  await assert.rejects(report(), /03:16:30 UTC/);
  assert.deepEqual(calls, ['/search/repositories']);
  wallTime += 30_000;
  const resumed = await report();
  assert.equal(resumed.coverage.releases, true);
  assert.deepEqual(calls, ['/search/repositories', '/repos/fixture/quota', '/repos/fixture/quota/commits', '/repos/fixture/quota/releases']);
});

test('a canceled queued analysis settles immediately without letting later searches bypass the active request', async () => {
  const controller = new AbortController();
  const pending = Promise.withResolvers();
  const calls = [];
  const fetcher = async url => {
    calls.push(new URL(url).pathname);
    return pending.promise;
  };
  const first = assert.rejects(searchRepositories('first', { fetcher }), /429/);
  const canceled = assert.rejects(fetchReport('fixture/quota', '', {
    now, signal: controller.signal, fetcher
  }), /canceled or exceeded/);
  const last = assert.rejects(searchRepositories('last', { fetcher }), /429/);
  controller.abort();
  const settled = await Promise.race([canceled.then(() => true), new Promise(resolve => setImmediate(resolve, false))]);
  const callsWhileWaiting = [...calls];
  pending.resolve(json({}, 429, { 'retry-after': '60' }));
  await Promise.all([first, canceled, last]);
  assert.equal(settled, true);
  assert.deepEqual(callsWhileWaiting, ['/search/repositories']);
  assert.deepEqual(calls, callsWhileWaiting);
});

test('an authentication block stops the remaining report collection and subsequent searches', async () => {
  const calls = [];
  const fetcher = async input => {
    const path = new URL(input).pathname;
    calls.push(path);
    return path.endsWith('/quota') ? json(metadata) : json({ message: 'Authentication provider detail' }, 401);
  };
  const snapshot = await fetchReport('fixture/quota', '', { fetcher, now });
  assert.equal(snapshot.coverage.commits, false);
  assert.equal(snapshot.coverage.releases, false);
  assert.match(snapshot.warnings.join(' '), /authentication \(401\).*paused/);
  assert.doesNotMatch(snapshot.warnings.join(' '), /provider detail/);
  await assert.rejects(searchRepositories('quota', { fetcher }), /401/);
  assert.deepEqual(calls, ['/repos/fixture/quota', '/repos/fixture/quota/commits']);
});

test('a GitHub abuse response without a retry time pauses requests for at least one minute', async t => {
  let wallTime = now;
  t.mock.method(Date, 'now', () => wallTime);
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return json({ message: 'You have triggered an abuse detection mechanism.' }, 403, { 'x-ratelimit-remaining': '12' });
  };
  const search = () => searchRepositories('quota', { fetcher });
  await assert.rejects(search(), /rate limit or access denied \(403\).*03:16:00 UTC/);
  wallTime += 59_999;
  await assert.rejects(search(), /03:16:00 UTC/);
  assert.equal(calls, 1);
});

test('a 403 without quota evidence pauses collection without presenting it as a confirmed limit', async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return json({ message: 'Forbidden' }, 403);
  };
  const reasons = [];
  const report = () => fetchReport('fixture/quota', '', {
    fetcher, now, onRateLimit: (message, reason) => reasons.push(reason)
  });
  await assert.rejects(report(), /403.*paused/);
  await assert.rejects(report(), /403.*paused/);
  assert.deepEqual(reasons, ['access', 'access']);
  assert.equal(calls, 1);
});

test('explicit repeated observations reuse metadata briefly and still query both activity lists', async () => {
  const calls = [];
  const fetcher = async input => {
    const path = new URL(input).pathname;
    calls.push(path);
    return json(path.endsWith('/quota') ? metadata : []);
  };
  const options = { fetcher, now, reuseRepositoryMetadata: true };
  await fetchReport('fixture/quota', '', options);
  const reused = await fetchReport('Fixture/Quota', '', { ...options, now: now + 1000 });
  assert.match(reused.warnings[0], /metadata was reused/);
  assert.equal(calls.length, 5);
  assert.equal(calls.filter(path => path.endsWith('/quota')).length, 1);
  await fetchReport('fixture/quota', '', { ...options, now: now + 60_000 });
  await fetchReport('fixture/quota', '', { ...options, now: now + 61_000, reuseRepositoryMetadata: false });
  assert.equal(calls.filter(path => path.endsWith('/quota')).length, 3);
});
