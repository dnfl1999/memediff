import { readSavedSnapshot } from './import.js';
import { formatObservedCount } from './format.js';
import { el, link } from './report-dom.js';
import { releaseSource } from './period-evidence.js';

function render({ snapshot, selectedDays }) {
  const { repo, branch, since, fetchedAt, metrics, coverage, commits, releases } = snapshot;
  const meta = el('dl', null, 'saved-comparison-meta');
  function row(label, value) {
    meta.append(el('dt', label), el('dd', value));
  }
  row('Repository', repo);
  row('Branch', branch ?? 'No default branch');
  row('Collected period (UTC)', since + ' → ' + fetchedAt);
  for (const days of [7, 30]) {
    const totals = metrics[days];
    const count = (key, complete) => formatObservedCount(totals[key], complete);
    row(days + ' days' + (days === selectedDays ? ' · selected at export' : ''),
      count('commits', coverage.commits) + ' commits · ' +
      count('releases', coverage.releases) + ' public releases · ' +
      count('contributors', coverage.commits) + ' linked GitHub authors');
  }
  const warning = el('p', null, 'warning');
  warning.append(el('strong', 'Local file · Unverified'), el('br'),
    'Counts reflect the saved observation. This preview does not update your analysis or baseline.');
  if (!coverage.commits || !coverage.releases) {
    warning.append(' Collection was incomplete. + means at least this many. Unknown means no count was confirmed.');
  }
  const evidence = el('details', null, 'saved-comparison-evidence');
  evidence.append(el('summary', 'Recorded commits and releases (' + (commits.length + releases.length) + ')'));
  // Keep file contents inert and create evidence links only from validated records.
  const list = el('ul', null, 'source-list');
  for (const entry of [...commits, ...releases].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
    const title = entry.sha ? entry.sha.slice(0, 10) + ' · ' + entry.message : 'Release · ' + entry.name;
    const url = entry.sha ? entry.url : releaseSource(repo, entry.url);
    const item = el('li', entry.date + ' · ');
    item.append(url ? link(title, url) : el('span', title));
    list.append(item);
  }
  evidence.append(list);
  return [warning, meta, evidence];
}

const open = document.getElementById('saved-snapshot-open');
const file = document.getElementById('saved-snapshot-file');
const panel = document.getElementById('saved-snapshot');
if (open && file && panel) {
  const title = document.getElementById('saved-snapshot-title');
  const status = document.getElementById('saved-snapshot-status');
  const content = document.getElementById('saved-snapshot-content');
  let generation = 0;
  open.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    file.value = '';
    const attempt = ++generation;
    panel.hidden = false;
    content.replaceChildren();
    status.classList.remove('error');
    status.textContent = 'Checking the local report…';
    title.focus();
    try {
      const report = await readSavedSnapshot(selected);
      if (generation !== attempt) return;
      content.replaceChildren(...render(report));
      status.textContent = 'Saved report opened.';
    } catch (error) {
      if (generation !== attempt) return;
      status.classList.add('error');
      status.textContent = error.message;
    }
  });
  document.getElementById('saved-snapshot-close').addEventListener('click', () => {
    generation++;
    content.replaceChildren();
    status.textContent = '';
    panel.hidden = true;
    open.focus();
  });
}
