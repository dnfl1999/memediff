import { readFileSync } from 'node:fs';
import { safeLink } from '../src/core.js';
import { formatNumber, formatObservedCount } from '../src/format.js';
import { observedDuration } from '../src/period-evidence.js';

const sample = new URL('../docs/examples/memediff-development-intelligence-report.html', import.meta.url);
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => entities[char]);
const rateFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function githubLink(label, value) {
  const href = safeLink(value);
  if (!href) return escapeHtml(label);
  const url = new URL(href);
  return url.hostname === 'github.com' && !url.search && !url.hash
    ? `<a href="${escapeHtml(href)}" rel="noreferrer">${escapeHtml(label)}</a>`
    : escapeHtml(label);
}

function time(value) {
  return `<time datetime="${escapeHtml(value)}">${escapeHtml(value.replace('T', ' ').replace(/Z$/, ' UTC'))}</time>`;
}

function count(value, complete = true) {
  if (value === null) return 'Unknown';
  const formatted = formatObservedCount(value, complete);
  if (complete || value === 0) return formatted;
  return `<abbr class="partial" title="At least ${formatNumber(value)}">${formatted}</abbr>`;
}

function coverage({ complete, limit }) {
  if (complete) return 'Complete within the archived scope';
  return Number.isFinite(limit) && limit > 0
    ? `Partial (configured archive limit of ${formatNumber(limit)} records)`
    : 'Partial';
}

function archive({ source, sha256, collectionStart, observedAt }) {
  const window = collectionStart
    ? `Archive window ${time(collectionStart)} to ${time(observedAt)}`
    : `Observed at ${time(observedAt)}`;
  return `<p>${window}</p>
      <p>Archive <code>${escapeHtml(source.split(/[\\/]/).at(-1))}</code></p>
      <p>SHA-256 <code class="hash">${escapeHtml(sha256)}</code></p>`;
}

function comparisonRow(row) {
  const rate = row.commitsPerDay === null ? 'Unknown' : rateFormat.format(row.commitsPerDay);
  const branch = row.branch === null ? 'Unavailable' : `<code>${escapeHtml(row.branch)}</code>`;
  return `<tr>
        <th scope="row">${githubLink(row.repo, row.repositoryUrl)}</th><td>${branch}</td>
        <td class="number">${count(row.commits, row.commitCoverage.complete)}</td><td class="number">${rate}</td>
        <td class="number">${count(row.releases, row.releaseCoverage.complete)}</td>
        <td class="number">${count(row.prereleases, row.releaseCoverage.complete)}</td>
        <td class="number">${count(row.authors, row.commitCoverage.complete)}</td>
      </tr>`;
}

function previousMetric(label, diff) {
  return `<tr>
        <th scope="row">${label}</th>
        <td class="number">${count(diff.previousCount, diff.previousComplete)}</td>
        <td class="number">${count(diff.currentCount, diff.currentComplete)}</td>
        <td class="number">${count(diff.sharedInOverlap)}</td>
        <td class="number">${count(diff.previousOnlyInOverlap)}</td>
        <td class="number">${count(diff.currentOnlyInOverlap)}</td>
        <td class="number">${count(diff.postCutoff, diff.postCutoffComplete)}</td>
      </tr>`;
}

function previousObservation(row) {
  const { previous } = row;
  const overlap = previous.overlap
    ? `The archives overlap from ${time(previous.overlap.start)} to ${time(previous.overlap.end)}, inclusive.`
    : 'The archived observation windows are disjoint.';
  return `<section aria-label="Previous observation for ${escapeHtml(row.repo)}">
    <h3>${escapeHtml(row.repo)}</h3>
    <div class="source">${archive(previous)}</div>
    <p class="window">${overlap}</p>
    <div class="table-box" tabindex="0" role="region" aria-label="Change table for ${escapeHtml(row.repo)}">
      <table>
        <caption>Archive totals, identifiers observed in the overlap, and records dated after the earlier cutoff</caption>
        <thead><tr>
          <th scope="col">Measure</th><th scope="col" class="number">Earlier archive</th><th scope="col" class="number">Current archive</th>
          <th scope="col" class="number">Shared</th><th scope="col" class="number">Earlier only</th>
          <th scope="col" class="number">Current only</th><th scope="col" class="number">After cutoff</th>
        </tr></thead>
        <tbody>${previousMetric('Commits', previous.commits)}${previousMetric('Public releases', previous.releases)}</tbody>
      </table>
    </div>
  </section>`;
}

function evidenceCard(row) {
  const commits = row.evidence.commits.slice(0, 3).map(commit =>
    `<li>${githubLink(`Commit ${commit.sha.slice(0, 12)}`, commit.url)} · ${time(commit.date)}</li>`);
  const releases = row.evidence.releases.slice(0, 3).map(release => {
    const status = release.prerelease ? 'Prerelease' : 'Release';
    const reference = release.url?.match(/\/releases\/tag\/(.+)$/)?.[1] ?? release.id;
    return `<li>${githubLink(`${status} ${reference}`, release.url)} · ${time(release.date)}</li>`;
  });
  const examples = [...commits, ...releases];
  const requests = (row.evidence.requests ?? []).map(url => `<li><code>${escapeHtml(url)}</code></li>`);
  return `<article class="source">
    <h3>${githubLink(row.repo, row.repositoryUrl)}</h3>
    ${archive(row)}
    <p>Commit coverage · ${coverage(row.commitCoverage)}</p>
    <p>Release coverage · ${coverage(row.releaseCoverage)}</p>
    ${examples.length ? `<ul>${examples.join('')}</ul>` : '<p>No source records to list for this window.</p>'}
    ${requests.length ? `<details><summary>Recorded collection requests</summary><ul>${requests.join('')}</ul></details>` : ''}
  </article>`;
}

export function renderDevelopmentReport({ title, start, end, rows }) {
  const styles = readFileSync(sample, 'utf8').match(/<style>([\s\S]*?)<\/style>/)?.[1];
  if (!styles) throw new Error('The checked-in report sample has no inline stylesheet.');
  const reportTitle = escapeHtml(title);
  const previous = rows.filter(row => row.previous).map(previousObservation).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>${reportTitle} · MemeDiff</title>
  <style>${styles}
    h1, .source h3, th[scope="row"] { overflow-wrap: anywhere; }
  </style>
</head>
<body>
  <a class="skip-link" href="#report">Skip to report</a>
  <header class="masthead"><div class="wrap">
    <p class="brand">MemeDiff</p>
    <h1>${reportTitle}</h1>
    <p class="lede">Development intelligence from archived public GitHub observations</p>
  </div></header>
  <nav class="contents" aria-label="Report contents"><ul class="wrap">
    <li><a href="#comparison">Project comparison</a></li>
    <li><a href="#changes">Previous observations</a></li>
    <li><a href="#method">Method and limits</a></li>
    <li><a href="#evidence">Source evidence</a></li>
  </ul></nav>
  <main id="report" class="wrap" tabindex="-1">
    <section id="comparison" aria-labelledby="comparison-heading">
      <h2 id="comparison-heading">Project comparison</h2>
      <div class="window">
        <strong>Shared UTC window · both endpoints included</strong>
        <p>${time(start)} to ${time(end)}</p>
        <p class="small">Elapsed time ${escapeHtml(observedDuration(Date.parse(end) - Date.parse(start)))}</p>
      </div>
      <div class="table-box" tabindex="0" role="region" aria-label="Shared-window repository comparison">
        <table>
          <caption>Observed activity within the same UTC window for every repository</caption>
          <thead><tr>
            <th scope="col">Repository</th><th scope="col">Branch</th><th scope="col" class="number">Commits</th>
            <th scope="col" class="number">Commits per day</th><th scope="col" class="number">Public releases</th>
            <th scope="col" class="number">Prereleases</th><th scope="col" class="number">Linked authors</th>
          </tr></thead>
          <tbody>${rows.map(comparisonRow).join('\n')}</tbody>
        </table>
      </div>
    </section>
    <section id="changes" aria-labelledby="changes-heading">
      <h2 id="changes-heading">Changes since previous observations</h2>
      ${previous ? `<p class="intro">Archive totals use each file's recorded window. Overlap figures describe identifiers present in the files. An identifier absent from either file may reflect differences in collection.</p>\n${previous}` : '<p>No earlier archive was supplied for these repositories.</p>'}
    </section>
    <section id="method" aria-labelledby="method-heading">
      <h2 id="method-heading">Method and collection limits</h2>
      <div class="panel"><ul>
        <li>Commits use Git committer timestamps on the recorded default branch. With complete commit coverage, the daily rate divides the commit count by the exact elapsed days and rounds to two decimals.</li>
        <li>Public releases use GitHub publication timestamps. The public release count includes prereleases, which also have their own column.</li>
        <li>Linked authors count distinct GitHub accounts attached to collected commits. These accounts can include bots.</li>
        <li>A plus sign marks a lower bound. Unknown indicates missing coverage or an unavailable comparison.</li>
        <li>The report describes evidence from public repositories within the stated scope. Code quality, security and investment decisions require independent evidence.</li>
      </ul></div>
    </section>
    <section id="evidence" aria-labelledby="evidence-heading">
      <h2 id="evidence-heading">Archived files and original GitHub evidence</h2>
      <p class="intro">SHA-256 digests identify the source files. Each repository lists up to three recent commits and three recent releases from the selected window.</p>
      <div class="sources">${rows.map(evidenceCard).join('\n')}</div>
    </section>
  </main>
  <footer><div class="wrap">MemeDiff · Archived public GitHub observations</div></footer>
</body>
</html>
`;
}
