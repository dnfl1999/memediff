import { readImportFile, importedComparison, validateImport } from './import.js';
import { formatDate, formatNumber, formatObservedCount } from './format.js';
import { drawReceipt } from './receipt.js';
import { timelineRows, utcRange, windowSummary } from './timeline.js';
import { parseRepo, parseToken, compareSnapshots, inWindow } from './core.js';
import { fetchReport } from './github.js';
import { commitSource } from './sha-explorer.js';
import { renderSHAExplorer } from './sha-explorer-ui.js';
import { bindPeriodComparison } from './period-comparison-ui.js';
import { el, link } from './report-dom.js';
import { downloadBlob, pngCanvas } from './download.js';
import { recordAnalysis } from './analytics.js';
import { dailyActivityBuckets, dailyRateLabel, hasActivityObservation, rateDifference, rollingActivity } from './activity-rate.js';
import { observedDuration, releaseSource } from './period-evidence.js';
import { bindWatchlist } from './watchlist-ui.js';
import { bindProjectComparison } from './project-comparison-ui.js';
import { bindReportShare } from './share-controls.js';
const $ = id => document.getElementById(id);
const setPeriodReport = bindPeriodComparison($('period-comparison'));
let report = null, comparison = null, days = 30, controller = null;
let queryState = 'waiting', reportRequestRepo = null;
const reportShare = bindReportShare(() => report);
let previousSnapshot = null;
let externalLock = false;
let importCandidate = null, importGeneration = 0;
function acquireAnalysis() {
  if (externalLock || controller) return null;
  lockAnalysis(true);
  return () => lockAnalysis(false);
}
const projectComparison = bindProjectComparison($('compare-projects'), {
  acquire: acquireAnalysis,
  openReport: openCollectedReport,
  record: (repo, snapshot, options) => recordWatchlist(repo, snapshot, options)
});
const recordWatchlist = bindWatchlist($('watchlist'), {
  acquire: acquireAnalysis,
  currentReport: () => report,
  wasAnalysisCanceled: () => queryState === 'canceled',
  quickAdd: $('watch-current'),
  openLink: $('open-watchlist'),
  compare: openProjectComparison,
  onWatchlistChange: projectComparison?.refreshWatchlist,
  analyze(repo) {
    if (externalLock || controller) return null;
    const input = $('repo');
    input.value = repo;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    $('token').value = '';
    return runDirectAnalysis({ reuseRepositoryMetadata: false });
  }
});
export function lockAnalysis(value) {
  externalLock = value;
  for (const id of ['analyze', 'repo', 'token', 'live-github-demo']) {
    const control = $(id);
    if (control) control.disabled = value || Boolean(controller);
  }
}
function key() { return `memediff:v1:${report.repo}:${report.branch}:${report.token}`; }
function status(text, error = false, state = queryState) {
  const target = $('status');
  target.textContent = text;
  target.classList.toggle('error', error);
  target.setAttribute('data-query-state', state);
}
function reportActionStatus(text, error = false) {
  const target = $('report-export-status');
  if (!target) {
    if (text && queryState === 'current') status(text, error);
    return;
  }
  target.textContent = text;
  target.classList.toggle('error', error);
}
const previousResultNotes = {
  edited: 'This report is for the last analysis. Select Analyze GitHub to analyze the new input.',
  invalid: 'The new input is invalid. Your last successful report is preserved.',
  pending: 'A new analysis is running. Your last successful report is shown below.',
  failed: 'The new analysis failed. Your last successful report is preserved.',
  limited: 'The new analysis reached a GitHub API limit. Your last successful report is preserved.',
  canceled: 'The new analysis was canceled. Your last successful report is preserved.'
};
function renderReportState() {
  const previousLink = $('view-previous-report');
  const previousNote = report ? previousResultNotes[queryState] : '';
  if (previousLink) previousLink.hidden = !previousNote;
  if (!report) return;
  const heading = $('report-result-status');
  if (heading) {
    heading.textContent = `${previousNote ? 'Previous result' : 'Current result'} — ${report.repo}`;
    heading.setAttribute('data-result-state', previousNote ? 'previous' : 'current');
  }
  const note = $('report-result-note');
  if (note) {
    note.textContent = previousNote
      ? hasActivityObservation(report) ? previousNote : previousNote.replace('last successful report', 'last report')
      : queryState === 'unconfirmed' ? 'GitHub returned repository details. Activity could not be confirmed.' : '';
  }
}
function setQueryState(state, text, error = false) {
  queryState = state;
  status(text, error);
  renderReportState();
}
function editQuery(event) {
  event.currentTarget.setAttribute('aria-invalid', 'false');
  if (controller) return;
  const input = $('repo').value.trim();
  if (report) {
    try {
      const repo = parseRepo(input);
      if ((repo === reportRequestRepo || repo === report.repo) && parseToken($('token').value) === report.token) {
        setQueryState(hasActivityObservation(report) ? 'current' : 'unconfirmed', '');
        return;
      }
    } catch { /* Validation errors are announced when the user submits. */ }
  }
  if (input) setQueryState('edited', 'Input changed. Select Analyze GitHub to run this query.');
  else setQueryState(report ? 'edited' : 'waiting', 'Enter a repository to start an analysis.');
}
function setComparison(previous = null, imported = false) {
  comparison = imported ? importedComparison(previous, report) : compareSnapshots(previous, report);
  previousSnapshot = comparison ? previous : null;
}
function loadBaseline() {
  try {
    const raw = localStorage.getItem(key()), baseline = raw ? JSON.parse(raw) : null;
    if (baseline?.baselineOrigin === 'imported-json') setComparison(validateImport(baseline, report), true);
    else setComparison(baseline);
  } catch {
    setComparison();
    reportActionStatus('Could not read the baseline. Browser storage may be blocked or the saved record damaged.', true);
  }
}
function renderComparison() {
  const box = $('comparison'); box.replaceChildren();
  if (!comparison) { box.append(el('p', 'No saved baseline yet. Save this report, then analyze again to compare observed SHA values.')); return; }
  box.append(el('p', `Baseline: ${formatDate(comparison.previousAt)}`));
  box.append(el('p', `Current live observation: ${formatDate(report.fetchedAt)} · Comparison always uses 30-day snapshots, independent of the 7/30-day display.`));
  const windows = comparison.windows;
  const timeline = el('section', null, 'observation-timeline');
  timeline.setAttribute('aria-label', '30-day observation periods in UTC');
  timeline.append(el('h4', 'Observation periods · UTC'));
  for (const row of timelineRows(windows)) {
    const item = el('div', null, 'timeline-row');
    item.append(el('p', `${row.key === 'previous' ? 'Previous' : 'Current'}: ${utcRange(windows[row.key])}`, 'timeline-dates'));
    const track = el('div', null, 'timeline-track'); track.setAttribute('aria-hidden', 'true');
    const bar = el('span', null, `timeline-bar timeline-${row.key}`);
    bar.style.left = `${row.left * 100}%`; bar.style.width = `${row.width * 100}%`; track.append(bar);
    if (row.overlap) {
      const overlap = el('span', null, `timeline-overlap${windows.relation === 'touching' ? ' timeline-boundary' : ''}`);
      overlap.style.left = `${row.overlap.left * 100}%`; overlap.style.width = `${row.overlap.width * 100}%`; track.append(overlap);
    }
    item.append(track); timeline.append(item);
  }
  timeline.append(el('p', windowSummary(windows), windows.relation === 'overlap' ? 'small' : 'warning'));
  timeline.append(el('p', 'One shared time scale. Hatched area = shared interval; a vertical line = boundary only. Bars show collection periods, not work volume or complete coverage.', 'small'));
  box.append(timeline, renderSHAExplorer(previousSnapshot, report, comparison));
  if (comparison.baselineOrigin === 'imported-json') box.append(el('p', 'Imported JSON baseline · Unverified, editable file. Not an official certificate.', 'warning'));
  box.append(el('strong', `${formatNumber(comparison.observed.length)} newly observed`));
  box.append(el('p', `30-day commit count difference (separate rolling windows): ${comparison.commitDelta >= 0 ? '+' : ''}${formatNumber(comparison.commitDelta)} · No longer observed in overlap: ${windows.relation === 'disjoint' ? 'N/A — no shared interval' : formatNumber(comparison.missing.length)}`));
  const previousRate = rollingActivity(previousSnapshot, 30)?.rate ?? null;
  const currentRate = rollingActivity(report, 30)?.rate ?? null;
  box.append(el('p', `30-day daily commit rate · Previous ${dailyRateLabel(previousRate)} · Current ${dailyRateLabel(currentRate)} · Difference ${dailyRateLabel(rateDifference(previousRate, currentRate), true)}`, 'small'));
  box.append(el('p', windows.relation === 'overlap' ? 'The totals cover different rolling windows, not just the shared interval. Their difference is not a rate of new work.' : 'No shared duration: count differences are descriptive totals from separate periods, not a directly comparable development trend.', 'small'));
  if (comparison.partial) box.append(el('p', 'This comparison includes incomplete collection. Count differences do not measure changes in work performed.', 'warning'));
  box.append(el('p', comparison.note, 'small'));
  if (comparison.observed.length) {
    const list = el('ul', null, 'source-list');
    comparison.observed.slice(0, 5).forEach(sha => { const li = el('li'); const url = commitSource(report.repo, sha); li.append(url ? link(sha.slice(0, 12), url) : el('span', 'Commit SHA unavailable')); list.append(li); });
    box.append(list, el('p', 'Showing up to 5 newly observed SHA values · Export JSON for the full comparison', 'small'));
  }
  if (comparison.missing.length) {
    const list = el('ul', null, 'source-list');
    comparison.missing.slice(0, 5).forEach(sha => { const li = el('li'); const url = commitSource(report.repo, sha); li.append(url ? link(sha.slice(0, 12), url) : el('span', 'Commit SHA unavailable')); list.append(li); });
    box.append(el('h4', 'No longer observed in the overlapping window'), list, el('p', 'Showing up to 5 SHA values. This is not proof of deletion. Export JSON for the full comparison.', 'small'));
  }
}
function renderActivityCalendar(buckets, activity) {
  $('activity-calendar').hidden = !activity;
  if (!activity) return;
  $('activity-calendar-window').textContent = `${formatDate(activity.start)} → ${formatDate(activity.end)}`;
  const rows = buckets.slice().reverse().map(({ date, commits, releases }) => {
    const row = el('tr');
    const day = el('th', date);
    day.scope = 'row';
    row.append(day);
    const activityTypes = [
      ['commits', commits.length, commitSource(report.repo, commits[0]?.sha), 'View commit'],
      ['releases', releases.length, releaseSource(report.repo, releases[0]?.url), 'View release']
    ];
    for (const [kind, count, source, label] of activityTypes) {
      const cell = el('td');
      cell.append(el('span', formatObservedCount(count, report.coverage[kind])));
      if (source) {
        const original = link(label, source);
        original.setAttribute('aria-label', `${label} for ${date}`);
        cell.append(original);
      }
      row.append(cell);
    }
    return row;
  });
  $('activity-calendar-days').replaceChildren(...rows);
}
function render() {
  $('report').hidden = false; $('empty').hidden = true;
  $('report-title').replaceChildren(link(report.repo, `https://github.com/${report.repo}`));
  $('report-meta').textContent = `Observed at ${formatDate(report.fetchedAt)} · Default branch: ${report.branch || 'None'}${report.fork ? ' · Fork' : ''}${report.archived ? ' · Archived repository' : ''}`;
  renderReportState();
  $('description').textContent = report.description;
  $('token-note').textContent = report.token ? `User-supplied token: ${report.token} · Repository association and mint existence are not verified` : 'No token address recorded · This report analyzes repository activity only.';
  $('warnings').replaceChildren(...report.warnings.map(w => el('p', w, 'warning')));
  if (!report.coverage.commits || !report.coverage.releases) {
    const fallback = el('a', 'Open a recorded sample', 'sample-source');
    fallback.href = '#samples';
    $('warnings').append(fallback);
  }
  const m = report.metrics[days];
  const activity = rollingActivity(report, days);
  const reportWindow = $('report-window');
  if (reportWindow) reportWindow.textContent = activity
    ? `Report display period: ${days} days · ${formatDate(activity.start)} → ${formatDate(activity.end)}`
    : `Report display period: ${days} days · UTC observation range unavailable`;
  const coverage = $('report-coverage-summary');
  if (coverage) coverage.textContent = `Collection: Commits ${report.coverage.commits ? 'complete' : 'incomplete'} · Public releases ${report.coverage.releases ? 'complete' : 'incomplete'}`;
  const shareTarget = $('report-share-target'), exportTarget = $('report-export-target');
  if (shareTarget) shareTarget.textContent = `Share repository link — ${report.repo}`;
  if (exportTarget) exportTarget.textContent = `Export this report — ${report.repo}`;
  const duration = activity ? observedDuration(activity.durationMs) : 'Unknown';
  $('activity-rate').textContent = `Daily commit rate ${dailyRateLabel(activity?.rate ?? null)} · Observed duration ${duration}`;
  const metrics = [
    ['Commits', m.commits, report.coverage.commits, 'Default branch · committer date'],
    ['Releases', m.releases, report.coverage.releases, 'Public · published_at date'],
    ['Contributors', m.contributors, report.coverage.commits, `Linked accounts · ${formatNumber(m.unattributed)} unlinked-author commits`]
  ].map(([name, count, complete, note]) => {
    const item = el('article', null, 'metric');
    const countText = formatObservedCount(count, complete);
    item.append(el('h3', name), el('strong', countText, countText === 'Unknown' ? 'metric-value-unknown' : null),
      el('p', `${complete ? '' : 'Incomplete observation · '}${note}`));
    return item;
  });
  $('metrics').replaceChildren(...metrics);
  const now = Date.parse(report.fetchedAt);
  const commits = report.commits.filter(c => inWindow(c.date, now, days)).sort((a,b) => Date.parse(b.date)-Date.parse(a.date));
  const releases = report.releases.filter(c => inWindow(c.date, now, days));
  const buckets = dailyActivityBuckets(activity, report.commits, report.releases);
  const max = Math.max(1, ...buckets.map(day => day.commits.length));
  const bars = buckets.map(({ date, commits }) => {
    const count = commits.length;
    const complete = report.coverage.commits;
    const unknown = !complete && count === 0;
    const bar = el('div', null, unknown ? 'bar bar-unknown' : 'bar');
    const total = count === 1 ? '1 commit' : `${formatNumber(count)} commits`;
    bar.style.setProperty('--bar-height', `${Math.max(1, count / max * 100)}%`);
    bar.title = `${date}: ${unknown ? 'Unknown' : complete ? total : `${total} observed`}`;
    return bar;
  });
  $('chart').replaceChildren(...bars);
  $('chart').setAttribute('aria-label', bars.map(bar => bar.title).join(', '));
  const coverageNote = $('chart-coverage');
  if (coverageNote) coverageNote.hidden = report.coverage.commits;
  $('chart-start').textContent = buckets[0]?.date ?? '';
  $('chart-end').textContent = buckets.at(-1)?.date ?? '';
  renderActivityCalendar(buckets, activity);
  $('commits').replaceChildren(...commits.slice(0,20).map(c => { const li = el('li'); li.append(link(c.message || c.sha.slice(0,7), c.url), el('small', `${c.sha.slice(0,7)} · ${c.author || 'No linked GitHub account'} · ${formatDate(c.date)}`)); return li; }));
  if (!commits.length) $('commits').append(el('li', report.coverage.commits ? 'No commits observed in the selected window.' : 'Commits could not be confirmed due to collection errors or limits.'));
  $('releases').replaceChildren(...releases.slice(0,20).map(r => { const li = el('li'); li.append(link(r.name, r.url), el('small', `${r.date.slice(0,10)}${r.prerelease ? ' · Prerelease' : ''}`)); return li; }));
  if (!releases.length) $('releases').append(el('li', report.coverage.releases ? 'No public releases observed in the selected window.' : 'Releases could not be confirmed due to collection errors or limits.'));
  if (releases.length > 20) $('releases').append(el('li', 'Showing the latest 20 · Export JSON for all collected data'));
  const authors = [...new Set(commits.map(c => c.author).filter(Boolean))];
  $('contributors').replaceChildren(...authors.slice(0,50).map(a => link(a, `https://github.com/${encodeURIComponent(a)}`)));
  if (!authors.length) $('contributors').append(el('span', 'No linked accounts observed', 'small'));
  if (authors.length > 50) $('contributors').append(el('span', 'Showing up to 50 accounts', 'small'));
  $('coverage').textContent = `${report.methodology} Commit collection: ${report.coverage.commits ? 'complete' : 'incomplete'}, Release collection: ${report.coverage.releases ? 'complete' : 'incomplete'}. API requests remaining: ${report.remaining ?? 'unknown'}.`;
  $('sources').replaceChildren(...report.evidence.map(url => { const li = el('li'); li.append(link(url, url)); return li; }));
}
export function clearReport() {
  resetImport();
  report = null;
  reportRequestRepo = null;
  setQueryState('waiting', '');
  reportShare?.reset();
  reportActionStatus('');
  setPeriodReport(null);
  setComparison();
  $('comparison').replaceChildren();
  $('report').hidden = true;
  $('empty').hidden = true;
}
export function cancelAnalysis() { controller?.abort(); }
function blockPeriodExports(blocked) {
  if (setPeriodReport.setExportBlocked) setPeriodReport.setExportBlocked(blocked);
  else setPeriodReport(blocked ? null : report); // Older cached controllers invalidate exports when cleared.
}
function presentReport(snapshot, requestedRepo = snapshot.repo) {
  resetImport();
  reportShare?.reset();
  reportActionStatus('');
  report = snapshot;
  reportRequestRepo = requestedRepo;
  queryState = hasActivityObservation(snapshot) ? 'current' : 'unconfirmed';
  loadBaseline();
  render();
  renderComparison();
  setPeriodReport(report);
}
function selectReportDays(selectedDays) {
  days = selectedDays;
  for (const button of document.querySelectorAll('[data-days]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
  }
}
function openCollectedReport(snapshot, selectedDays) {
  if (externalLock || controller) return false;
  const input = $('repo');
  $('token').value = '';
  input.value = snapshot.repo;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  $('token-result').hidden = true;
  $('repo').setAttribute('aria-invalid', 'false');
  $('token').setAttribute('aria-invalid', 'false');
  selectReportDays(selectedDays);
  presentReport(snapshot);
  status('Showing a report collected in the project comparison.');
  $('report-title').focus();
  return true;
}
function openProjectComparison(repo) {
  if (externalLock || controller || !projectComparison) return false;
  projectComparison.openFrom(repo);
  return true;
}
$('compare-current')?.addEventListener('click', () => {
  if (report) openProjectComparison(report.repo);
});
if (!reportShare) {
  // Support a cached homepage without the report-local share controls.
  $('share-current')?.addEventListener('click', () => {
    if (!report || externalLock || controller) return;
    const input = $('repo');
    input.value = report.repo;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    $('repo-share').open = true;
    $('copy-repo-link').focus();
  });
}
export async function analyzeRepository(repoInput, tokenInput = '', { trackDirect = false, reuseRepositoryMetadata = false } = {}) {
  if (controller) return;
  let repo, token;
  for (const id of ['repo', 'token']) $(id).setAttribute('aria-invalid', 'false');
  try { repo = parseRepo(repoInput); token = parseToken(tokenInput); }
  catch (error) {
    $(repo ? 'token' : 'repo').setAttribute('aria-invalid', 'true');
    setQueryState('invalid', error.message, true);
    return false;
  }
  const request = new AbortController();
  controller = request;
  const finishRefresh = trackDirect ? recordWatchlist.beginRefresh?.(repo) : null;
  let interruption = 'failed';
  blockPeriodExports(true);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; request.abort(); }, 45000);
  lockAnalysis(externalLock); $('cancel').hidden = false;
  setQueryState('pending', `Collecting public GitHub evidence for ${repo}…`);
  let pause = null, collectionError = null;
  if (trackDirect) recordAnalysis('analysis_start', 'github');
  try {
    const snapshot = await fetchReport(repo, token, {
      signal: request.signal,
      reuseRepositoryMetadata: reuseRepositoryMetadata && !token,
      onRateLimit: (message, reason) => { pause = { message, reason }; },
      onCollectionError: message => { collectionError ??= message; }
    });
    if (controller !== request) return false;
    if (request.signal.aborted) throw new Error('The query was canceled or exceeded the 45-second timeout.');
    const observed = hasActivityObservation(snapshot);
    const interrupted = pause && !(snapshot.coverage.commits && snapshot.coverage.releases);
    const preserveReport = hasActivityObservation(report) && (!observed || interrupted || collectionError);
    const success = observed && !preserveReport;
    const partial = observed && (!snapshot.coverage.commits || !snapshot.coverage.releases);
    interruption = partial ? 'partial' : success ? null : 'failed';
    if (preserveReport) {
      setQueryState(pause?.reason === 'rate-limit' ? 'limited' : 'failed',
        pause?.message ?? collectionError ?? 'GitHub repository found. Commit and release collections could not be confirmed.', true);
    } else {
      presentReport(snapshot, repo);
      const attention = pause?.message ?? collectionError;
      const resultMessage = observed
        ? attention ?? `Live GitHub query complete · API requests remaining: ${snapshot.remaining ?? 'unknown'}`
        : ['GitHub repository found. Commit and release collections could not be confirmed.', attention].filter(Boolean).join(' ');
      status(resultMessage, !observed || Boolean(attention),
        pause?.reason === 'rate-limit' ? 'limited' : queryState);
    }
    if (trackDirect) {
      recordAnalysis(success ? 'analysis_success' : 'analysis_failure', 'github');
      if (success && await recordWatchlist(repo, snapshot, { preserveOnIncomplete: true })) interruption = null;
    }
    return success;
  }
  catch (error) {
    if (controller !== request) return false;
    if (trackDirect && (!request.signal.aborted || timedOut)) recordAnalysis('analysis_failure', 'github');
    if (!report) $('empty').hidden = false;
    const state = request.signal.aborted && !timedOut ? 'canceled' : pause?.reason === 'rate-limit' ? 'limited' : 'failed';
    interruption = timedOut ? 'timeout' : state === 'canceled' ? 'canceled' : 'failed';
    setQueryState(state, timedOut ? 'The query timed out after 45 seconds.' :
      request.signal.aborted ? 'The query was canceled.' : error.message, true);
    return false;
  }
  finally {
    clearTimeout(timer);
    if (controller === request) {
      controller = null;
      blockPeriodExports(false);
      lockAnalysis(externalLock);
      $('cancel').hidden = true;
      finishRefresh?.(interruption);
    }
  }
}
async function runDirectAnalysis({ reuseRepositoryMetadata = true } = {}) {
  if (externalLock || controller) return null;
  $('token-result').hidden = true;
  const success = await analyzeRepository($('repo').value, $('token').value, { trackDirect: true, reuseRepositoryMetadata });
  if (success) $('report-title').focus();
  return success;
}
$('query').addEventListener('submit', event => {
  event.preventDefault();
  return runDirectAnalysis();
});
for (const id of ['repo', 'token']) $(id).addEventListener('input', editQuery);
$('live-github-demo')?.addEventListener('click', () => {
  if (externalLock || controller) return;
  $('repo').value = 'dnfl1999/memediff';
  $('token').value = '';
  $('query').requestSubmit();
});
$('cancel').addEventListener('click', () => controller?.abort());
document.querySelectorAll('[data-days]').forEach(button => button.addEventListener('click', () => {
  selectReportDays(Number(button.dataset.days));
  if (report) render();
}));
$('save').addEventListener('click', () => { if (!report) return; try { localStorage.setItem(key(), JSON.stringify(report)); resetImport(); loadBaseline(); renderComparison(); reportActionStatus('Report saved as the baseline in this browser. It will be used for the next query.'); } catch { reportActionStatus('Could not save the baseline. Check browser storage and privacy settings.', true); } });
$('clear').addEventListener('click', () => { if (!report) return; try { localStorage.removeItem(key()); resetImport(); setComparison(); renderComparison(); reportActionStatus('Local baseline cleared for this project.'); } catch { reportActionStatus('Could not access browser storage.', true); } });
function download(blob, extension, snapshot = report) {
  downloadBlob(blob, `memediff-${snapshot.repo.replace('/', '-')}-${snapshot.fetchedAt.slice(0,10)}.${extension}`);
}
$('json').addEventListener('click', () => { if (report) { download(new Blob([JSON.stringify({ ...report, comparison, selectedDays: days }, null, 2)], { type:'application/json' }), 'json'); reportActionStatus('JSON export requested. Check your browser downloads.'); } });
$('png').addEventListener('click', () => {
  if (!report) return;
  const snapshot = report;
  try {
    const { canvas, context } = pngCanvas(1400, comparison ? 1260 : 1020);
    drawReceipt(context, snapshot, days, comparison);
    canvas.toBlob(blob => {
      if (blob) download(blob, 'png', snapshot);
      if (report === snapshot) reportActionStatus(blob ? 'PNG export requested. Check your browser downloads.' : 'Could not generate the PNG.', !blob);
    }, 'image/png');
  } catch { reportActionStatus('This browser could not generate the PNG. Use JSON export instead.', true); }
});

function importStatus(message, error = false) {
  $('import-status').textContent = message;
  $('import-status').classList.toggle('error', error);
}
function resetImport() {
  importGeneration++; importCandidate = null;
  $('import-preview').hidden = true; $('import-file').value = '';
  $('import-apply').disabled = true; $('import-save').disabled = true;
  importStatus('Files stay on this device. No upload or network request is made.');
}
$('import-open').addEventListener('click', () => {
  if (!report || controller || externalLock) return;
  $('import-file').value = ''; $('import-file').click();
});
$('import-file').addEventListener('change', async () => {
  const file = $('import-file').files?.[0];
  if (!file || !report || controller || externalLock) return;
  const current = report, generation = ++importGeneration;
  try {
    const candidate = await readImportFile(file, current);
    if (generation !== importGeneration || current !== report || controller || externalLock) return;
    importCandidate = candidate;
    const preview = $('import-details'); preview.replaceChildren();
    for (const [label, value] of [['Repository',candidate.repo],['Token CA',candidate.token || 'Not recorded (repository-only report)'],['Branch',candidate.branch || 'No branch'],['Previous observation (UTC)',formatDate(candidate.fetchedAt)],['Current live observation (UTC)',formatDate(current.fetchedAt)],['Collection', 'Commits: ' + (candidate.coverage.commits ? 'complete' : 'incomplete') + ' · Releases: ' + (candidate.coverage.releases ? 'complete' : 'incomplete')]]) {
      preview.append(el('dt', label), el('dd', value));
    }
    $('import-preview').hidden = false; $('import-apply').disabled = false; $('import-save').disabled = true;
    importStatus('Structure and identity match. Preview only: your comparison and saved baseline have not changed. File contents are not authenticated.');
    $('import-title').focus({preventScroll:true}); $('import-preview').scrollIntoView({block:'nearest'});
  } catch (e) {
    if (generation === importGeneration && current === report) importStatus(e.message + ' Existing results and saved baseline are unchanged.', true);
  }
});
$('import-apply').addEventListener('click', () => {
  if (!report || !importCandidate || controller || externalLock) return;
  setComparison(importCandidate, true); renderComparison(); $('import-save').disabled = false;
  importStatus('Comparing with imported JSON in memory only. The existing browser baseline is unchanged.');
});
$('import-save').addEventListener('click', () => {
  if (!report || !importCandidate || controller || externalLock || $('import-save').disabled) return;
  try {
    localStorage.setItem(key(), JSON.stringify({ ...importCandidate, baselineOrigin: 'imported-json' }));
    importStatus('Imported baseline saved in this browser, replacing the baseline for this exact repository, branch and CA. It remains unverified.');
  } catch { importStatus('Could not save the imported baseline. The in-memory comparison is still available.', true); }
});
$('import-dismiss').addEventListener('click', () => { resetImport(); importStatus('Preview canceled. The current comparison and saved baseline are unchanged.'); });
$('import-restore').addEventListener('click', () => { if (!report) return; resetImport(); loadBaseline(); renderComparison(); importStatus('Returned to the saved browser baseline without changing storage.'); });
