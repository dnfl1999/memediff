import { korean } from '../data/watch-ko.js';
import { DAY, parseRepo } from './core.js';
import { formatObservedCount } from './format.js';
import { fetchWatchActivity } from './github.js';
import { iso } from './period-evidence.js';

export const MAX_WATCH = 3;

export function watchSelection(inputs) {
  const repos = [...new Set(inputs.map(parseRepo))];
  if (!repos.length || repos.length > MAX_WATCH) throw new Error('Choose 1 to 3 public GitHub repositories.');
  return repos;
}

export function watchWindow(now = Date.now(), weekly = false) {
  if (!weekly) return { start: now - 7 * DAY, end: now };
  const monday = Math.floor(now / DAY) * DAY - ((new Date(now).getUTCDay() + 6) % 7) * DAY;
  return { start: monday - 7 * DAY, end: monday - 1 };
}

// Quote short, single-line excerpts. Never allow source text to add lines or terminal controls.
function excerpt(value, limit = 88) {
  const chars = Array.from(value.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, ' ').trim());
  return chars.length > limit ? chars.slice(0, limit - 1).join('') + '…' : chars.join('');
}

// Only label what the author explicitly marked. A version-looking commit is not a release.
const types = {
  feat: 'New feature', feature: 'New feature', fix: 'Bug fix', bugfix: 'Bug fix',
  perf: 'Performance', revert: 'Revert', docs: 'Documentation', test: 'Tests', tests: 'Tests',
  ci: 'Automation', build: 'Build', chore: 'Maintenance', refactor: 'Refactoring'
};

function describeCommit(row) {
  const title = excerpt(row.message, 160);
  const match = /^(\w+)(\([^)]*\))?!?:\s+(.+)$/i.exec(title);
  const type = match?.[1].toLowerCase();
  const label = row.author?.endsWith('[bot]') ? 'Automation'
    : Object.hasOwn(types, type) ? types[type] : 'Commit';
  const subject = match && label !== 'Commit' && label !== 'Automation'
    ? (match[2] ? match[2].slice(1, -1) + ' · ' : '') + match[3] : title;
  return { label, original: excerpt(title), title: excerpt(subject) || row.sha.slice(0, 12), url: row.url };
}

function highlightsFor(commits, releases) {
  const observed = releases.map(release => {
    const tag = excerpt(release.tag || '', 38);
    const name = excerpt(release.name);
    const title = tag && !name.startsWith(tag) ? tag + ' · ' + name : name;
    return { label: release.prerelease ? 'Prerelease' : 'Release', title: excerpt(title) || 'Release', url: release.url };
  });
  // Preserve space for the original commit highlight. Keep every remaining release source.
  const highlights = observed.slice(0, 2);
  const additionalReleases = observed.slice(2);
  const changes = [...commits].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).map(describeCommit);
  const routine = ['Documentation', 'Tests', 'Automation'];
  const priority = ['New feature', 'Bug fix', 'Performance', 'Revert'];
  const selected = new Set();
  const add = item => {
    if (!item || highlights.length >= 3) return;
    const key = item.label + ' ' + item.title;
    if (selected.has(key)) return;
    selected.add(key);
    highlights.push(item);
  };
  const main = changes.filter(item => priority.includes(item.label))
    .sort((a, b) => priority.indexOf(a.label) - priority.indexOf(b.label));
  if (main.length) {
    // Reserve a spot for a fix when both kinds fit, then put all selected features first.
    add(main.find(item => item.label === 'New feature'));
    add(main.find(item => item.label === 'Bug fix'));
    main.forEach(add);
    highlights.sort((a, b) => priority.indexOf(a.label) - priority.indexOf(b.label));
  } else {
    // Projects without conventional commit labels still have useful titles. Quote them verbatim.
    const merge = /^Merge (?:pull request|branch|remote-tracking branch|tag)\b/i;
    changes.filter(item => item.label === 'Commit' && !merge.test(item.title)).forEach(add);
    changes.forEach(add);
  }
  const onlyRoutine = changes.length && changes.every(item => routine.includes(item.label));
  const note = onlyRoutine ? 'Observed commits only cover ' +
    [...new Set(changes.map(item => item.label.toLowerCase()))].join(', ') + '.' : '';
  return { highlights, additionalReleases, note, routine: onlyRoutine ? [...new Set(changes.map(item => item.label))] : [] };
}

function projectSummary({ repo, repositoryId, branch, commits, releases, coverage }, pause) {
  const complete = coverage.commits && coverage.releases;
  const empty = complete && !commits.length && !releases.length;
  const failed = !coverage.commits && !coverage.releases && !commits.length && !releases.length;
  let status = empty ? 'Complete · No commits or public releases' : 'Complete';
  if (!complete) status = failed ? 'Collection failed' : 'Incomplete collection';
  if (!complete && pause) status += pause.reason === 'rate-limit' ? ' · API rate limit' : ' · GitHub requests paused';
  const commitCount = formatObservedCount(commits.length, coverage.commits);
  const releaseCount = formatObservedCount(releases.length, coverage.releases);
  const totals = `Commits ${commitCount} · Public releases ${releaseCount}`;
  return { repo, repositoryId, commitCount, releaseCount, branch: branch ? excerpt(branch, 64) : 'No default branch', complete, status, totals,
    ...highlightsFor(commits, releases) };
}

export async function previewWatch(inputs, { window = watchWindow(), fetcher = fetch, signal = AbortSignal.timeout(45_000),
  identities = new Map() } = {}) {
  const projects = [];
  let pause;
  for (const requested of watchSelection(inputs)) {
    const unavailable = status => projects.push({ repo: requested, complete: false, status });
    const expected = identities.get(requested);
    const resolved = projects.find(p => p.totals && p.repo === requested);
    if (resolved) {
      if (expected && expected !== resolved.repositoryId) unavailable('Repository identity differs from the saved observation.');
      continue;
    }
    if (pause || signal.aborted) {
      unavailable(pause ? 'Skipped · GitHub requests paused' : 'Skipped · Query canceled or timed out');
      continue;
    }
    try {
      const activity = await fetchWatchActivity(requested, window, {
        fetcher, signal,
        onRateLimit(message, reason, until) { pause = { message, reason, until }; },
        acceptRepository(repo, id) {
          if (expected && id !== expected) throw new Error('Repository identity differs from the saved observation.');
          const existing = projects.find(p => p.totals && (p.repo === repo || (id && p.repositoryId === id)));
          if (existing) existing.aliases.push(requested);
          return !existing;
        }
      });
      if (activity) projects.push({ ...projectSummary(activity, pause), aliases: activity.repo === requested ? [] : [requested] });
    } catch (error) {
      unavailable(pause ? 'Unavailable · GitHub requests paused' : 'Collection failed · ' + error.message);
    }
  }
  const period = `${iso(window.start)} → ${iso(window.end)}`;
  return { period, projects, pause, complete: projects.every(p => p.complete) };
}

const english = {
  moreReleases: 'More observed releases',
  days: '7 days', alias: 'Also requested as', branch: 'Branch', previous: 'Previous',
  coverage: '+ means at least this many. Unknown means unconfirmed.',
  pause: value => value.message, project: value => value
};

export function watchOutput({ period, projects, pause }, language = 'en') {
  if (!['ko', 'en'].includes(language)) throw new Error('Choose en or ko.');
  const words = language === 'ko' ? korean : english;
  const [start, end] = period.split(' → ').map(value => value.slice(0, 10));
  const range = start + ' – ' + (start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end) + ' UTC';
  return { words, range, projects: projects.map(words.project), pause: pause ? words.pause(pause) : '' };
}

// Keep each title and URL together. Repeat the period, repository and coverage after a split.
export function watchMessages(data, language = 'en') {
  const { words, range, projects, pause } = watchOutput(data, language);
  const heading = ['MemeDiff Watch · ' + words.days, range];
  if (pause) heading.push(pause);
  if (projects.some(p => p.totals && !p.complete)) heading.push(words.coverage);
  const header = heading.join('\n');
  const parts = [];
  const budget = 4096 - 12; // reserve space for the part number, counted in UTF-16 units
  let current = header;
  for (const p of projects) {
    const lines = [p.repo + (p.branch ? ' · ' + p.branch : ''), 'https://github.com/' + p.repo];
    if (p.aliases?.length) lines.push(words.alias + ' ' + p.aliases.join(', '));
    if (p.totals) lines.push(p.totals);
    lines.push(p.status);
    if (p.note) lines.push(p.note);
    const context = '\n\n' + lines.join('\n');
    const items = [...(p.highlights ?? []), ...(p.additionalReleases ?? [])]
      .map(item => '\n' + item.label + ' · ' + item.title + '\n' + item.url);
    if (current !== header && current.length + context.length + items.join('').length > budget) {
      parts.push(current);
      current = header;
    }
    current += context;
    for (const item of items) {
      if (current.length + item.length > budget) {
        parts.push(current);
        current = header + context;
      }
      current += item;
      if (current.length > budget) throw new Error('A source exceeds the message size limit.');
    }
    if (current.length > budget) throw new Error('A source exceeds the message size limit.');
  }
  parts.push(current);
  return parts.length === 1 ? parts : parts.map((text, i) => `[${i + 1}/${parts.length}] ` + text);
}

export function watchText(data, language = 'en') {
  return watchMessages(data, language).join('\n\n');
}
