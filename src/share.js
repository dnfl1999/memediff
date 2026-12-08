import {parseProjectPair, parseRepo, parseToken} from './core.js';

export const ANALYSIS_HOME = 'https://dnfl1999.github.io/memediff/';

function sharedParameters(search) {
  if (search !== '' && (typeof search !== 'string' || !search.startsWith('?') || search.length > 8192)) {
    throw new Error('Invalid shared link query.');
  }
  return new URLSearchParams(search);
}

export function sharedToken(search) {
  const values = sharedParameters(search).getAll('ca');
  if (!values.length) return null;
  if (values.length !== 1) throw new Error('Use exactly one ca parameter.');
  const mint = parseToken(values[0]);
  if (!mint || mint !== values[0]) throw new Error('The shared CA must be an exact Solana address without whitespace.');
  return mint;
}
export function analysisLink(value) {
  if (typeof value !== 'string') throw new Error('Enter a Solana token CA before sharing.');
  const mint = parseToken(value);
  if (!mint) throw new Error('Enter a Solana token CA before sharing.');
  // Never inherit the current host, path, query, hash, or any report data.
  const url = new URL(ANALYSIS_HOME);
  url.searchParams.set('ca', mint);
  return url.href;
}
export function sharedRepository(search) {
  const params = sharedParameters(search);
  if (params.has('ca')) return null;
  const values = params.getAll('repo');
  if (!values.length) return null;
  if (values.length !== 1) throw new Error('Use exactly one repo parameter.');
  const repo = parseRepo(values[0]);
  if (values[0].toLowerCase() !== repo) throw new Error('The shared repository must use owner/repo.');
  return repo;
}

export function repositoryLink(value) {
  if (typeof value !== 'string') throw new Error('Enter a public GitHub repository before sharing.');
  const url = new URL(ANALYSIS_HOME);
  url.searchParams.set('repo', parseRepo(value));
  return url.href;
}

export function sharedProjectComparison(search) {
  const params = sharedParameters(search);
  if (params.has('ca') || params.has('repo') || !params.has('compare')) return null;
  const inputs = params.getAll('compare');
  const periods = params.getAll('days');
  if (inputs.length !== 2 || periods.length !== 1 || !['7', '30'].includes(periods[0])) {
    throw new Error('A comparison link needs two repositories and a 7- or 30-day period.');
  }
  const repositories = parseProjectPair(...inputs);
  if (inputs.some((input, index) => input.toLowerCase() !== repositories[index])) {
    throw new Error('Shared repositories must use owner/repo.');
  }
  return {repositories, days: Number(periods[0])};
}

export function projectComparisonLink(first, second, days) {
  const repositories = parseProjectPair(first, second);
  if (![7, 30].includes(days)) throw new Error('Choose a 7- or 30-day period.');
  const url = new URL(ANALYSIS_HOME);
  for (const repo of repositories) url.searchParams.append('compare', repo);
  url.searchParams.set('days', String(days));
  url.hash = 'compare-projects';
  return url.href;
}

export async function nativeShareLink(url, platform) {
  const data = {url};
  try {
    if (typeof platform?.share !== 'function' || (typeof platform.canShare === 'function' && !platform.canShare(data))) return {status:'unsupported', url};
    // Called from the click handler without any preceding asynchronous work.
    await platform.share(data);
    return {status:'completed', url};
  } catch (error) {
    return {status:error?.name === 'AbortError' ? 'canceled' : 'failed', url};
  }
}

export async function nativeShare(value, platform) {
  return nativeShareLink(analysisLink(value), platform);
}
