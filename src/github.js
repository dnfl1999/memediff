import { isGitBranch, parseRepo, parseToken, summarize, inWindow, utcMillis, DAY } from './core.js';
import { githubQuota } from './github-quota.js';
import { githubLogin, releaseSource } from './period-evidence.js';
import { commitSource } from './sha-explorer.js';
const API = 'https://api.github.com';
const MAX_GIT_TIME = Date.UTC(2100, 0, 1) - 1000;
const METADATA_TTL = 60_000;
const METADATA_LIMIT = 16;
const repositoryCaches = new WeakMap();
const apiTime = time => new Date(time).toISOString().replace('.000Z', 'Z');
export const isCommitProcessingTimeout = message => message === 'The request is taking too long to process.';
export async function fetchReport(repoInput, tokenInput = '', { fetcher = fetch, now = Date.now(), signal,
  reuseRepositoryMetadata = false, onRateLimit } = {}) {
  const requested = parseRepo(repoInput), token = parseToken(tokenInput);
  if (!Number.isSafeInteger(now) || now < 30 * DAY || now > MAX_GIT_TIME) throw new Error('The observation dates fall outside the range supported by the GitHub commits API.');
  const evidence = [], warnings = [];
  let remaining = null, commitRetryUsed = false, limitError = null;
  function markLimited(message) {
    limitError = new Error(message);
    onRateLimit?.(message);
    return limitError;
  }
  async function request(path, isCommitList = false, retrying = false) {
    if (limitError) throw limitError;
    const url = API + path;
    if (!retrying) evidence.push(url);
    let r;
    try { r = await fetcher(url, { headers: { Accept: 'application/vnd.github+json' }, signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { if (signal?.aborted) throw new Error('The query was canceled or exceeded the 45-second timeout.'); throw new Error('Could not connect to GitHub. Check your network connection.'); }
    const quota = githubQuota(r.headers);
    if (quota.remaining !== null) remaining = String(quota.remaining);
    if (quota.remaining === 0 && r.status !== 403 && r.status !== 429) {
      markLimited('GitHub API request quota exhausted. ' + quota.guidance);
    }
    if (!r.ok) {
      if (r.status === 403 || r.status === 429) {
        const prefix = 'GitHub API rate limit or access denied (' + r.status + '). ';
        if (r.status === 429 || quota.remaining === 0 || quota.hasRetry) throw markLimited(prefix + quota.guidance);
        const body = await r.json().catch(() => null);
        if (/rate limit/i.test(body?.message ?? '')) throw markLimited(prefix + quota.guidance);
        if (quota.remaining !== null) throw new Error('GitHub denied the request (403). Check repository visibility and API access.');
        throw new Error(prefix + quota.guidance);
      }
      if (r.status === 401) throw new Error('GitHub requested authentication (401). Use a public repository.');
      if (r.status === 404) throw new Error('Public repository not found (404). Check the address and whether the repository is public.');
      if (r.status === 409 && isCommitList) {
        const body = await r.json().catch(() => null);
        if (/^Git Repository is empty\.?$/i.test(body?.message ?? '')) return { data: [], next: false };
      }
      if (r.status === 422) {
        const body = await r.json().catch(() => null);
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
    let data;
    try { data = await r.json(); }
    catch { throw new Error('GitHub returned an unreadable response.'); }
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
  if (!info?.full_name || info.private) throw new Error('Invalid public repository metadata.');
  const repo = parseRepo(info.full_name);
  const branch = info.default_branch || null;
  const emptyWithoutBranch = info.size === 0 && !branch;
  if (!emptyWithoutBranch && !isGitBranch(branch)) throw new Error('GitHub returned an invalid default branch.');
  if (cache && !reused && !limitError) {
    cache.delete(requested);
    cache.set(requested, { info, at: now });
    if (cache.size > METADATA_LIMIT) cache.delete(cache.keys().next().value);
  }
  const until = new Date(now).toISOString(), since = new Date(now - 30 * DAY).toISOString();
  async function pages(path, limit, allowEmptyRepository = false, query = {}) {
    const data = [];
    for (let page = 1; page <= limit; page++) {
      try {
        const params = new URLSearchParams({ ...query, per_page: '100', page: String(page) });
        const r = await request(`${path}?${params}`, allowEmptyRepository);
        if (!Array.isArray(r.data)) throw new Error('Unexpected GitHub list response.');
        data.push(...r.data.slice(0, 100));
        if (r.data.length > 100) return { data, complete: false };
        if (!r.next) return { data, complete: true };
      } catch (e) {
        if (signal?.aborted) throw e;
        warnings.push(e.message);
        return { data, complete: false };
      }
    }
    return { data, complete: false };
  }
  // GitHub documents whole-second UTC parameters. Widen the server interval to whole seconds,
  // then enforce the exact inclusive milliseconds used in local snapshots and exports.
  const commitsQuery = { sha: branch, since: apiTime(Math.floor((now - 30 * DAY) / 1000) * 1000), until: apiTime(Math.ceil(now / 1000) * 1000) };
  const cs = emptyWithoutBranch ? { data: [], complete: true } : await pages(`/repos/${repo}/commits`, 10, true, commitsQuery);
  const rs = limitError ? { data: [], complete: false } : await pages(`/repos/${repo}/releases`, 5);
  if (limitError && !evidence.some(url => url.includes('/releases?'))) {
    if (!warnings.includes(limitError.message)) warnings.push(limitError.message);
    warnings.push('GitHub release lookup was deferred.');
  }
  const commitsBySha = new Map();
  for (const entry of cs.data) {
    const date = entry?.commit?.committer?.date;
    if (!Number.isFinite(utcMillis(date))) { cs.complete = false; continue; }
    if (!inWindow(date, now, 30)) continue;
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
    if (!Number.isFinite(utcMillis(date))) { rs.complete = false; continue; }
    if (!inWindow(date, now, 30)) continue;
    const url = releaseSource(repo, entry.html_url);
    if (!url || !Number.isSafeInteger(entry.id) || entry.id <= 0) { rs.complete = false; continue; }
    const name = String(entry.name || entry.tag_name || 'Release').slice(0, 180);
    releasesById.set(entry.id, { id: entry.id, name, date, prerelease: entry.prerelease === true, url });
  }
  const commits = [...commitsBySha.values()];
  const releases = [...releasesById.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (!cs.complete) warnings.push('Commit collection is incomplete. API errors, invalid responses, or the 1,000-commit cap can limit coverage.');
  if (!rs.complete) warnings.push('Release collection is incomplete. API errors, invalid responses, or the 500-release cap can limit coverage.');
  const snapshot = { schema: 1, source: 'github-live', repo, token, branch, fetchedAt: until, since, description: String(info.description || '').slice(0,400), fork: Boolean(info.fork), parent: info.parent?.full_name || null, archived: Boolean(info.archived), commits, releases, metrics: summarize(commits, releases, now), coverage: { commits: cs.complete, releases: rs.complete, maxCommits: 1000, maxReleases: 500 }, remaining, evidence, warnings, methodology: 'Rolling 7/30-day windows ending at the observation time, using default-branch committer timestamps. Contributors are linked GitHub author accounts, including bots and excluding unlinked authors. Public releases use published_at and include prereleases. Code quality, originality, actual work time and token association are not verified.' };
  // Repository identity follows renames, while existing schema 1 exports keep their original fields.
  if (Number.isSafeInteger(info.id) && info.id > 0) Object.defineProperty(snapshot, 'repositoryId', { value: info.id });
  return snapshot;
}
