import { isGitBranch, parseRepo, parseToken, summarize, utcMillis, DAY } from './core.js';
import { requestGitHub } from './github-quota.js';
import { githubLogin, releaseSource } from './period-evidence.js';
import { commitSource } from './sha-explorer.js';
const API = 'https://api.github.com';
const MAX_GIT_TIME = Date.UTC(2100, 0, 1) - 1000;
const METADATA_TTL = 60_000;
const METADATA_LIMIT = 16;
const repositoryCaches = new WeakMap();
const apiTime = time => new Date(time).toISOString().replace('.000Z', 'Z');
const methodology = 'Rolling 7/30-day windows ending at the observation time, using default-branch committer timestamps. Contributors are linked GitHub author accounts, including bots and excluding unlinked authors. Public releases use published_at and include prereleases. Code quality, originality, actual work time and token association are not verified.';
export const isCommitProcessingTimeout = message => message === 'The request is taking too long to process.';

function pageScope(kind, { pageCount, next }) {
  const pages = `${pageCount} ${kind} ${pageCount === 1 ? 'page' : 'pages'}`;
  if (next === null) return `Collected ${pages}. Next-page link unknown.`;
  const lastPage = next ? 'included a next-page link' : 'had no observed next-page link';
  return `Collected ${pages}. The last collected ${kind} page ${lastPage}.`;
}

export function fetchReport(repoInput, tokenInput = '', options = {}) {
  return collect(repoInput, tokenInput, options);
}

// A short Watch collection must never become a 30-day baseline or a schema 1 export.
export function fetchWatchActivity(repo, { start, end }, options) {
  return collect(repo, '', { ...options, now: end }, start);
}

async function collect(repoInput, tokenInput, { fetcher = fetch, now = Date.now(), signal,
  reuseRepositoryMetadata = false, onRateLimit, onCollectionError, acceptRepository }, watchStart) {
  const requested = parseRepo(repoInput), token = parseToken(tokenInput);
  if (!Number.isSafeInteger(now) || now < 30 * DAY || now > MAX_GIT_TIME) throw new Error('The observation dates fall outside the range supported by the GitHub commits API.');
  const evidence = [], warnings = [];
  let remaining = null, commitRetryUsed = false, limitError = null;
  function checkCanceled() {
    if (signal?.aborted) throw new Error('The query was canceled or exceeded the 45-second timeout.');
  }
  async function readBody(response) {
    let data;
    try { data = await response.json(); }
    catch {
      if (response.ok && !signal?.aborted) throw new Error('GitHub returned an unreadable response.');
    }
    checkCanceled();
    return data;
  }
  function markLimited(message, reason, until) {
    limitError = new Error(message);
    onRateLimit?.(message, reason, until);
    return limitError;
  }
  async function request(path, isCommitList = false, retrying = false) {
    if (limitError) throw limitError;
    const url = API + path;
    let result;
    try {
      result = await requestGitHub(fetcher, url, { signal, beforeRequest: () => { if (!retrying) evidence.push(url); } });
    }
    catch {
      checkCanceled();
      throw new Error('Could not connect to GitHub. Check your network connection.');
    }
    const { response: r, quota, pause, pauseReason } = result;
    if (quota && quota.remaining !== null) remaining = String(quota.remaining);
    if (pause) markLimited(pause, pauseReason, result.pauseUntil);
    checkCanceled();
    if (!r) throw limitError;
    if (!r.ok) {
      if (r.status === 404) throw new Error('Public repository not found (404). Check the address and whether the repository is public.');
      if (r.status === 409 && isCommitList) {
        const body = await readBody(r);
        if (/^Git Repository is empty\.?$/i.test(body?.message ?? '')) return { emptyRepository: true };
      }
      if (limitError) throw limitError;
      if (r.status === 422) {
        const body = await readBody(r);
        if (isCommitList && isCommitProcessingTimeout(body?.message)) {
          if (!commitRetryUsed && !signal?.aborted && remaining !== '0' && !r.headers.get('retry-after')) {
            commitRetryUsed = true;
            const result = await request(path, true, true);
            warnings.push('GitHub reported a commit processing timeout (422). Commit collection resumed after one retry.');
            return result;
          }
          throw new Error('GitHub could not process the commit list in time (422).');
        }
        throw new Error('GitHub rejected the API request (422). Collection could not be confirmed.');
      }
      throw new Error(`GitHub response error (${r.status}). Please try again later.`);
    }
    const data = await readBody(r);
    return { data, next: /rel="next"/.test(r.headers.get('link') || '') };
  }
  let cache = null;
  if (reuseRepositoryMetadata) {
    if (!repositoryCaches.has(fetcher)) repositoryCaches.set(fetcher, new Map());
    cache = repositoryCaches.get(fetcher);
  }
  const metadataPath = '/repos/' + requested;
  const entry = cache?.get(requested);
  const age = entry ? now - entry.at : Infinity;
  const reused = age >= 0 && age < METADATA_TTL;
  const info = reused ? entry.info : (await request(metadataPath)).data;
  if (reused) {
    evidence.push(API + metadataPath);
    warnings.push('Repository metadata was reused from the last 60 seconds. Activity uses the current query.');
  }
  if (info?.private) throw new Error('Private repository. Only public repositories are supported.');
  if (!info?.full_name) throw new Error('Invalid public repository metadata.');
  const repo = parseRepo(info.full_name);
  const repositoryId = Number.isSafeInteger(info.id) && info.id > 0 ? info.id : null;
  if (acceptRepository && !acceptRepository(repo, repositoryId)) return null;
  const branch = info.default_branch || null;
  const emptyWithoutBranch = info.size === 0 && !branch;
  if (!emptyWithoutBranch && !isGitBranch(branch)) throw new Error('GitHub returned an invalid default branch.');
  if (cache && !reused && !limitError) {
    cache.delete(requested);
    cache.set(requested, { info, at: now });
    if (cache.size > METADATA_LIMIT) cache.delete(cache.keys().next().value);
  }
  const start = watchStart ?? now - 30 * DAY;
  const until = new Date(now).toISOString(), since = new Date(start).toISOString();
  async function pages(path, limit, allowEmptyRepository = false, query = {}) {
    const data = [];
    let pageCount = 0, next = null;
    const result = complete => ({ data, complete, pageCount, next });
    for (let page = 1; page <= limit; page++) {
      try {
        const params = new URLSearchParams({ ...query, per_page: '100', page: String(page) });
        const r = await request(`${path}?${params}`, allowEmptyRepository);
        if (r.emptyRepository) return result(pageCount === 0);
        if (!Array.isArray(r.data)) throw new Error('Unexpected GitHub list response.');
        pageCount++;
        next = r.next;
        data.push(...r.data.slice(0, 100));
        if (r.data.length > 100) return result(false);
        if (!next) return result(true);
      } catch (e) {
        if (signal?.aborted) throw e;
        onCollectionError?.(e.message);
        warnings.push(e.message);
        return result(false);
      }
    }
    return result(false);
  }
  // GitHub documents whole-second UTC parameters. Widen the server interval to whole seconds,
  // then enforce the exact inclusive milliseconds used in local snapshots and exports.
  const commitsQuery = { sha: branch, since: apiTime(Math.floor(start / 1000) * 1000), until: apiTime(Math.ceil(now / 1000) * 1000) };
  const cs = emptyWithoutBranch ? { data: [], complete: true, pageCount: 0, next: null } : await pages(`/repos/${repo}/commits`, 10, true, commitsQuery);
  const rs = limitError ? { data: [], complete: false, pageCount: 0, next: null } : await pages(`/repos/${repo}/releases`, 5);
  if (limitError && !evidence.some(url => url.includes('/releases?'))) {
    if (!warnings.includes(limitError.message)) warnings.push(limitError.message);
    warnings.push('GitHub release lookup was deferred.');
  }
  const commitsBySha = new Map();
  for (const entry of cs.data) {
    const date = entry?.commit?.committer?.date;
    const time = utcMillis(date);
    if (!Number.isFinite(time)) { cs.complete = false; continue; }
    if (time < start || time > now) continue;
    const sha = typeof entry.sha === 'string' ? entry.sha.toLowerCase() : null;
    const url = commitSource(repo, sha);
    if (!url) { cs.complete = false; continue; }
    const message = String(entry.commit.message || '').split('\n')[0].slice(0, 240);
    commitsBySha.set(sha, { sha, date, message, author: githubLogin(entry.author?.login), url });
  }
  const releasesById = new Map();
  for (const entry of rs.data) {
    if (entry?.draft === true) continue;
    const date = entry?.published_at;
    const time = utcMillis(date);
    if (!Number.isFinite(time)) { rs.complete = false; continue; }
    if (time < start || time > now) continue;
    const url = releaseSource(repo, entry.html_url);
    if (!url || !Number.isSafeInteger(entry.id) || entry.id <= 0) { rs.complete = false; continue; }
    const name = String(entry.name || entry.tag_name || 'Release').slice(0, 180);
    const release = { id: entry.id, name, date, prerelease: entry.prerelease === true, url };
    // Schema 1 requires a boolean. Keep missing type information for the live UI only.
    if (typeof entry.prerelease !== 'boolean') Object.defineProperty(release, 'typeUnknown', { value: true });
    if (watchStart !== undefined && typeof entry.tag_name === 'string') release.tag = entry.tag_name;
    releasesById.set(entry.id, release);
  }
  const commits = [...commitsBySha.values()];
  const releases = [...releasesById.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (watchStart !== undefined) {
    return { repo, repositoryId, branch, commits, releases, coverage: { commits: cs.complete, releases: rs.complete } };
  }
  if (!cs.complete) warnings.push('Commit collection is incomplete. API errors, invalid responses, or the 1,000-commit cap can limit coverage.');
  if (!rs.complete) warnings.push('Release collection is incomplete. API errors, invalid responses, or the 500-release cap can limit coverage.');
  const snapshot = { schema: 1, source: 'github-live', repo, token, branch, fetchedAt: until, since, description: String(info.description || '').slice(0,400), fork: Boolean(info.fork), parent: info.parent?.full_name || null, archived: Boolean(info.archived), commits, releases, metrics: summarize(commits, releases, now), coverage: { commits: cs.complete, releases: rs.complete, maxCommits: 1000, maxReleases: 500 }, remaining, evidence, warnings, methodology: `${methodology} ${pageScope('commit', cs)} ${pageScope('release', rs)}` };
  // Repository identity follows renames, while existing schema 1 exports keep their original fields.
  if (repositoryId) Object.defineProperty(snapshot, 'repositoryId', { value: repositoryId });
  return snapshot;
}
