import { DAY, inWindow, parseRepo } from './core.js';
import { dailyRateLabel, hasActivityObservation, rollingActivity } from './activity-rate.js';
import { observedCount, periodRange } from './period-evidence.js';
import { el, link } from './report-dom.js';
import { compareProjects } from './project-comparison.js';
import { sharedProjectComparison } from './share.js';
import { readWatchlist } from './watchlist.js';

const count = (value, complete) => observedCount(value > 0 || complete ? value : null, complete);

function normalizedRepo(value) {
  try { return parseRepo(value); }
  catch { return null; }
}

function collectionWarning(result) {
  const { report, rateLimit, collectionInterrupted } = result;
  if (!report) return 'Report unavailable. ' + (rateLimit || result.error);
  const missing = [];
  if (!report.coverage.commits) missing.push('commits');
  if (!report.coverage.releases) missing.push('public releases');
  const reason = rateLimit || (collectionInterrupted ? 'Collection interrupted.' : '');
  if (!missing.length && !reason && hasActivityObservation(report)) return '';
  const state = hasActivityObservation(report) ? 'Partial collection.' : 'Activity unavailable.';
  return [state, missing.length ? 'Incomplete: ' + missing.join(' and ') + '.' : '', reason].filter(Boolean).join(' ');
}

function releaseEvidence(report, days) {
  const evidence = el('p', null, 'comparison-release');
  evidence.style.overflowWrap = 'anywhere';
  const now = Date.parse(report.fetchedAt);
  const complete = report.coverage.releases;
  let latest = null;
  for (const row of report.releases) {
    if (!inWindow(row.date, now, days)) continue;
    if (!latest || Date.parse(row.date) > Date.parse(latest.date)) latest = row;
  }
  if (!latest) {
    evidence.textContent = complete ? 'No public releases in this period.' : 'Public releases unknown for this period.';
    return { evidence, url: null };
  }
  const label = complete ? 'Latest public release' : 'Latest observed release · Incomplete collection';
  const name = latest.name || latest.tag || 'Unnamed release';
  const type = latest.prerelease === true ? 'Pre-release' :
    latest.prerelease === false ? 'Regular release' : 'Release type unknown';
  let url = null;
  try {
    const source = new URL(latest.url);
    const prefix = '/' + report.repo.toLowerCase() + '/releases/tag/';
    if (source.origin === 'https://github.com' && !source.username && !source.password &&
        source.pathname.toLowerCase().startsWith(prefix) && source.pathname.length > prefix.length) {
      url = source.href;
    }
  } catch { /* Keep the observed release visible without an invalid source. */ }
  evidence.append(el('strong', label), el('br'), url ? link(name, url) : el('span', name),
    el('br'), el('span', type + ' · ' + new Date(latest.date).toISOString(), 'small'));
  if (!url) evidence.append(el('br'), el('span', 'Release link unavailable.', 'small'));
  return { evidence, url };
}

function summaryCard(result, days, openReport) {
  const card = el('article', null, 'period-activity');
  const repo = result.report?.repo ?? result.repo;
  const title = el('h3');
  title.append(link(repo, 'https://github.com/' + repo));
  card.setAttribute('aria-label', repo + ' comparison');
  card.append(title);
  const warning = collectionWarning(result);
  if (warning) card.append(el('p', (result.report ? '' : 'Unknown · ') + warning, 'warning'));
  if (!result.report) return card;
  const { report } = result;
  const metrics = report.metrics[days];
  const rate = rollingActivity(report, days)?.rate ?? null;
  const values = [
    ['Commits', count(metrics.commits, report.coverage.commits)],
    ['Public releases', count(metrics.releases, report.coverage.releases)],
    ['Linked GitHub authors', count(metrics.contributors, report.coverage.commits)],
    ['Daily commit rate', dailyRateLabel(rate)]
  ];
  const stats = el('dl', null, 'project-stats');
  for (const [label, value] of values) stats.append(el('dt', label), el('dd', value));
  const release = releaseEvidence(report, days);
  const detail = el('details', null, 'period-evidence');
  const candidates = [
    report.commits.find(row => inWindow(row.date, Date.parse(report.fetchedAt), days))?.url,
    release.url,
    ...report.evidence
  ].filter(Boolean);
  const sources = el('ul', null, 'source-list');
  for (const url of new Set(candidates)) {
    const item = el('li');
    item.append(link(url, url));
    sources.append(item);
  }
  detail.append(el('summary', 'Original GitHub evidence'), sources);
  const button = el('button', 'Open report and exports');
  button.type = 'button';
  button.addEventListener('click', () => openReport(report, days));
  card.append(
    el('p', 'Default branch ' + (report.branch ?? 'Unavailable'), 'small'),
    el('p', 'Commit collection ' + (report.coverage.commits ? 'complete' : 'incomplete') +
      ' · Release collection ' + (report.coverage.releases ? 'complete' : 'incomplete'), 'small'),
    stats, release.evidence, detail, button
  );
  return card;
}

export function bindProjectComparison(root, { acquire, openReport, record }) {
  if (!root?.querySelector) return;
  const form = root.querySelector('form');
  const [first, second] = form.querySelectorAll('input');
  const duration = form.querySelector('#project-days');
  const savedSecond = form.querySelector('#project-watchlist-b');
  const savedLabel = savedSecond.parentElement;
  const placeholder = savedSecond.options[0];
  const submit = form.querySelector('[type="submit"]');
  const controls = [first, second, savedSecond, duration, submit];
  const cancel = root.querySelector('#cancel-project-comparison');
  const status = root.querySelector('#project-status');
  const results = root.querySelector('#project-results');
  let controller = null;
  let applied = null;

  function say(message, error = false) {
    status.textContent = message;
    status.classList.toggle('error', error);
  }

  function matchesInputs(comparison) {
    return normalizedRepo(first.value) === comparison.projects[0].repo &&
      normalizedRepo(second.value) === comparison.projects[1].repo;
  }

  function refreshWatchlist() {
    if (!root.open) return;
    let entries = [];
    try { entries = readWatchlist(localStorage); }
    catch { /* Manual repository input is available if local storage cannot be read. */ }
    const current = normalizedRepo(first.value);
    const options = entries.filter(({ repo }) => repo !== current).map(({ repo }) => {
      const option = el('option', repo);
      option.value = repo;
      return option;
    });
    savedSecond.replaceChildren(placeholder, ...options);
    savedSecond.value = '';
    savedLabel.hidden = options.length === 0;
    if (savedLabel.hidden && document.activeElement === savedSecond) second.focus();
  }

  function setRepository(input, value) {
    if (input.value === value) return;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function openFrom(repo) {
    root.open = true;
    setRepository(first, repo);
    if (normalizedRepo(second.value) === repo) setRepository(second, '');
    refreshWatchlist();
    (savedLabel.hidden ? second : savedSecond).focus();
  }

  function render() {
    results.hidden = !applied;
    results.replaceChildren();
    if (!applied) return;
    const days = Number(duration.value);
    const window = periodRange(applied.now - days * DAY, applied.now + 1);
    const cards = el('div', null, 'period-pair');
    cards.append(...applied.projects.map(project => summaryCard(project, days, (report, selectedDays) => {
      if (!openReport(report, selectedDays)) say('Wait for the current analysis or cancel it before opening a report.', true);
    })));
    results.append(el('p', 'Applied project comparison period: ' + days + ' days · Shared UTC observation window ' + window, 'period-range'), cards);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (controller) return;
    const release = acquire();
    if (!release) {
      say('Wait for the current analysis or cancel it before comparing projects.', true);
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 60000);
    const previous = applied;
    applied = null;
    render();
    for (const control of controls) control.disabled = true;
    cancel.hidden = false;
    say('Collecting both GitHub reports for the same UTC window…');
    try {
      const comparison = await compareProjects(first.value, second.value, { signal });
      signal.throwIfAborted();
      applied = comparison;
      for (const row of applied.projects) {
        if (row.report) {
          record(row.repo, row.report, { preserveOnIncomplete: true });
        }
      }
      render();
      const warnings = [];
      for (const row of applied.projects) {
        const warning = collectionWarning(row);
        if (warning) warnings.push((row.report?.repo ?? row.repo) + ': ' + warning);
      }
      say(warnings.length ? warnings.join(' ') : 'Project comparison ready.', warnings.length > 0);
    } catch (error) {
      if (!signal.aborted) {
        say(error.message, true);
        return;
      }
      let message = timedOut ? 'Project comparison timed out.' : 'Project comparison canceled.';
      if (previous && matchesInputs(previous)) {
        applied = previous;
        render();
        message += ' Showing the previous comparison from ' + new Date(previous.now).toISOString() + '.';
      }
      say(message, true);
    } finally {
      clearTimeout(timer);
      controller = null;
      for (const control of controls) control.disabled = false;
      cancel.hidden = true;
      release();
    }
  });
  cancel.addEventListener('click', () => controller?.abort());
  duration.addEventListener('change', render);
  root.addEventListener('toggle', refreshWatchlist);
  first.addEventListener('input', refreshWatchlist);
  savedSecond.addEventListener('change', () => {
    if (!savedSecond.value) return;
    setRepository(second, savedSecond.value);
    savedSecond.value = '';
    (normalizedRepo(first.value) ? submit : first).focus();
  });
  for (const input of [first, second]) input.addEventListener('input', () => {
    if (!applied || matchesInputs(applied)) return;
    applied = null;
    render();
    say('Repositories changed. Select Compare projects to collect the new pair.');
  });

  try {
    const shared = sharedProjectComparison(window.location.search);
    if (shared) {
      [first.value, second.value] = shared.repositories;
      duration.value = String(shared.days);
      root.open = true;
      say('Shared comparison loaded. Select Compare projects to query GitHub.');
    }
  } catch {
    if (window.location.hash === '#compare-projects') root.open = true;
    if (root.open) say('Invalid comparison link. Enter two different public GitHub repositories and choose a period.', true);
  }
  return { openFrom, refreshWatchlist };
}
