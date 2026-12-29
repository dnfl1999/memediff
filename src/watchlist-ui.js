import { formatDate } from './format.js';
import { dailyCommitRate, dailyRateLabel } from './activity-rate.js';
import { observedCount } from './period-evidence.js';
import { el, link } from './report-dom.js';
import { downloadBlob } from './download.js';
import { bindWatch } from './watch-ui.js';
import { parseRepo } from './core.js';
import * as watchlist from './watchlist.js';

// A cached data module can still back the list while it lacks newer weekly actions.
const { addWatchedRepo, exportWatchlist, exportWatchlistWeeklySummary, importWatchlist, isStaleWatchlistObservation,
  MAX_WATCHLIST_BACKUP_BYTES, readWatchlist, recordWatchedObservation, removeWatchedRepo, savedWatchlistObservation,
  summarizeSavedWeeks, watchlistObservationFreshness, watchlistWeeklyRelease, WATCHLIST_KEY, WATCHLIST_WEEKLY_SCOPE } = watchlist;

function activity(entry) {
  const count = (value, complete) => observedCount(complete || value > 0 ? value : null, complete);
  const commits = `${count(entry.commits, entry.commitsComplete)} ${entry.commits === 1 ? 'commit' : 'commits'}`;
  const releases = `${count(entry.releases, entry.releasesComplete)} public ${entry.releases === 1 ? 'release' : 'releases'}`;
  return `${commits} · ${releases}`;
}

export function bindWatchlist(root, { currentReport, wasAnalysisCanceled, analyze, compare, quickAdd, openLink, onWatchlistChange, acquire }) {
  if (!root?.querySelector) return () => {};
  const form = root.querySelector('form');
  const input = form.querySelector('input');
  const status = root.querySelector('[role="status"]');
  const list = root.querySelector('ul');
  const weeklySummary = root.querySelector('#watchlist-weekly-summary');
  const weeklyCounts = weeklySummary.querySelector('p');
  const staleCountNote = document.createTextNode('');
  const ageLabels = new Map();
  const canExportWeek = typeof exportWatchlistWeeklySummary === 'function';
  const weeklyDownload = weeklySummary.querySelector('#watchlist-weekly-download');
  const weeklyCopy = canExportWeek ? weeklySummary.querySelector('#watchlist-weekly-copy') : null;
  const weeklyCopyFallback = weeklySummary.querySelector('#watchlist-weekly-copy-fallback');
  const weeklyCopyText = weeklyCopyFallback?.querySelector('textarea');
  const backup = root.querySelector('#watchlist-export');
  const restore = root.querySelector('#watchlist-import');
  const backupFile = root.querySelector('#watchlist-file');
  let analyzingRepo = null;
  const failedRepos = new Set();
  const retained = new Map();
  let copyingWeekly = false;
  let weeklyCopyRevision = 0;
  let weeklyTextAt;
  const manualWeeklyCopyMessage = 'Clipboard unavailable. Copy the selected weekly summary manually.';
  const reviewSelectionMessage = 'Weekly summary updated. Review the selection and copy again.';
  const updateWatch = bindWatch(root.querySelector('#watch'), acquire);

  async function update(operation) {
    const locks = window.navigator?.locks;
    const result = await (locks ? locks.request(WATCHLIST_KEY, operation) : operation());
    onWatchlistChange?.();
    return result;
  }

  function say(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  async function add(value, snapshot = currentReport()) {
    try {
      const repo = await update(() => addWatchedRepo(localStorage, value, snapshot));
      render();
      say(`Added ${repo}.`);
      return true;
    } catch (error) {
      say(error instanceof DOMException ? 'Could not save the watchlist in this browser.' : error.message, true);
      return false;
    }
  }

  function clearManualCopy() {
    if (!weeklyCopyText) return;
    weeklyCopyFallback.hidden = true;
    weeklyCopyText.value = '';
    if ([manualWeeklyCopyMessage, reviewSelectionMessage].includes(status.textContent)) say('');
  }

  function updateWeeklyActions(hasWeeks) {
    if (weeklyDownload) weeklyDownload.disabled = !hasWeeks;
    if (weeklyCopy && weeklyCopyText) {
      weeklyCopyRevision++;
      weeklyCopy.disabled = !hasWeeks;
      clearManualCopy();
    }
  }

  function refreshAges(now = Date.now()) {
    if (!root.open) return;
    let staleCount = 0;
    for (const [last, label] of ageLabels) {
      const stale = isStaleWatchlistObservation?.(last, now);
      if (stale && last.week) staleCount++;
      const limitations = [
        watchlistObservationFreshness?.(last, now) ?? (stale ? 'Observation older than 7 days' : ''),
        last.commitsComplete ? '' : 'Incomplete commit collection',
        last.releasesComplete ? '' : 'Incomplete release collection'
      ].filter(Boolean);
      label.textContent = limitations.join(' · ');
      label.hidden = !limitations.length;
    }
    staleCountNote.data = staleCount ? ` Saved observations older than 7 days: ${staleCount}.` : '';
  }

  function weeklyText(action) {
    const now = Date.now();
    refreshAges(now);
    let summary;
    try {
      summary = exportWatchlistWeeklySummary(localStorage, now);
    } catch {
      clearManualCopy();
      say('Could not read the weekly summary in this browser.', true);
      return;
    }
    if (!summary) {
      render();
      say(`No saved weekly observations to ${action}.`, true);
      return;
    }
    if (weeklyCopyText && !weeklyCopyFallback.hidden && weeklyCopyText.value !== summary) {
      const { value, selectionStart, selectionEnd, selectionDirection } = weeklyCopyText;
      // An age label can change length in more than one project at a time.
      // Match by line so selections between those labels stay on the same project.
      const lines = summary.split('\n');
      function position(index) {
        const prefix = value.slice(0, index).split('\n');
        const row = prefix.length - 1;
        if (index === value.length || row >= lines.length) return summary.length;
        const offset = lines.slice(0, row).reduce((n, line) => n + line.length + 1, 0);
        const column = value[index] === '\n' ? lines[row].length : Math.min(prefix[row].length, lines[row].length);
        return offset + column;
      }
      weeklyCopyText.value = summary;
      weeklyCopyText.setSelectionRange(position(selectionStart), position(selectionEnd), selectionDirection);
    }
    weeklyTextAt = now;
    return summary;
  }

  function refreshOnReturn() {
    if (!root.open) return;
    if (!weeklyCopyText || weeklyCopyFallback.hidden) return refreshAges();
    weeklyText('copy');
  }

  function render(pickRepo) {
    ageLabels.clear();
    if (!root.open) return;
    try {
      const entries = readWatchlist(localStorage);
      updateWatch(entries, typeof pickRepo === 'string' ? pickRepo : null);
      const observations = entries.map(({ repo, last: stored, restored }) => ({
        repo, stored, restored, last: savedWatchlistObservation(stored, repo)
      }));
      const { active, quiet, unknown, missing } = summarizeSavedWeeks(observations.map(({ last }) => last));
      weeklySummary.hidden = observations.length === 0;
      updateWeeklyActions(observations.length > missing);
      weeklyCounts.textContent = `${active} with observed activity · ${quiet} with confirmed zero activity · ${unknown} with unknown activity · ${missing} without a saved week. ${WATCHLIST_WEEKLY_SCOPE ?? 'Each project uses its own saved UTC window.'}`;
      weeklyCounts.append(staleCountNote);
      list.replaceChildren(...observations.map(watchedItem));
      refreshAges();
      if (!entries.length) list.append(el('li', 'Your watchlist is empty.', 'small'));
      if (backup) backup.disabled = !entries.length;
    } catch {
      updateWatch(null);
      weeklySummary.hidden = true;
      weeklyCounts.textContent = '';
      updateWeeklyActions(false);
      list.replaceChildren();
      if (backup) backup.disabled = true;
      say('Could not read the watchlist in this browser.', true);
    }
  }

  function watchedItem({ repo, stored, restored, last }) {
    const item = el('li');
    const name = el('h3');
    name.append(link(repo, `https://github.com/${repo}`));
    let label;
    if (repo === analyzingRepo) label = 'Analyzing…';
    else if (failedRepos.has(repo)) label = 'Analysis failed';
    else if (last && (!last.commitsComplete || !last.releasesComplete)) label = 'Partial observation';
    else if (!stored) label = restored === true ? 'No saved observation' : 'Not analyzed yet';
    if (label) name.append(' ', el('span', label, 'watchlist-analysis-status'));
    item.append(name);
    if (last) {
      const attempt = retained.get(repo);
      if (attempt && attempt.key !== watchlist.savedObservationKey?.({ repo, last: stored })) retained.delete(repo);
      else if (attempt && repo !== analyzingRepo) {
        const reason = { partial: 'Partial refresh', timeout: 'Refresh timed out', canceled: 'Refresh canceled', failed: 'Refresh failed' };
        const note = el('p', reason[attempt.reason] + '. Showing the last saved observation. ', 'small watchlist-retained');
        const time = el('time', formatDate(last.observedAt));
        time.dateTime = last.observedAt;
        note.append(last.week ? 'The weekly summary still uses the observation from ' : 'Observed at ', time, '.');
        item.append(note);
      }
      const weeklyRelease = watchlistWeeklyRelease?.(last);
      item.append(el('p', `Last analyzed ${formatDate(last.observedAt)} · ${last.branch || 'No default branch'}`, 'small'));
      const ageLabel = el('p', null, 'small');
      ageLabels.set(last, ageLabel);
      item.append(ageLabel);
      if (last.week) {
        const week = last.week;
        const duration = Date.parse(last.observedAt) - Date.parse(week.since);
        const rate = dailyCommitRate(week.commits, duration, last.commitsComplete);
        item.append(el('p', `Saved 7-day observation · ${activity({ ...last, ...week })} · Daily rate ${dailyRateLabel(rate)}`, 'small'));
        item.append(el('p', `${formatDate(week.since)} → ${formatDate(last.observedAt)}`, 'small watchlist-week-window'));
        if (week.rateDelta !== null) item.append(el('p', `Daily rate change from the previous 7-day observation ${dailyRateLabel(week.rateDelta, true)}`, 'small'));
        const evidence = el('p', null, 'watchlist-week-evidence');
        if (week.commit) evidence.append(link('Observed commit', week.commit));
        const release = weeklyRelease?.url ?? week.release;
        if (release && release !== last.latestRelease?.url) evidence.append(link('Observed release', release));
        if (evidence.childNodes.length) item.append(evidence);
      }
      if (last.change?.differentSource) item.append(el('p', 'Change since previous analysis Unknown · Default branch or repository changed.', 'small'));
      else if (last.change) {
        const { change } = last;
        item.append(el('p', `Observed after ${formatDate(change.previousAt)} · ${activity(change)}${change.clipped ? ' · Earlier dates are outside the current collection' : ''}`, 'small watchlist-change'));
      }
      if (last.latestRelease) {
        const { date, name, url, prerelease } = last.latestRelease;
        const scope = weeklyRelease?.date ? 'saved week' : '30-day collection';
        const release = el('p', `Latest observed public release in the ${scope} · `, 'small');
        release.append(link(name || 'Open release', url), document.createTextNode(
          ` · ${formatDate(date)}${prerelease ? ' · Prerelease' : ''}`));
        item.append(release);
      } else if (!last.releasesComplete || last.releases > 0) {
        item.append(el('p', 'Latest release details unavailable in this saved observation.', 'small'));
      }
      item.append(el('p', `30-day observation · ${activity(last)}`, 'small'));
    } else if (stored) {
      item.append(el('p', 'Saved observation unavailable. Analyze again to update it.', 'small'));
    } else if (repo !== analyzingRepo) {
      item.append(el('p', 'Run an analysis to save an observation in this browser.', 'small'));
    }
    const actions = el('div', null, 'actions');
    const run = el('button', last ? 'Analyze again' : 'Analyze');
    run.type = 'button';
    run.disabled = analyzingRepo !== null;
    run.setAttribute('aria-label', `${run.textContent} ${repo}`);
    run.addEventListener('click', async () => {
      if (analyzingRepo) return;
      analyzingRepo = repo;
      render();
      say(`Analyzing ${repo}…`);
      try {
        const result = await analyze(repo);
        if (result === null) say('Wait for the current analysis or cancel it before proceeding.', true);
        else if (!result && wasAnalysisCanceled?.()) {
          failedRepos.delete(repo);
          say(`Analysis canceled for ${repo}.`);
        } else if (retained.get(repo)?.reason === 'partial') {
          failedRepos.delete(repo);
          say(`Partial results for ${repo}.`);
        } else if (!result) {
          failedRepos.add(repo);
          const message = retained.get(repo)?.reason === 'timeout' ? 'Analysis timed out' : 'Analysis did not complete';
          say(`${message} for ${repo}. Check the status by the GitHub input.`, true);
        } else if (!status.classList.contains('error')) {
          failedRepos.delete(repo);
          const current = currentReport();
          const completed = current?.coverage?.commits === false || current?.coverage?.releases === false
            ? 'Partial results for' : 'Analysis complete for';
          say(`${completed} ${current?.repo ?? repo}.`);
        }
      } finally {
        analyzingRepo = null;
        render();
      }
    });
    const compareButton = el('button', 'Compare');
    compareButton.type = 'button';
    compareButton.disabled = analyzingRepo !== null;
    compareButton.setAttribute('aria-label', `Compare ${repo}`);
    compareButton.addEventListener('click', () => {
      if (!compare(repo)) say('Wait for the current analysis before starting a comparison.', true);
    });
    const remove = el('button', 'Remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove ${repo}`);
    remove.addEventListener('click', async () => {
      try {
        await update(() => removeWatchedRepo(localStorage, repo));
        failedRepos.delete(repo);
        retained.delete(repo);
        render();
        say(`Removed ${repo}.`);
        input.focus();
      } catch {
        say('Could not update the watchlist in this browser.', true);
      }
    });
    actions.append(run, compareButton, remove);
    item.append(actions);
    return item;
  }

  root.addEventListener('toggle', render);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshOnReturn();
  });
  window.addEventListener('pageshow', refreshOnReturn);
  function openFromHash() {
    if (['#watchlist', '#watch'].includes(window.location.hash)) root.open = true;
  }
  const search = document.getElementById('repository-search');
  document.getElementById('open-watch')?.addEventListener('click', event => {
    if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) root.open = true;
  });
  root.querySelector('#watch-search')?.addEventListener('click', () => {
    search.open = true;
    search.scrollIntoView({ block: 'start' });
    const name = search.querySelector('#search-name');
    name.focus();
    name.select();
  });
  const include = form.querySelector('#watch-include');
  const useUrl = root.querySelector('#watch-url');
  if (include && useUrl && root.querySelector('#watch-added')) {
    useUrl.hidden = false;
    include.closest('label').hidden = false;
    useUrl.addEventListener('click', () => {
      include.checked = true;
      input.focus();
      input.select();
    });
  }
  async function selectForWatch(value, snapshot = null) {
    try {
      const repo = parseRepo(value);
      await update(() => {
        if (!readWatchlist(localStorage).some(item => item.repo === repo)) addWatchedRepo(localStorage, repo, snapshot);
      });
      root.open = true;
      say('');
      render(repo);
      return true;
    } catch (error) {
      root.open = true;
      say(error instanceof DOMException ? 'Could not save the watchlist in this browser.' : error.message, true);
      status.focus();
      return false;
    }
  }
  search?.addEventListener('click', async event => {
    const button = event.target.closest('button[data-watch-repo]');
    if (!button || !root.querySelector('#watch-added')) return;
    button.disabled = true;
    try {
      await selectForWatch(button.dataset.watchRepo);
    } finally {
      button.disabled = false;
    }
  });
  openLink?.addEventListener('click', event => {
    if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) root.open = true;
  });
  window.addEventListener('hashchange', openFromHash);
  openFromHash();
  window.addEventListener('storage', event => {
    if (event.key === WATCHLIST_KEY || event.key === null) {
      render();
      onWatchlistChange?.();
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const value = input.value;
    const pick = include?.checked;
    const added = pick ? await selectForWatch(value, currentReport()) : await add(value);
    if (added && input.value === value) {
      input.value = '';
      if (pick) include.checked = false;
    }
  });

  quickAdd?.addEventListener('click', async () => {
    const current = currentReport();
    if (!current) return;
    root.open = true;
    await add(current.repo, current);
    status.focus();
  });

  if (weeklyCopy && weeklyCopyText) {
    weeklyCopy.hidden = false;
    weeklyCopyText.addEventListener('copy', event => {
      if (event.defaultPrevented || !root.open || weeklyCopyFallback.hidden) return;
      const { value, selectionStart, selectionEnd } = weeklyCopyText;
      if (selectionStart === selectionEnd) return;
      if (status.textContent === reviewSelectionMessage) say(manualWeeklyCopyMessage, true);
      const displayedAt = weeklyTextAt;
      const current = weeklyText('copy');
      if (current === value) return;
      event.preventDefault();
      if (!current) return;
      const selected = current.slice(weeklyCopyText.selectionStart, weeklyCopyText.selectionEnd);
      const all = selectionStart === 0 && selectionEnd === value.length;
      try {
        // Never silently copy new project data if storage changed before its event arrived.
        const safe = all ? exportWatchlistWeeklySummary(localStorage, displayedAt) === value
          : selected === value.slice(selectionStart, selectionEnd);
        if (safe && event.clipboardData) {
          event.clipboardData.setData('text/plain', selected);
          return;
        }
      } catch { /* Keep the updated selection available for a manual retry. */ }
      say(reviewSelectionMessage, true);
    });
    weeklyCopy.addEventListener('click', async () => {
      if (copyingWeekly) return;
      const summary = weeklyText('copy');
      if (!summary) return;

      const revision = ++weeklyCopyRevision;
      copyingWeekly = true;
      clearManualCopy();
      try {
        await navigator.clipboard.writeText(summary);
        if (revision === weeklyCopyRevision && root.open) say('Weekly summary copied.');
      } catch {
        if (revision !== weeklyCopyRevision || !root.open) return;
        // Clipboard permission can stay pending while the tab is in the background.
        const current = weeklyText('copy');
        if (!current) return;
        weeklyCopyText.value = current;
        weeklyCopyFallback.hidden = false;
        weeklyCopyText.focus();
        weeklyCopyText.select();
        say(manualWeeklyCopyMessage, true);
      } finally {
        copyingWeekly = false;
      }
    });
  }

  function downloadWeek() {
    try {
      const summary = weeklyText('download');
      if (!summary) return;
      const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' });
      downloadBlob(blob, 'memediff-watchlist-weekly.txt', { trackReport: false });
      say('Weekly summary download requested.');
    } catch {
      say('Could not download the weekly summary in this browser.', true);
    }
  }
  if (weeklyDownload) {
    weeklyDownload.hidden = !canExportWeek;
    if (canExportWeek) weeklyDownload.addEventListener('click', downloadWeek);
  }

  backup?.addEventListener('click', () => {
    try {
      const blob = new Blob([exportWatchlist(localStorage)], { type: 'application/json' });
      downloadBlob(blob, 'memediff-watchlist.json', { trackReport: false });
      say('Watchlist backup requested.');
    } catch {
      say('Could not export the watchlist in this browser.', true);
    }
  });
  restore?.addEventListener('click', () => backupFile.click());
  backupFile?.addEventListener('change', async () => {
    const [file] = backupFile.files;
    backupFile.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_WATCHLIST_BACKUP_BYTES) throw new Error('Choose a watchlist JSON file up to 16 KiB.');
      const text = await file.text();
      const { added, existing } = await update(() => importWatchlist(localStorage, text));
      render();
      say(`Added ${added} · Already on watchlist ${existing}.`);
    } catch (error) {
      say(error instanceof DOMException ? 'Could not read or save the watchlist file.' : error.message, true);
    }
  });

  async function record(requestedRepo, report, options) {
    try {
      if (await update(() => recordWatchedObservation(localStorage, requestedRepo, report, options))) {
        failedRepos.delete(requestedRepo);
        failedRepos.delete(report.repo);
        retained.delete(requestedRepo);
        retained.delete(report.repo);
        render();
        return true;
      }
    } catch (error) {
      say(error instanceof DOMException ? 'Could not save the last observation to the watchlist.' : error.message, true);
    }
    return false;
  }

  // Keep notices in this tab only. A skipped write alone does not prove preservation.
  record.beginRefresh = repo => {
    function currentKey() {
      try {
        return watchlist.savedObservationKey?.(readWatchlist(localStorage).find(entry => entry.repo === repo));
      } catch { return null; }
    }
    retained.delete(repo);
    const key = currentKey();
    if (!key) return;
    return reason => {
      if (reason && currentKey() === key) retained.set(repo, { key, reason });
      if (reason && repo !== analyzingRepo) render();
    };
  };
  return record;
}
