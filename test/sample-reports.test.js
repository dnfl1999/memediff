import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { DAY } from '../src/core.js';

const samples = [
  ['vitejs-vite', 'vitejs/vite', '2026-11-26T06:38:20.845Z', [127, 14, false], 'b00bbbc13329cbee304077a32dd6230c38418c11d11cf450ed80854e742fa230', '8455a0be6e5a51af0a13d6551a4c6ffcf23a4e1148b91812e827a69bc72ac7d2'],
  ['octocat-hello-world', 'octocat/hello-world', '2026-11-26T06:38:27.022Z', [0, 0, true], '585284e436c541b12128c69683c505acdfc1b680cf46d43074639b6779e209c9', '40feac6c3aa7f3c1f287865f316e0f6d050e936948ddfa440ffc5a5b8e970b55'],
  ['dnfl1999-memediff', 'dnfl1999/memediff', '2026-11-26T06:38:28.639Z', [55, 0, true], 'f5ef2c3feace173cc7a5111449f931d946fb167721c2813b912084eb96b50fc2', 'c25d766f3e1d6f24dbc52bf27122b49afe5c2405d945e504d0032a21c5b384fb']
];
const read = path => readFileSync(new URL(`../${path}`, import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

test('recorded sample links expose original JSON and valid PNGs with their real observation times and coverage', () => {
  const html = read('index.html').toString();
  for (const [name, repo, observedAt, counts, jsonHash, pngHash] of samples) {
    const json = read(`assets/examples/${name}.json`), png = read(`assets/examples/${name}.png`);
    assert.equal(digest(json), jsonHash);
    assert.equal(digest(png), pngHash);
    const report = JSON.parse(json);
    assert.deepEqual([report.schema, report.repo, report.fetchedAt, report.selectedDays, report.token], [1, repo, observedAt, 30, '']);
    assert.equal(Date.parse(report.fetchedAt) - Date.parse(report.since), 30 * DAY);
    assert.deepEqual([report.commits.length, report.releases.length, report.coverage.releases], counts);
    assert.equal(report.coverage.commits, true);
    const image = PNG.sync.read(png, { checkCRC: true });
    assert.deepEqual([image.width, image.height], [1400, 1020]);
    for (const extension of ['json','png']) assert.ok(html.includes(`href="./assets/examples/${name}.${extension}"`));
    assert.ok(html.includes(`datetime="${observedAt}"`));
  }
});

test('Vite weekly case counts complete UTC days and links a recorded change from the later week', () => {
  const report = JSON.parse(read('assets/examples/vitejs-vite.json'));
  const html = read('cases/vite.html').toString();
  const end = Math.floor(Date.parse(report.fetchedAt) / DAY) * DAY;
  assert.equal(new Date(end).toISOString().slice(0, 10), '2026-11-26');
  assert.equal(report.coverage.commits, true);
  assert.ok(Date.parse(report.since) <= end - 14 * DAY);
  const weeks = [end, end - 7 * DAY].map(until => {
    const start = until - 7 * DAY;
    const commits = report.commits.filter(({ date }) => Date.parse(date) >= start && Date.parse(date) < until);
    const activeDays = new Set(commits.map(({ date }) => date.slice(0, 10))).size;
    const label = `Nov ${new Date(start).getUTCDate()}–${new Date(until - DAY).getUTCDate()}`;
    assert.ok(html.includes(`<strong>${label}</strong> had ${commits.length} commits across ${activeDays} active days`));
    return commits;
  });
  assert.ok(html.includes(`${weeks[1].length - weeks[0].length} fewer commits`));
  const fix = weeks[0].find(row => row.message.endsWith('(#24168)'));
  assert.ok(fix);
  assert.match(fix.message, /dedupe CSS of inlined common chunks when `cssCodeSplit: false`/);
  assert.equal(fix.date.slice(0, 10), '2026-11-25');
  assert.ok(html.includes(`href="${fix.url}">Vite’s CSS fix (#24168)</a>`));
});

test('recorded MemeDiff comparison uses two contiguous 15-day intervals within its original 30-day window', () => {
  const report = JSON.parse(read('assets/examples/dnfl1999-memediff.json'));
  const midpoint = Date.parse(report.since) + 15 * DAY;
  const first = report.commits.filter(row => Date.parse(row.date) < midpoint).length;
  assert.deepEqual([first, report.commits.length - first], [6, 49]);
});

test('indexable case studies point to the archived periods and original sample files', () => {
  const homepage = read('index.html').toString();
  const sitemap = read('sitemap.xml').toString();
  const caseNames = {
    'vitejs-vite': 'vite',
    'octocat-hello-world': 'hello-world',
    'dnfl1999-memediff': 'memediff'
  };
  for (const [name, repo] of samples) {
    const report = JSON.parse(read(`assets/examples/${name}.json`));
    const path = `cases/${caseNames[name]}.html`;
    const html = read(path).toString();
    const url = `https://dnfl1999.github.io/memediff/${path}`;
    assert.ok(homepage.includes(`href="./${path}"`));
    assert.ok(sitemap.includes(`<loc>${url}</loc>`));
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes(`href="../?repo=${encodeURIComponent(repo)}#query"`));
    for (const time of [report.since, report.fetchedAt]) assert.ok(html.includes(`datetime="${time}"`));
    for (const type of ['json', 'png']) assert.ok(html.includes(`href="../assets/examples/${name}.${type}"`));
  }
});
