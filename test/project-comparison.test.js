import assert from 'node:assert/strict';
import test from 'node:test';
import { compareProjects } from '../src/project-comparison.js';

const now = Date.parse('2026-11-30T03:15:00.375Z');

test('distinct repositories use the same UTC cutoff and preserve an unavailable project', async () => {
  const calls = [];
  const read = async (repo, token, options) => {
    calls.push({repo, token, now: options.now});
    if (repo === 'fixture/b') throw new Error('Public repository not found (404).');
    return {repo, remaining: '30'};
  };
  const result = await compareProjects('https://github.com/Fixture/A', 'fixture/b', {now, read});
  assert.deepEqual(calls, [{repo: 'fixture/a', token: '', now}, {repo: 'fixture/b', token: '', now}]);
  assert.equal(result.now, now);
  assert.deepEqual(result.projects.map(row => row.repo), ['fixture/a', 'fixture/b']);
  assert.match(result.projects[1].error, /404/);
});

test('normalized duplicates and canonical aliases do not make redundant queries', async () => {
  let calls = 0;
  const read = async () => { calls++; return {repo: 'fixture/b'}; };
  await assert.rejects(compareProjects('Fixture/A', 'https://github.com/fixture/a', {now, read}), /two different/);
  assert.equal(calls, 0);
  await assert.rejects(compareProjects('fixture/a', 'fixture/b', {now, read}), /same GitHub/);
  assert.equal(calls, 1);
});

test('a rename during collection cannot compare one GitHub repository against itself', async () => {
  const calls = [];
  const read = async (repo, token, options) => {
    calls.push([repo, options.reuseRepositoryMetadata]);
    return { repo, repositoryId: 742 };
  };
  await assert.rejects(compareProjects('fixture/old-name', 'fixture/new-name', { now, read }), /same GitHub/);
  assert.deepEqual(calls, [['fixture/old-name', undefined], ['fixture/new-name', undefined]]);
});

test('a confirmed exhausted quota stops collection before the second project', async () => {
  const calls = [];
  const read = async repo => { calls.push(repo); return {repo, remaining: '0'}; };
  const result = await compareProjects('fixture/a', 'fixture/b', {now, read});
  assert.deepEqual(calls, ['fixture/a']);
  assert.match(result.projects[1].error, /no remaining requests/);
});

test('a provider throttle on the first repository blocks the second request', async () => {
  const calls = [];
  const read = async (repo, token, {onRateLimit}) => {
    calls.push(repo);
    onRateLimit('GitHub API rate limit or access denied (429). Retry time unavailable.');
    throw new Error('GitHub returned HTTP 429.');
  };
  const result = await compareProjects('fixture/a', 'fixture/b', {now, read});
  assert.deepEqual(calls, ['fixture/a']);
  assert.match(result.projects[1].error, /rate limit/);
});
