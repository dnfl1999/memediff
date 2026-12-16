// Local simulation only. No Telegram client, credentials, chat IDs, scheduler or network transport.
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DAY } from '../src/core.js';
import { watchSelection, watchWindow } from '../src/watch.js';
import { prepareWatch } from './watch.mjs';

const local = fileURLToPath(new URL('../.local/watch-dry/', import.meta.url));
const exampleTime = Date.parse('2026-11-23T00:00:00Z');
const iso = ms => new Date(ms).toISOString();
const reports = ['dnfl1999-memediff', 'octocat-hello-world', 'vitejs-vite'];
const outcomeCodes = ['ok', 'rejected', 'unknown', 'limited'];
const simulation = 'OFFLINE · DRY RUN · No messages sent';

export function weekPlan(now, day, time) {
  if (!Number.isSafeInteger(now) || !/^[1-7]$/.test(String(day)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Use weekday 1–7 and HH:MM UTC.');
  }
  const { start, end } = watchWindow(now, true);
  const [hours, minutes] = time.split(':').map(Number);
  const due = end + 1 + (Number(day) - 1) * DAY + (hours * 60 + minutes) * 60000;
  return { week: iso(start).slice(0, 10), due: iso(due), next: iso(due + 7 * DAY), ready: now >= due };
}

// Replay only records whose original observation covers the whole requested UTC week.
// Unknown projects, uncovered intervals and incomplete pages must never become empty successes.
async function archive(now) {
  const { start, end } = watchWindow(now, true);
  const saved = new Map();
  for (const name of reports) {
    const report = JSON.parse(await readFile(new URL('../assets/examples/' + name + '.json', import.meta.url)));
    if (Date.parse(report.since) <= start && Date.parse(report.fetchedAt) >= end) saved.set(report.repo, report);
  }
  return async input => {
    const url = new URL(input);
    const [, , owner, name, kind] = url.pathname.split('/');
    const report = saved.get(owner + '/' + name);
    if (!report) return Response.json({}, { status: 503 });
    if (!kind) return Response.json({ full_name: report.repo, default_branch: report.branch, private: false });
    const page = Number(url.searchParams.get('page'));
    const rows = report[kind].slice((page - 1) * 100, page * 100);
    if (!rows.length && !report.coverage[kind]) return Response.json({}, { status: 502 });
    const more = page * 100 < report[kind].length || !report.coverage[kind];
    const data = rows.map(row => kind === 'commits' ? {
      sha: row.sha, author: { login: row.author }, commit: { message: row.message, committer: { date: row.date } }
    } : { id: row.id, name: row.name, published_at: row.date, html_url: row.url, prerelease: row.prerelease });
    return Response.json(data, { headers: more ? { link: '<next>; rel="next"' } : {} });
  };
}

async function withLedger(directory, operation) {
  await mkdir(directory, { recursive: true });
  const path = join(directory, 'simulation.json');
  const lockName = path + '.lock';
  const lock = await open(lockName, 'wx');
  try {
    const state = await readFile(path, 'utf8').then(JSON.parse).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return { schema: 1, profiles: {} };
    });
    if (state.schema !== 1 || !state.profiles) throw new Error('Invalid dry-run ledger.');
    async function save() {
      await writeFile(path + '.tmp', JSON.stringify(state, null, 2), { mode: 0o600 });
      await rename(path + '.tmp', path);
    }
    const result = await operation(state, save);
    await save();
    return result;
  } finally {
    await lock.close();
    await unlink(lockName);
  }
}

function configure(profile, [language, day, time, ...names], now) {
  if (!['en', 'ko'].includes(language)) throw new Error('Choose en or ko.');
  const plan = weekPlan(now, day, time);
  const repos = watchSelection(names);
  if (profile.job?.week === plan.week && profile.weeks[plan.week] === 'started') {
    throw new Error('Reconcile the pending week or unsubscribe before changing settings.');
  }
  delete profile.job;
  profile.settings = { language, day, time, repos };
  return { ...plan, repos, language };
}

function event(profile, week, now, status, part) {
  profile.history.push({ at: iso(now), week, status, part });
  profile.history = profile.history.slice(-50);
}

export async function simulate(args = [], { now = exampleTime, directory = local, fixture } = {}) {
  const [command = 'preview', id = 'mock-demo', ...options] = args;
  if (!/^mock-[a-z][a-z0-9-]{0,20}$/.test(id)) throw new Error('Use a fictitious mock- name.');
  if (!Number.isSafeInteger(now)) throw new Error('Invalid simulation time.');
  const prepare = async ({ repos, language }) => prepareWatch(repos, {
    now, weekly: true, fetcher: fixture ?? await archive(now), language
  });
  if (!args.length) {
    const sample = await prepare({ repos: ['dnfl1999/memediff'], language: 'ko' });
    return { mode: simulation, status: 'example', ...sample };
  }
  if (!args[1]) throw new Error('Specify a mock- profile.');
  if (!['configure', 'opt-in', 'unsubscribe', 'status', 'preview', 'dry-run', 'retry', 'confirm-accepted', 'confirm-rejected'].includes(command)
    || (options.length && !['configure', 'dry-run', 'retry'].includes(command))) throw new Error('Unsupported simulation command.');
  return withLedger(directory, async (state, save) => {
    const profile = state.profiles[id] ??= { history: [], weeks: {} };
    const result = (status, fields) => ({ mode: simulation, status, ...fields });
    if (command === 'configure') return result('configured', configure(profile, options, now));
    if (!profile.settings) throw new Error('Configure a synthetic profile first.');
    const { day, time } = profile.settings;
    const plan = weekPlan(now, day, time);
    const { week } = plan;
    if (profile.job && profile.job.week !== week) {
      // A missed week is never silently sent as this week's report.
      if (profile.job.status !== 'done') event(profile, profile.job.week, now, 'expired');
      delete profile.job;
    }
    const job = profile.job;
    const progress = () => ({ ...plan, completedParts: job?.done ?? 0, totalParts: job?.parts.length ?? 0 });
    if (command === 'unsubscribe') {
      delete profile.consent;
      delete profile.settings;
      delete profile.job;
      event(profile, week, now, 'unsubscribed');
      return result('unsubscribed');
    }
    if (command === 'opt-in') {
      profile.consent ??= iso(now);
      event(profile, week, now, 'consented');
      return result('consented', plan);
    }
    if (command === 'status') return result('status', {
      ...progress(), settings: profile.settings, consent: profile.consent ?? null,
      weekStatus: job?.status ?? profile.weeks[week] ?? null, history: profile.history,
      nextDue: profile.weeks[week] === 'done' ? plan.next : plan.due
    });
    if (profile.weeks[week] === 'done') return result('duplicate', plan);
    if (profile.weeks[week] && !profile.job) return result('blocked-after-cancellation', plan);
    if (command === 'preview') {
      if (job && job.status !== 'previewed') return result(job.status, { ...progress(), period: job.period, parts: job.parts });
      if (state.pause && (state.pause.until === null || now < state.pause.until)) return result('source-paused', state.pause);
      const data = await prepare(profile.settings);
      if (data.pause) state.pause = { until: Number.isFinite(data.pause.until) ? data.pause.until : null, reason: data.pause.reason };
      if (!data.complete || data.pause) {
        delete profile.job;
        event(profile, week, now, 'incomplete');
        return result('incomplete', { ...plan, parts: data.parts, period: data.period, pause: data.pause });
      }
      profile.job = { week, parts: data.parts, done: 0, status: 'previewed', period: data.period };
      return result('previewed', { ...plan, parts: data.parts, period: data.period });
    }
    if (!(Date.parse(profile.consent) <= now)) return result('no-consent');
    if (!plan.ready) return result('not-due', plan);
    if (!profile.job) return result('preview-required', plan);
    if (['confirm-accepted', 'confirm-rejected'].includes(command)) {
      if (job.status !== 'unknown') throw new Error('No ambiguous outcome to reconcile.');
      const part = job.done + 1;
      if (command === 'confirm-accepted') job.done++;
      job.status = job.done === job.parts.length ? 'done' : 'retry-required';
      event(profile, week, now, command, part);
      if (job.status === 'done') profile.weeks[week] = 'done';
      return result(job.status, progress());
    }
    if (job.status === 'unknown') return result('review-required', progress());
    if (state.limitedUntil > now) return result('limited', { until: iso(state.limitedUntil) });
    if (job.status === 'retry-required' && command !== 'retry') return result('retry-required', progress());
    if (job.status === 'previewed' && command !== 'dry-run') return result('dry-run-required');
    const [outcome = 'ok', number = String(job.done + 1), retryAfter = '60'] = options;
    const index = Number(number);
    if (options.length > (outcome === 'limited' ? 3 : 2) || !/^[1-9]\d{0,6}$/.test(retryAfter) ||
      !outcomeCodes.includes(outcome) || !Number.isInteger(index) || index <= job.done || index > job.parts.length) {
      throw new Error('Invalid simulated outcome or part.');
    }
    // Persist the uncertain state before each simulated acknowledgment. A crash requires review.
    while (job.done < job.parts.length) {
      const part = job.done + 1;
      profile.weeks[week] = 'started';
      job.status = 'unknown';
      await save();
      const code = part === index ? outcome : 'ok';
      event(profile, week, now, code, part);
      if (code !== 'ok') {
        if (code !== 'unknown') job.status = 'retry-required';
        if (code === 'limited') state.limitedUntil = now + Number(retryAfter) * 1000;
        return result(code, { ...progress(), until: code === 'limited' ? iso(state.limitedUntil) : undefined });
      }
      job.done++;
    }
    job.status = profile.weeks[week] = 'done';
    return result('done', progress());
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    const at = args[0]?.startsWith('--at=') ? args.shift().slice(5) : null;
    if (at !== null && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(at) || !Number.isFinite(Date.parse(at)) ||
      iso(Date.parse(at)).replace('.000Z', 'Z') !== at)) throw new Error('Use --at=YYYY-MM-DDTHH:MM:SSZ');
    const { parts, text, ...report } = await simulate(args, { now: at === null ? exampleTime : Date.parse(at) });
    console.log(JSON.stringify(report, null, 2));
    if (parts) console.log(parts.join('\n\n'));
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'Dry run busy or interrupted. Check the lock before manual recovery.' : error.message);
    process.exitCode = 1;
  }
}
