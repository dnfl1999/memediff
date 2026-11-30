import { parseRepo } from './core.js';
import { fetchReport } from './github.js';

export async function compareProjects(first, second, { now = Date.now(), signal, read = fetchReport } = {}) {
  const a = parseRepo(first);
  const b = parseRepo(second);
  if (a === b) throw new Error('Enter two different GitHub repositories.');

  async function observe(repo) {
    signal?.throwIfAborted();
    let rateLimit;
    try {
      const report = await read(repo, '', { now, signal,
        onRateLimit: message => { rateLimit = message; } });
      return { repo, report, rateLimit };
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
