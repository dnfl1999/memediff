import { formatDate } from './format.js';

const integer = value => typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
const validTime = value => Number.isFinite(value) && Number.isFinite(new Date(value).getTime());

export function githubQuota(headers, now = Date.now()) {
  const remaining = integer(headers.get('x-ratelimit-remaining'));
  const reset = integer(headers.get('x-ratelimit-reset'));
  const retryHeader = headers.get('retry-after');
  const delay = integer(retryHeader);
  const retry = delay === null ? (/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(retryHeader ?? '') ? Date.parse(retryHeader) : NaN) : now + delay * 1000;
  const resetTime = remaining === 0 && reset !== null ? reset * 1000 : NaN;
  const usable = [retry, resetTime].filter(value => validTime(value) && value >= now);
  const resumeAt = usable.length ? Math.max(...usable) : null;
  const timeText = resumeAt === null ? 'Retry time unavailable.' : 'Retry at ' + formatDate(resumeAt) + '.';
  const delayText = delay !== null && validTime(retry) ? 'Retry after ' + delay + ' seconds. ' : '';
  return { remaining, hasRetry: validTime(retry), guidance: delayText + timeText };
}
