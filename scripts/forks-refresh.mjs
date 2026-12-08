import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseToken } from '../src/core.js';
import { LookupError, OFFICIAL_CA, readJSON, verifyForksCoin } from '../src/token-data.js';
import { verificationWindow } from '../src/index-health.js';

const forkAPI = 'https://forks.wiki/api';
const recentURL = `${forkAPI}/tokens/recent`;
const publishedURL = 'https://dnfl1999.github.io/memediff/data/forks-index.json';
const officialRepo = 'dnfl1999/memediff';
const cap = 200;
const noAssociation = 'No exact forks-kind repository association';
const temporaryHTTP = new Set([500, 502, 503, 504]);
const dnsCodes = /^(?:ENOTFOUND|EAI_(?:AGAIN|FAIL|NONAME))$/;
const tcpCodes = /^(?:ECONN(?:RESET|REFUSED|ABORTED)|ENET(?:DOWN|UNREACH)|EHOST(?:DOWN|UNREACH)|EPIPE|UND_ERR_SOCKET)$/;
const tlsCodes = /^(?:ERR_(?:TLS|SSL)_[A-Z_]+|CERT_[A-Z_]+|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT(?:_LOCALLY)?)$/;
const timeoutCodes = /^(?:ETIMEDOUT|UND_ERR_(?:CONNECT|HEADERS|BODY)_TIMEOUT)$/;
const sourceRevision = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const runNumber = value => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);

function candidateMint(item) {
  try { return parseToken(item?.mint); }
  catch { return null; }
}

function networkCodes(error) {
  if (!error) return [];
  return [error.code, ...networkCodes(error.cause), ...(error.errors ?? []).flatMap(networkCodes)]
    .filter(code => typeof code === 'string' && [dnsCodes, tcpCodes, tlsCodes, timeoutCodes].some(pattern => pattern.test(code)));
}

async function request(url, { fetcher, log, signal, wait, timeout }) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await readJSON(url, { fetcher, signal, timeout });
    } catch (error) {
      const codes = error.kind === 'network' ? [...new Set(networkCodes(error.cause))] : [];
      const category = codes.some(code => timeoutCodes.test(code)) ? 'timeout'
        : codes.some(code => dnsCodes.test(code)) ? 'dns'
        : codes.some(code => tlsCodes.test(code)) ? 'tls'
        : codes.some(code => tcpCodes.test(code)) ? 'tcp' : error.kind;
      const transient = category === 'timeout' || category === 'tcp' || category === 'network' || codes.includes('EAI_AGAIN');
      const retry = attempt === 1 && !signal.aborted && !error.retryAfter && (transient || temporaryHTTP.has(error.status));
      const endpoint = new URL(url);
      const failure = { endpoint: endpoint.origin + endpoint.pathname, category, codes, status: error.status ?? null };
      log({ event: 'request-error', at: new Date().toISOString(), ...failure, attempt, retry });
      if (!retry) { error.failure = failure; throw error; }
      await wait(750, undefined, { signal });
    }
  }
}

function validDate(value) {
  const time = Date.parse(value);
  return typeof value === 'string' && Number.isFinite(time) && new Date(time).toISOString() === value;
}

function indexEntries(index) {
  if (index?.schema !== 2 || !validDate(index.checkedAt) || Date.parse(index.checkedAt) > Date.now() + 60000 ||
      !Array.isArray(index.entries) || index.entries.length > cap) return null;
  const entries = new Map();
  for (const entry of index.entries) {
    try {
      const valid = verifyForksCoin(entry?.mint, { ok: true, coin: entry }, entry?.checkedAt);
      if (!valid || valid.source !== entry.source || entries.has(valid.mint) || !validDate(valid.checkedAt) || valid.checkedAt > index.checkedAt) return null;
      entries.set(valid.mint, entry);
    } catch { return null; }
  }
  return entries.get(OFFICIAL_CA)?.repo === officialRepo ? entries : null;
}

async function writeIndex(path, index) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(index, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function summarizeIndexHealth(index, now = Date.now()) {
  if (!index) return null;
  const observations = index.entries.map(entry => ({ entry, window: verificationWindow(entry.checkedAt, now) }));
  const counts = { fresh: 0, expiring: 0, expired: 0, invalid: 0 };
  const next = [];
  let latestVerifiedAt = null;
  for (const { entry, window } of observations) {
    counts[window?.state ?? 'invalid']++;
    if (!window) continue;
    if (!latestVerifiedAt || entry.checkedAt > latestVerifiedAt) latestVerifiedAt = entry.checkedAt;
    if (window.state !== 'expired') next.push(window.expiresAt);
  }
  const official = observations.find(({ entry }) => entry.mint === OFFICIAL_CA);
  return { indexCheckedAt: index.checkedAt, lastVerifiedAt: latestVerifiedAt, counts, entryCount: observations.length,
    nextExpiry: next.length ? new Date(Math.min(...next)).toISOString() : null,
    official: official?.window ? { state: official.window.state, verifiedAt: official.entry.checkedAt,
      expiresAt: new Date(official.window.expiresAt).toISOString() } : null };
}

export async function verifyPublishedForksUpdate({ runId, runAttempt, sourceSha, fetcher = fetch }) {
  if (!runNumber(runId) || !runNumber(runAttempt) || !sourceRevision(sourceSha)) {
    throw new Error('Scheduled Forks publication requires the expected run, attempt and code revision.');
  }
  const url = new URL(publishedURL);
  url.searchParams.set('run', `${runId}-${runAttempt}`);
  const index = await readJSON(url.href, { fetcher, timeout: 8000 });
  const operation = index?.operation;
  if (!indexEntries(index) || operation?.runId !== runId || operation.runAttempt !== runAttempt ||
      operation.sourceSha !== sourceSha || operation.outcome !== 'refreshed' || operation.indexCheckedAt !== index.checkedAt ||
      !validDate(operation.at) || operation.at < index.checkedAt ||
      !Number.isInteger(index.coverage?.verified) || index.coverage.verified < 1 || index.coverage.verified > index.entries.length) {
    throw new Error('The public index does not match this scheduled verification.');
  }
  return summarizeIndexHealth(index);
}

export async function refreshForksIndex({ path, local, allowDeployedFallback = false, fetcher = fetch,
  log = value => console.log(JSON.stringify(value)), wait = delay, timeout = 8000, signal = AbortSignal.timeout(120000),
  runId, runAttempt, sourceSha, scheduled = false }) {
  const options = { fetcher, log, signal, wait, timeout };
  const warn = event => log({ ...event, at: new Date().toISOString() });
  const failed = (error, stage, index = null) => {
    const failure = { stage, ...(error.failure ?? { category: error.kind ?? 'unavailable', status: null }) };
    error.refresh = { failure, health: summarizeIndexHealth(index) };
    warn({ event: 'index-refresh-failed', ...error.refresh });
    return failure;
  };
  let published, previous;
  try {
    const baseline = scheduled && runNumber(runId) && runNumber(runAttempt)
      ? `${publishedURL}?probe=${runId}-${runAttempt}` : publishedURL;
    published = await request(baseline, options);
    previous = indexEntries(published);
    if (!previous) throw new LookupError('data', 'Published index failed validation. The deployment artifact was left untouched.');
    if (scheduled && (!sourceRevision(sourceSha) || published.operation?.sourceSha !== sourceSha)) {
      warn({ event: 'scheduled-source-mismatch' });
      throw new LookupError('verification', 'Scheduled refresh requires the deployed code revision. Use the normal code deployment path.');
    }
  } catch (error) {
    failed(error, 'published-index', previous ? published : null);
    throw error;
  }

  async function collect(recent, recentMints, recentFingerprint) {
    const localMints = Array.from(indexEntries(local)?.keys() ?? []);
    const candidates = new Set([OFFICIAL_CA, ...previous.keys(), ...recentMints, ...localMints]);
    const mints = [...candidates].slice(0, cap);
    const entries = [], failures = [];
    const verify = async mint => {
      const data = await request(`${forkAPI}/coin?mint=${mint}`, options);
      if (data?.ok !== true || data.coin?.mint !== mint || typeof data.coin.kind !== 'string' || !data.coin.kind) {
        throw new LookupError('data', 'Incomplete Forks coin response.');
      }
      if (data.coin.kind !== 'forks') return null;
      const record = verifyForksCoin(mint, data);
      if (!record) throw new LookupError('data', 'Invalid Forks repository association in response.');
      return record;
    };
    const official = await verify(OFFICIAL_CA);
    if (official?.repo !== officialRepo) throw new LookupError('verification', 'Official MemeDiff association could not be reverified.');
    entries.push(official);

    let cursor = 1, stop, verified = 1;
    async function worker() {
      while (!stop && !signal.aborted && cursor < mints.length) {
        const mint = mints[cursor++];
        try {
          const entry = await verify(mint);
          if (entry) {
            entries.push(entry);
            verified++;
          } else {
            failures.push({ mint, reason: noAssociation, retained: false });
          }
        } catch (error) {
          if ([401, 403, 429].includes(error.status) || error.retryAfter) stop = error;
          const prior = previous.get(mint);
          if (prior) entries.push(prior);
          failures.push({ mint, reason: error.kind ?? 'unavailable', retained: Boolean(prior) });
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (stop) throw stop;
    if (signal.aborted) throw new LookupError('timeout', 'Forks refresh reached its overall deadline.');
    entries.sort((a, b) => a.mint.localeCompare(b.mint));
    failures.sort((a, b) => a.mint.localeCompare(b.mint));
    return {
      schema: 2, checkedAt: new Date().toISOString(), complete: false,
      scope: 'Recent official listings and previous CA history. Retained records preserve their last verification time.',
      sources: [recentURL, `${forkAPI}/coin?mint={CA}`],
      coverage: { recentCount: recent.tokens.length, recentFingerprint, candidateCount: candidates.size, attempted: mints.length,
        verified, retained: entries.length - verified, cap, capped: candidates.size > cap, pagination: 'Unconfirmed' },
      warnings: [],
      failures, entries
    };
  }

  let index, failure;
  let status = 'refreshed';
  try {
    const recent = await request(recentURL, options);
    if (recent?.ok !== true || !Array.isArray(recent.tokens)) throw new LookupError('data', 'Invalid recent Forks listing.');
    const recentMints = [...new Set(recent.tokens.map(candidateMint).filter(Boolean))];
    if (recent.tokens.length && !recentMints.length) throw new LookupError('data', 'No valid mints in recent Forks listing.');
    const recentFingerprint = createHash('sha256').update([...recentMints].sort().join('\n')).digest('hex');
    const publishedHealth = summarizeIndexHealth(published);
    if (scheduled && published.operation.outcome === 'refreshed' && published.coverage?.recentFingerprint === recentFingerprint &&
        publishedHealth.counts.fresh === publishedHealth.entryCount && Array.isArray(published.failures) &&
        published.failures.every(failure => failure?.reason === noAssociation)) {
      const result = { status: 'unchanged', index: published, health: publishedHealth, freshlyVerified: 0, retainedCount: publishedHealth.entryCount };
      warn({ event: 'index-result', status: result.status, health: result.health, freshlyVerified: 0, retainedCount: result.retainedCount });
      return result;
    }
    index = await collect(recent, recentMints, recentFingerprint);
    if (!indexEntries(index)) throw new LookupError('verification', 'Generated index failed validation.');
  } catch (error) {
    failure = failed(error, 'forks-refresh', published);
    if (!allowDeployedFallback) throw error;
    index = published;
    status = 'retained-published-index';
  }

  const at = new Date().toISOString(), retained = status === 'retained-published-index';
  if (runNumber(runId) && !(scheduled && retained)) {
    index = { ...index, operation: { at, runId, indexCheckedAt: index.checkedAt,
      outcome: retained ? 'retained' : 'refreshed', ...(failure ? { failure } : {}),
      ...(sourceRevision(sourceSha) ? { sourceSha } : {}), ...(runNumber(runAttempt) ? { runAttempt } : {}) } };
  }
  const health = summarizeIndexHealth(index, Date.parse(at));
  const freshlyVerified = retained ? 0 : index.coverage.verified;
  const retainedCount = retained ? health.entryCount : index.coverage.retained;
  if (!(scheduled && retained)) {
    try { await writeIndex(path, index); }
    catch (error) { failed(error, 'artifact-write', published); throw error; }
  }
  const result = { status, index, failure, health, freshlyVerified, retainedCount };
  warn({ event: 'index-result', status, failure, health, freshlyVerified, retainedCount });
  return result;
}
