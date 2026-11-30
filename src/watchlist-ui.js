import { formatDate } from './format.js';
import { observedCount } from './period-evidence.js';
import { el, link } from './report-dom.js';
import { addWatchedRepo, readWatchlist, recordWatchedObservation, removeWatchedRepo, WATCHLIST_KEY } from './watchlist.js';

function activity(entry) {
  const commits = `${observedCount(entry.commits, entry.commitsComplete)} ${entry.commits === 1 ? 'commit' : 'commits'}`;
  const releases = `${observedCount(entry.releases, entry.releasesComplete)} public ${entry.releases === 1 ? 'release' : 'releases'}`;
  return `${commits} · ${releases}`;
}

export function bindWatchlist(root, { currentReport, analyze }) {
  if (!root?.querySelector) return () => {};
  const form = root.querySelector('form');
  const input = form.querySelector('input');
  const status = root.querySelector('[role="status"]');
  const list = root.querySelector('ul');
  let busy = false;

  function say(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  function render() {
    if (!root.open) return;
    try {
      const entries = readWatchlist(localStorage);
      list.replaceChildren(...entries.map(watchedItem));
      if (!entries.length) list.append(el('li', 'Your watchlist is empty.', 'small'));
    } catch {
      list.replaceChildren();
      say('Could not read the watchlist in this browser.', true);
    }
  }

  function watchedItem({ repo, last }) {
    const item = el('li');
    const name = el('h3');
    name.append(link(repo, `https://github.com/${repo}`));
    item.append(name);
    if (last) {
      item.append(el('p', `Last analyzed ${formatDate(last.observedAt)} · ${last.branch || 'No default branch'}`, 'small'));
      item.append(el('p', `30-day observation · ${activity(last)}`, 'small'));
      if (last.change?.differentSource) item.append(el('p', 'Change since previous analysis Unknown · Default branch or repository changed.', 'small'));
      else if (last.change) {
        const { change } = last;
        item.append(el('p', `Observed after ${formatDate(change.previousAt)} · ${activity(change)}${change.clipped ? ' · Earlier dates are outside the current collection' : ''}`, 'small watchlist-change'));
      }
    } else {
      item.append(el('p', 'Run an analysis to save the first observation.', 'small'));
    }
    const actions = el('div', null, 'actions');
    const run = el('button', last ? 'Analyze again' : 'Analyze');
    run.type = 'button';
    run.disabled = busy;
    run.setAttribute('aria-label', `${run.textContent} ${repo}`);
    run.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      say(`Analyzing ${repo}…`);
      try {
        const result = await analyze(repo);
        if (result === null) say('Wait for the current analysis or cancel it before proceeding.', true);
        else if (!result) say('Analysis did not complete. Check the status by the GitHub input.', true);
        else if (!status.classList.contains('error')) say(`Analysis complete for ${repo}.`);
      } finally {
        busy = false;
        render();
      }
    });
    const remove = el('button', 'Remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove ${repo}`);
    remove.addEventListener('click', () => {
      try {
        removeWatchedRepo(localStorage, repo);
        render();
        say(`Removed ${repo}.`);
        input.focus();
      } catch {
        say('Could not update the watchlist in this browser.', true);
      }
    });
    actions.append(run, remove);
    item.append(actions);
    return item;
  }

  root.addEventListener('toggle', render);
  window.addEventListener('storage', event => {
    if (event.key === WATCHLIST_KEY || event.key === null) render();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const repo = addWatchedRepo(localStorage, input.value, currentReport());
      input.value = '';
      render();
      say(`Added ${repo}.`);
    } catch (error) {
      say(error instanceof DOMException ? 'Could not save the watchlist in this browser.' : error.message, true);
    }
  });

  return (requestedRepo, report) => {
    try {
      if (recordWatchedObservation(localStorage, requestedRepo, report)) render();
    } catch {
      say('Could not save the last observation to the watchlist.', true);
    }
  };
}
