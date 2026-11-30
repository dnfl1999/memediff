import assert from 'node:assert/strict';
import test from 'node:test';
import { githubQuota } from '../src/github-quota.js';
import { fetchReport } from '../src/github.js';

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
