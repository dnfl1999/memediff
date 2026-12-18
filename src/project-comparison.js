import { inWindow, parseProjectPair, utcMillis } from './core.js';
import { fetchReport } from './github.js';
import { iso, releaseSource } from './period-evidence.js';

export function latestObservedRelease(report, days) {
  const now = utcMillis(report.fetchedAt);
  let latest = null;
  let publishedAt = -Infinity;
  for (const row of report.releases) {
    const at = utcMillis(row.date);
    if (at > publishedAt && inWindow(row.date, now, days)) {
      latest = row;
      publishedAt = at;
    }
  }
  if (!latest) return null;
  // A repository's /releases/latest URL can point to a different version tomorrow.
  const source = releaseSource(report.repo, latest.url);
  const prefix = '/' + report.repo.toLowerCase() + '/releases/tag/';
  const path = source && new URL(source).pathname.toLowerCase();
  const url = path?.startsWith(prefix) && path.length > prefix.length && !/[?#]/.test(source) ? source : null;
  return {
    name: latest.name?.trim() || latest.tag?.trim() || 'Unnamed release',
    publishedAt: iso(publishedAt),
    prerelease: latest.typeUnknown || typeof latest.prerelease !== 'boolean' ? null : latest.prerelease,
    url
  };
}

export async function compareProjects(first, second, { now = Date.now(), signal, read = fetchReport } = {}) {
  const [a, b] = parseProjectPair(first, second);

  async function observe(repo) {
    signal?.throwIfAborted();
    let rateLimit;
    let collectionInterrupted = false;
    try {
      const report = await read(repo, '', { now, signal,
        onRateLimit: message => { rateLimit = message; },
        onCollectionError: () => { collectionInterrupted = true; } });
      return { repo, report, rateLimit, collectionInterrupted };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { repo, error: error.message, rateLimit };
    }
  }

  const left = await observe(a);
  if (left.report?.repo === b) throw new Error('Both inputs resolve to the same GitHub repository.');
  const right = left.rateLimit || left.report?.remaining === '0'
    ? { repo: b, error: left.rateLimit ?? 'GitHub reported no remaining requests after the first collection.' }
    : await observe(b);
  if (left.report && right.report &&
      (left.report.repo === right.report.repo || (left.report.repositoryId && left.report.repositoryId === right.report.repositoryId))) {
    throw new Error('Both inputs resolve to the same GitHub repository.');
  }
  return { now, projects: [left, right] };
}
