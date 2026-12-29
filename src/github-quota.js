import { formatDate } from './format.js';

const integer = value => typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
const validTime = value => Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
const minimumPause = 60_000;
const requestState = new WeakMap();

export function githubQuota(headers, now = Date.now(), denied = false) {
  const remaining = integer(headers.get('x-ratelimit-remaining'));
  const reset = integer(headers.get('x-ratelimit-reset'));
  const retryHeader = headers.get('retry-after');
  const delay = integer(retryHeader);
  const retry = delay === null ? (/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(retryHeader ?? '') ? Date.parse(retryHeader) : NaN) : now + delay * 1000;
  const resetTime = (remaining === 0 || denied) && reset !== null ? reset * 1000 : NaN;
  const usable = [retry, resetTime].filter(value => validTime(value) && value >= now);
  const resumeAt = usable.length ? Math.max(...usable) : null;
  const timeText = resumeAt === null ? 'Retry time unavailable.' : 'Retry at ' + formatDate(resumeAt) + '.';
  const delayText = delay !== null && validTime(retry) ? 'Retry after ' + delay + ' seconds. ' : '';
  return { remaining, hasRetry: validTime(retry), resumeAt, guidance: delayText + timeText };
}

async function githubPause(response, quota, now) {
  const { status } = response;
  if (status === 401) {
    return { until: Infinity, reason: 'access', message: 'GitHub requested authentication (401). GitHub requests are paused on this page. Use a recorded sample.' };
  }
  let message, reason = 'rate-limit';
  if (status === 403 || status === 429) {
    message = quota.remaining === 0 || status === 429
      ? `GitHub API rate limit reached (${status}).`
      : 'GitHub API rate limit or access denied (403).';
    if (status === 403 && quota.remaining !== 0 && !quota.hasRetry) {
      const body = await response.json().catch(() => null);
      if (typeof body?.message !== 'string' || !/rate limit|abuse detection/i.test(body.message)) {
        reason = 'access';
        if (quota.remaining !== null) message = 'GitHub denied the request (403). Check repository visibility and API access.';
      }
    }
  } else if (quota.remaining === 0) {
    message = 'GitHub API request quota exhausted.';
  } else if (!response.ok && quota.hasRetry) {
    reason = 'deferred';
    message = `GitHub deferred the request (${status}).`;
  } else {
    return null;
  }
  const until = quota.resumeAt ?? now + minimumPause;
  const guidance = quota.resumeAt === null ? `GitHub requests are paused until ${formatDate(until)}.` : quota.guidance;
  return { until, reason, message: `${message} ${guidance}` };
}

function waitForTurn(previous, signal) {
  if (!previous || !signal) return previous;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    previous.then(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    });
  });
}

export async function requestGitHub(fetcher, url, { signal, beforeRequest } = {}) {
  // Search and reports share an anonymous request queue and cooldown in this page.
  if (!requestState.has(fetcher)) requestState.set(fetcher, { pending: null, pause: null });
  const state = requestState.get(fetcher);
  const previous = state.pending;
  let finish;
  state.pending = new Promise(resolve => { finish = resolve; });
  try {
    await waitForTurn(previous, signal);
    signal?.throwIfAborted();
    if (state.pause && Date.now() < state.pause.until) return { pause: state.pause.message, pauseReason: state.pause.reason, pauseUntil: state.pause.until };
    beforeRequest?.();
    const response = await fetcher(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json' } });
    const now = Date.now();
    const quota = githubQuota(response.headers, now, response.status === 403 || response.status === 429);
    state.pause = await githubPause(response, quota, now);
    return { response, quota, pause: state.pause?.message, pauseReason: state.pause?.reason, pauseUntil: state.pause?.until };
  } finally {
    // A canceled waiter can return early, but its successors must still wait for
    // the in-flight response and any cooldown it sets.
    finish(previous);
  }
}
