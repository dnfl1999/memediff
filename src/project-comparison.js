import { parseProjectPair } from './core.js';
import { fetchReport } from './github.js';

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
