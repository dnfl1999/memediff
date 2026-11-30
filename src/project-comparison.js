import { parseRepo } from './core.js';
import { fetchReport } from './github.js';

export async function compareProjects(first, second, { now = Date.now(), signal, read = fetchReport } = {}) {
  const a = parseRepo(first);
  const b = parseRepo(second);
  if (a === b) throw new Error('Enter two different GitHub repositories.');

  async function observe(repo) {
    signal?.throwIfAborted();
    try {
      const report = await read(repo, '', { now, signal });
      return { repo, report };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { repo, error: error.message };
    }
  }

  const left = await observe(a);
  if (left.report?.repo === b) throw new Error('Both inputs resolve to the same GitHub repository.');
  const right = left.report?.remaining === '0'
    ? { repo: b, error: 'GitHub reported no remaining requests after the first collection.' }
    : await observe(b);
  if (left.report && left.report.repo === right.report?.repo) {
    throw new Error('Both inputs resolve to the same GitHub repository.');
  }
  return { now, projects: [left, right] };
}
