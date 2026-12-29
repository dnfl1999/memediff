import { el, link } from './report-dom.js';
import { savedWatchlistObservation } from './watchlist.js';
import { MAX_WATCH, previewWatch, watchMessages, watchOutput, watchWindow } from './watch.js';

const selectionKey = 'memediff:watch-selection:v1';
const languageKey = 'memediff:watch-language:v1';

function projectCard(project, words) {
  const card = el('article');
  card.className = project.complete ? 'watch-complete' : 'watch-incomplete';
  const title = el('h3');
  title.append(link(project.repo, 'https://github.com/' + project.repo));
  card.append(title);
  if (project.aliases?.length) card.append(el('p', words.alias + ' ' + project.aliases.join(', '), 'small'));
  if (project.branch) card.append(el('p', words.branch + ' · ' + project.branch, 'watch-branch'));
  card.append(el('p', project.status, project.complete ? 'watch-ok' : 'error'));
  if (project.totals) card.append(el('strong', project.totals));
  if (project.note) card.append(el('p', project.note, 'small'));
  function changeRow(item) {
    const row = el('p', null, 'watch-change');
    row.append(el('span', item.label), link(item.title, item.url));
    return row;
  }
  for (const item of project.highlights ?? []) card.append(changeRow(item));
  if (project.additionalReleases?.length) {
    const more = el('details');
    more.append(el('summary', words.moreReleases + ' (' + project.additionalReleases.length + ')'));
    for (const item of project.additionalReleases) more.append(changeRow(item));
    card.append(more);
  }
  return card;
}

export function bindWatch(root, acquire) {
  if (!root) return () => {};
  const find = id => root.querySelector('#watch-' + id);
  const added = find('added');
  const choices = find('choices'), preview = find('preview'), cancel = find('cancel');
  const result = find('result'), note = find('note'), period = find('period');
  const age = el('span', ' This preview is over 7 days old. Select Preview 7-day summary to check the latest week.', 'warning');
  const copy = find('copy'), message = find('message'), copyNote = find('copy-note');
  const selected = () => Array.from(choices.querySelectorAll(':checked'), input => input.value);
  const pick = find('pick'), history = find('history');
  const language = find('language'), part = find('part'), inspect = find('inspect');
  let identities = new Map(), controller, complete, latest, displayed;
  let parts = [];
  function refreshAge() {
    if (displayed && !result.hidden && displayed.observedAt < watchWindow().start) {
      if (!age.isConnected) note.append(age);
    } else age.remove();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAge(); });
  window.addEventListener('pageshow', refreshAge);
  root.closest('details').addEventListener('toggle', refreshAge);
  try { if (localStorage.getItem(languageKey) === 'ko') language.value = 'ko'; } catch { /* session only */ }
  function toggle(button, panel, open) {
    button.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  }
  const evidence = find('evidence'), source = find('source');
  evidence.addEventListener('click', () => toggle(evidence, source, source.hidden));
  inspect.addEventListener('click', () => toggle(inspect, message, message.hidden));
  function selectPart() {
    message.value = parts[part.selectedIndex] || '';
    message.scrollTop = 0;
    copyNote.textContent = '';
  }
  part.addEventListener('change', selectPart);
  language.addEventListener('change', () => {
    try { localStorage.setItem(languageKey, language.value); }
    catch { find('storage').textContent = 'Your language could not be saved in this browser.'; }
    if (displayed && !controller) show(displayed, false);
  });

  function remember(repos) {
    try {
      localStorage.setItem(selectionKey, JSON.stringify(repos));
      find('storage').textContent = '';
    } catch {
      find('storage').textContent = 'Your picks could not be saved in this browser.';
    }
  }

  function restore(names) {
    let stored;
    try { stored = JSON.parse(localStorage.getItem(selectionKey)); }
    catch { return selected().filter(repo => names.has(repo)); }
    if (!Array.isArray(stored)) return [];
    const keep = [...names.keys()].filter(repo => stored.includes(repo)).slice(0, MAX_WATCH);
    if (stored.length !== keep.length) remember(keep);
    return keep;
  }

  function updateControls() {
    const count = selected().length;
    find('count').textContent = `${count} / ${MAX_WATCH} selected`;
    for (const input of choices.querySelectorAll('input')) {
      input.disabled = Boolean(controller) || (!input.checked && count >= MAX_WATCH);
    }
    preview.disabled = !count || Boolean(controller);
    pick.hidden = identities.size < 2 || Boolean(controller);
    pick.textContent = count ? 'Clear picks' : identities.size > MAX_WATCH ? 'Select first 3' : 'Select all';
    language.disabled = Boolean(controller);
    cancel.hidden = !controller;
  }

  function clearResult() {
    complete = latest = displayed = null;
    parts = [];
    result.hidden = true;
    toggle(inspect, message, false);
    toggle(evidence, source, false);
    message.value = '';
    copyNote.textContent = note.textContent = '';
    find('cards').replaceChildren();
  }

  function selectionChanged() {
    if (added) added.textContent = '';
    remember(selected());
    clearResult();
    updateControls();
  }
  choices.addEventListener('change', selectionChanged);
  pick.addEventListener('click', () => {
    const all = !selected().length;
    choices.querySelectorAll('input').forEach((input, i) => { input.checked = all && i < MAX_WATCH; });
    selectionChanged();
  });
  function show(data, focus = true) {
    const previous = data !== latest;
    displayed = data;
    const output = watchOutput(data, language.value);
    for (const node of [period, find('pause'), find('cards'), message]) node.lang = language.value;
    period.textContent = (previous ? output.words.previous + ' · ' : '') + output.range;
    find('range').textContent = data.period;
    find('pause').textContent = output.pause;
    find('cards').replaceChildren(...output.projects.map(p => projectCard(p, output.words)));
    parts = watchMessages(data, language.value);
    part.replaceChildren(...parts.map((_, i) => new Option((i + 1) + ' / ' + parts.length, String(i))));
    part.selectedIndex = 0;
    find('pages').hidden = parts.length === 1;
    selectPart();
    if (focus) toggle(inspect, message, false);
    history.hidden = !complete || latest.complete;
    history.textContent = previous ? 'View latest attempt' : 'View last complete preview';
    history.onclick = () => show(previous ? latest : complete);
    result.hidden = false;
    note.textContent = previous ? 'Showing an earlier complete preview.' : data.complete ? 'Summary ready.' :
      'Some activity could not be confirmed. + means at least this many.';
    refreshAge();
    if (focus) period.focus();
  }
  cancel.addEventListener('click', () => controller?.abort());
  preview.addEventListener('click', async () => {
    const release = acquire();
    if (!release) {
      note.textContent = 'Wait for the current GitHub analysis to finish.';
      return;
    }
    result.hidden = true;
    controller = new AbortController();
    const { signal } = controller;
    updateControls();
    note.textContent = 'Checking GitHub…';
    try {
      const range = watchWindow();
      const data = await previewWatch(selected(), { window: range, identities, signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) });
      if (signal.aborted) {
        result.hidden = !latest;
        note.textContent = 'Preview canceled.';
        refreshAge();
        return;
      }
      latest = { ...data, observedAt: range.end };
      if (data.complete) complete = latest;
      show(latest);
    } catch (error) {
      note.textContent = error.message;
    } finally {
      controller = null;
      release();
      updateControls();
    }
  });

  copy.addEventListener('click', async () => {
    refreshAge();
    const text = message.value;
    copy.disabled = true;
    try {
      await navigator.clipboard.writeText(text);
      if (message.value === text) copyNote.textContent = 'Copied. Nothing was sent.';
    } catch {
      if (message.value !== text) return;
      toggle(inspect, message, true);
      message.focus();
      message.select();
      copyNote.textContent = 'Clipboard unavailable. Copy the selected text manually.';
    } finally {
      copy.disabled = false;
    }
  });

  function refresh(next, keep) {
    const prior = selected();
    if (keep.length !== prior.length || keep.some((repo, i) => prior[i] !== repo || next.get(repo) !== identities.get(repo))) {
      controller?.abort();
      clearResult();
    }
    identities = next;
    choices.replaceChildren(...Array.from(next.keys(), repo => {
      const label = el('label');
      const input = el('input');
      input.type = 'checkbox';
      input.value = repo;
      input.checked = keep.includes(repo);
      label.append(input, el('span', repo));
      return label;
    }));
    if (!next.size) choices.append(el('span', 'Choose + Watch in search results or add a repository above.', 'small'));
    updateControls();
  }

  window.addEventListener('storage', event => {
    if (event.key === selectionKey && root.closest('details').open) refresh(identities, restore(identities));
  });
  return (entries, pickRepo) => {
    if (!entries) return refresh(new Map(), []);
    const next = new Map(entries.map(({ repo, last }) => [repo, savedWatchlistObservation(last, repo)?.repositoryId]));
    const keep = restore(next);
    if (next.has(pickRepo) && !keep.includes(pickRepo) && keep.length < MAX_WATCH && !controller) {
      keep.push(pickRepo);
      remember(keep);
    }
    refresh(next, [...next.keys()].filter(repo => keep.includes(repo)));
    if (added && pickRepo && next.has(pickRepo)) {
      added.dataset.repo = pickRepo;
      added.textContent = keep.includes(pickRepo) ? pickRepo + ' selected. Preview now or find another project.'
        : controller ? 'Saved. Finish the current preview before changing your picks.'
        : pickRepo + ' saved. Uncheck one project to select another.';
      root.scrollIntoView({ block: 'start' });
      added.focus({ preventScroll: true });
    } else if (added && !next.has(added.dataset.repo)) {
      added.textContent = '';
    }
  };
}
