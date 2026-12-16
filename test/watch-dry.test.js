import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { simulate, weekPlan } from '../scripts/watch-dry.mjs';
import { runWatch } from '../scripts/watch.mjs';
import { DAY } from '../src/core.js';

const monday = Date.parse('2026-11-23T00:00:00Z');
const repo = 'dnfl1999/memediff';
const setup = ['configure', 'mock-a', 'ko', '1', '00:00', repo];
const prepare = ['preview', 'mock-a'];
const run = ['dry-run', 'mock-a'];
const consent = ['opt-in', 'mock-a'];

async function sandbox(t) {
  const directory = await mkdtemp(join(tmpdir(), 'watch-offline-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return {
    directory, call: (args, options) => simulate(args, { directory, now: monday, ...options }),
    status: async (args, options) => (await simulate(args, { directory, now: monday, ...options })).status
  };
}

test('the default dry-run example reads the archived week, without network, identity or state', async t => {
  const { directory, call } = await sandbox(t);
  t.mock.method(globalThis, 'fetch', () => { throw new Error('network not allowed'); });
  const sample = await call([]);
  assert.match(sample.mode, /DRY RUN/);
  assert.equal(sample.status, 'example');
  assert.match(sample.period, /^2026-11-16T00:00:00.000Z → 2026-11-22T23:59:59.999Z$/);
  assert.match(sample.text, /2026-11-16 – 11-22 UTC/);
  assert.match(sample.text, /수집 완료/);
  assert.doesNotMatch(sample.text, /T00:00|23:59/);
  assert.equal(globalThis.fetch.mock.callCount(), 0);
  assert.deepEqual(await readdir(directory), []);
  for (const bad of [['send', 'mock-a'], ['opt-in', '123456'], ['preview', 'mock-a', '--live']]) {
    await assert.rejects(call(bad));
  }
});

test('UTC weekday schedule rolls over at Monday and validates the hour and day', () => {
  const previous = weekPlan(monday - 1, 7, '23:59');
  const next = weekPlan(monday, 7, '23:59');
  assert.equal(previous.ready, true);
  assert.equal(previous.next, next.due);
  assert.equal(next.ready, false);
  assert.equal(next.due, '2026-11-29T23:59:00.000Z');
  assert.equal(weekPlan(Date.parse('2027-01-04T00:00Z'), 1, '00:00').week, '2026-12-28');
  for (const [day, time] of [[0, '00:00'], [8, '02:30'], [1, '24:00'], [7, '01:60']]) {
    assert.throws(() => weekPlan(monday, day, time));
  }
});

test('configuration survives restarts, deduplicates names and enforces explicit consent, preview and due time', async t => {
  const { call, status } = await sandbox(t);
  await assert.rejects(call([...setup, 'a/c', 'a/d', 'a/e']), /1 to 3/);
  await assert.rejects(call(['configure', 'mock-a', 'fr', '1', '00:00', repo]), /en or ko/);
  await call(['configure', 'mock-a', 'ko', '1', '02:30', repo, 'DNFL1999/MEMEDIFF.GIT', 'octocat/hello-world']);
  const stored = await call(['status', 'mock-a']);
  assert.deepEqual(stored.settings.repos, [repo, 'octocat/hello-world']);
  assert.equal(stored.consent, null);
  assert.equal(stored.nextDue, '2026-11-23T02:30:00.000Z');
  assert.equal(await status(run), 'no-consent');
  await call(consent);
  assert.equal(await status(run), 'not-due');
  const later = { now: monday + 150 * 60000 };
  assert.equal(await status(run, later), 'preview-required');
  assert.match((await call(prepare)).parts[0], /수집 완료 · 커밋과 공개 릴리스 없음/);
  assert.equal(await status(run, later), 'done');
  assert.equal((await call(['status', 'mock-a'], later)).nextDue, '2026-11-30T02:30:00.000Z');
});

test('one acknowledgment per mock profile and UTC week even across changed selection and opt-out', async t => {
  const { call, status } = await sandbox(t);
  for (const id of ['mock-a', 'mock-b']) {
    for (const [command, , ...tail] of [setup, consent, prepare, run]) {
      const result = await call([command, id, ...tail]);
      if (command === 'dry-run') assert.equal(result.status, 'done');
    }
  }
  await call(['configure', 'mock-a', 'en', '2', '09:00', 'octocat/hello-world']);
  assert.equal(await status(run), 'duplicate');
  await call(['unsubscribe', 'mock-a']);
  await assert.rejects(call(run), /Configure/);
  await call(setup);
  await call(consent);
  assert.equal(await status(run), 'duplicate');
  assert.equal(await status(prepare, { now: monday + 7 * DAY }), 'incomplete');
});

test('revocation erases settings and pending content, restoring preferences cannot restore consent', async t => {
  const { directory, call, status } = await sandbox(t);
  for (const args of [setup, consent, prepare, ['unsubscribe', 'mock-a']]) await call(args);
  const saved = await readFile(join(directory, 'simulation.json'), 'utf8');
  assert.doesNotMatch(saved, /dnfl1999|github\.com|parts|settings|"consent"/);
  await call(setup);
  assert.equal(await status(run), 'no-consent');
  await call(consent);
  assert.equal(await status(run), 'preview-required');
});

test('partial release evidence and an unavailable archive never create an eligible preview', async t => {
  const { call, status } = await sandbox(t);
  await call([...setup, 'vitejs/vite', 'octocat/hello-world']);
  await call(consent);
  const preview = await call(prepare);
  assert.equal(preview.status, 'incomplete');
  assert.match(preview.parts[0], /일부만 수집/);
  assert.match(preview.parts[0], /커밋과 공개 릴리스 없음/);
  assert.equal(await status(run), 'preview-required');
  await call([...setup, 'fixture/unavailable']);
  assert.match((await call(prepare)).parts[0], /수집 실패/);
  assert.equal(await status(run), 'preview-required');
});

function multi(input) {
  const { pathname } = new URL(input);
  if (pathname.endsWith('/releases')) return Response.json([1, 2].map(id => ({
    id, name: 'Winter ' + id, tag_name: 'v' + id, published_at: '2026-11-22T01:02:03Z',
    html_url: 'https://github.com/' + repo + '/releases/tag/v' + id + 'x'.repeat(1940)
  })));
  if (pathname.endsWith('/commits')) return Response.json([]);
  return Response.json({ full_name: repo, default_branch: 'main', private: false });
}

test('a rejected second part retries only that identical part and logs the failure durably', async t => {
  const { call, status } = await sandbox(t);
  await call(setup);
  await call(consent);
  const preview = await call(prepare, { fixture: multi });
  assert.equal(preview.parts.length, 2);
  const failure = await call([...run, 'rejected', '2']);
  assert.equal(failure.completedParts, 1);
  assert.equal(await status(run), 'retry-required');
  assert.deepEqual((await call(prepare)).parts, preview.parts);
  await assert.rejects(call(setup), /Reconcile/);
  assert.equal(await status(['retry', 'mock-a']), 'done');
  assert.equal(await status(run), 'duplicate');
  const { history } = await call(['status', 'mock-a']);
  assert.deepEqual(history.filter(row => row.part).map(row => [row.part, row.status]), [[1, 'ok'], [2, 'rejected'], [2, 'ok']]);
});

test('unknown acknowledgment blocks all retries until explicit resolution', async t => {
  const { call, status } = await sandbox(t);
  for (const args of [setup, consent, prepare]) await call(args);
  assert.equal(await status([...run, 'unknown']), 'unknown');
  assert.equal(await status(run), 'review-required');
  assert.equal(await status(['retry', 'mock-a']), 'review-required');
  assert.equal(await status(['confirm-rejected', 'mock-a']), 'retry-required');
  assert.equal(await status(['retry', 'mock-a', 'unknown']), 'unknown');
  assert.equal(await status(['confirm-accepted', 'mock-a']), 'done');
  assert.equal(await status(run), 'duplicate');
  const { history } = await call(['status', 'mock-a']);
  assert.deepEqual(history.filter(row => row.status.startsWith('confirm-')).map(row => row.part), [1, 1]);
});

test('a new UTC week needs a fresh preview and does not replay missed or completed weeks', async t => {
  const { call, status } = await sandbox(t);
  const earlier = { now: monday - 7 * DAY };
  for (const args of [setup, consent, prepare]) await call(args, earlier);
  assert.equal(await status(run, earlier), 'done');
  assert.equal(await status(run, earlier), 'duplicate');
  assert.equal(await status(run), 'preview-required');
  assert.equal(await status(prepare), 'previewed');
  assert.equal(await status(run), 'done');
  const { history } = await call(['status', 'mock-a']);
  assert.deepEqual(history.filter(row => row.status === 'ok').map(row => row.week), ['2026-11-09', '2026-11-16']);
  assert.ok(!history.some(row => row.status === 'expired'));
});

test('canceling a pending multipart run removes the remaining content and prevents re-enrollment from replaying part one', async t => {
  const { call, status } = await sandbox(t);
  await call(setup);
  await call(consent);
  await call(prepare, { fixture: multi });
  assert.equal(await status([...run, 'unknown', '2']), 'unknown');
  await call(['unsubscribe', 'mock-a']);
  await call(setup);
  await call(consent);
  assert.equal(await status(prepare), 'blocked-after-cancellation');
  assert.equal(await status(run), 'blocked-after-cancellation');
});

test('the simulated retry_after gate survives restart and does not auto-retry', async t => {
  const { call, status } = await sandbox(t);
  for (const args of [setup, consent, prepare]) await call(args);
  const after = await call([...run, 'limited', '1', '125']);
  assert.equal(after.until, '2026-11-23T00:02:05.000Z');
  const retry = ['retry', 'mock-a'];
  assert.equal(await status(retry, { now: monday + 124999 }), 'limited');
  assert.equal(await status(run, { now: monday + 125000 }), 'retry-required');
  assert.equal(await status(retry, { now: monday + 125000 }), 'done');
});

test('source quota is shared between mock profiles and honors the later reset', async t => {
  t.mock.method(Date, 'now', () => monday);
  const { call, status } = await sandbox(t);
  await call(setup);
  await call(['configure', 'mock-b', ...setup.slice(2)]);
  const fixture = t.mock.fn(() => Response.json({}, { status: 429, headers: {
    'retry-after': '90', 'x-ratelimit-reset': String(monday / 1000 + 120)
  } }));
  const blocked = await call(prepare, { fixture });
  assert.match(blocked.parts[0], /API 한도 제한.*429/);
  assert.equal(await status(['preview', 'mock-b'], { now: monday + 119999, fixture }), 'source-paused');
  assert.equal(fixture.mock.callCount(), 1);
  assert.equal(await status(['preview', 'mock-b'], { now: monday + 120000 }), 'previewed');
});

test('a stale lock and malformed ledger fail closed, without replacing either', async t => {
  const { directory, call } = await sandbox(t);
  await writeFile(join(directory, 'simulation.json'), 'invalid');
  await assert.rejects(call(setup), SyntaxError);
  await writeFile(join(directory, 'simulation.json.lock'), 'in use');
  await assert.rejects(call(setup), { code: 'EEXIST' });
  assert.equal(await readFile(join(directory, 'simulation.json'), 'utf8'), 'invalid');
  assert.equal(await readFile(join(directory, 'simulation.json.lock'), 'utf8'), 'in use');
});

test('weekly text preview supports both languages and keeps the same exact period without changing its duplicate key per language', async t => {
  const { directory } = await sandbox(t);
  const settings = { directory, now: monday, fetcher: multi };
  const korean = await runWatch(['--weekly', '--lang=ko', repo], settings);
  const english = await runWatch(['--weekly', repo], settings);
  assert.equal(english.period, korean.period);
  assert.equal(korean.parts.length, 2);
  assert.match(korean.text, /새 릴리스 · v1 · Winter 1/);
  assert.match(english.text, /Release · v1 · Winter 1/);
  assert.equal((await runWatch(['--weekly', '--lang=ko', repo], settings)).skipped, true);
  await assert.rejects(runWatch(['--lang=invalid', repo], settings), /en or ko/);
});
