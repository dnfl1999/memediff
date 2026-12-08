import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderDevelopmentEvidenceJson, summarizeDevelopmentReport } from '../scripts/development-report-data.mjs';
import { renderDevelopmentReport } from '../scripts/development-report-html.mjs';
import { releaseSource } from '../src/period-evidence.js';

function archive(relativePath) {
  const bytes = readFileSync(new URL(`../${relativePath}`, import.meta.url));
  return {
    snapshot: JSON.parse(bytes.toString('utf8')),
    source: relativePath.split('/').at(-1),
    sha256: createHash('sha256').update(bytes).digest('hex')
  };
}

const vite = archive('assets/examples/vitejs-vite.json');
const helloWorld = archive('assets/examples/octocat-hello-world.json');
const memediff = {
  ...archive('assets/examples/dnfl1999-memediff.json'),
  previous: archive('docs/examples/memediff-source-2026-11-11.json')
};

test('shared archived windows preserve rates, release coverage and previous evidence in HTML', () => {
  const report = summarizeDevelopmentReport({ observations: [vite, helloWorld, memediff] });
  assert.equal(report.start, '2026-10-27T06:38:28.639Z');
  assert.equal(report.end, '2026-11-26T06:38:20.845Z');
  assert.deepEqual(report.rows.map(row => [
    row.commits, row.commitsPerDay.toFixed(2), row.releases, row.releaseCoverage.complete
  ]), [[127, '4.23', 14, false], [0, '0.00', 0, true], [55, '1.83', 0, true]]);
  assert.equal(report.rows[2].previous.commits.sharedInOverlap, 9);
  assert.equal(report.rows[2].previous.commits.postCutoff, 46);
  const html = renderDevelopmentReport(report);
  assert.match(html, /<abbr class="partial" title="At least 14">14\+<\/abbr>/);
  assert.ok(html.includes(vite.sha256));
  assert.ok(html.includes(memediff.previous.sha256));
  assert.doesNotMatch(html, /<script\b|<iframe\b/i);
});

test('selection rejects uncovered dates and HTML escapes display text', () => {
  assert.throws(() => summarizeDevelopmentReport({
    start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', observations: [vite]
  }), /must fit/);
  const shortened = summarizeDevelopmentReport({
    title: 'Editorial <script> & review',
    start: '2026-11-09T00:00:00Z', end: '2026-11-15T23:59:59.999Z', observations: [vite]
  });
  assert.equal(shortened.rows[0].commits, 60);
  assert.equal(shortened.rows[0].releases, 7);
  const html = renderDevelopmentReport(shortened);
  assert.match(html, /Editorial &lt;script&gt; &amp; review/);
  assert.doesNotMatch(html, /<script\b/i);
});

test('date-only boundaries include the whole UTC day and preserve exact timestamp selections', () => {
  const observations = [vite];
  const dateOnly = summarizeDevelopmentReport({ start: '2026-11-09', end: '2026-11-09', observations });
  const exact = summarizeDevelopmentReport({
    start: '2026-11-09T00:00:00.000Z', end: '2026-11-09T23:59:59.999Z', observations
  });
  assert.equal(dateOnly.start, '2026-11-09T00:00:00.000Z');
  assert.equal(dateOnly.end, '2026-11-09T23:59:59.999Z');
  assert.deepEqual(dateOnly, exact);
});

test('invalid calendar dates and date-only boundaries outside the archive are rejected', () => {
  const observations = [vite];
  assert.throws(() => summarizeDevelopmentReport({
    start: '2026-11-09', end: '2026-11-31', observations
  }), /Provide both boundaries/);
  assert.throws(() => summarizeDevelopmentReport({
    start: '2026-11-25', end: '2026-11-26', observations
  }), /must fit/);
});

test('mixed-case repository names retain verified release links', () => {
  const url = 'https://github.com/vitejs/vite/releases/tag/v8.4.0-beta.2';
  assert.equal(releaseSource('ViteJS/Vite', url), url);
  assert.equal(releaseSource('ViteJS/Other', url), null);
  assert.equal(releaseSource('ViteJS/Vite', `${url}?unexpected=1`), null);
});

test('JSON full evidence reconciles archive counts and preserves coverage and the preview default', () => {
  const selection = { start: '2026-11-09', end: '2026-11-15', observations: [vite, memediff] };
  const preview = JSON.parse(renderDevelopmentEvidenceJson(summarizeDevelopmentReport(selection)));
  const full = JSON.parse(renderDevelopmentEvidenceJson(summarizeDevelopmentReport({ ...selection, fullEvidence: true })));

  assert.equal(preview.evidenceScope, undefined);
  assert.equal(full.evidenceScope, 'all-current-archive-records-in-window');
  assert.deepEqual(full.window, preview.window);
  assert.deepEqual(full.rows.map(({ evidence, ...summary }) => summary),
    preview.rows.map(({ evidence, ...summary }) => summary));

  const [viteRow, memediffRow] = full.rows;
  assert.equal(viteRow.archive.sha256, vite.sha256);
  assert.equal(viteRow.evidence.commits.length, 60);
  assert.equal(viteRow.evidence.releases.length, 7);
  assert.equal(viteRow.coverage.releases.complete, false);
  assert.equal(memediffRow.counts.releases, 0);
  assert.equal(memediffRow.coverage.releases.complete, true);
  const startTime = Date.parse(full.window.start);
  const endTime = Date.parse(full.window.end);
  for (const [index, row] of full.rows.entries()) {
    assert.equal(row.evidence.commits.length, row.counts.commits);
    assert.equal(row.evidence.releases.length, row.counts.releases);
    assert.deepEqual(row.evidence.commits.slice(0, 3), preview.rows[index].evidence.commits);
    assert.deepEqual(row.evidence.releases.slice(0, 3), preview.rows[index].evidence.releases);
    for (const record of [...row.evidence.commits, ...row.evidence.releases]) {
      const at = Date.parse(record.date);
      assert.ok(at >= startTime && at <= endTime);
    }
  }
  assert.doesNotMatch(JSON.stringify(full), /"(?:message|author|name|requests|sourceFile)":/);
});
