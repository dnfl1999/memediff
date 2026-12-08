import { appendFile, readFile } from 'node:fs/promises';
import { refreshForksIndex } from './forks-refresh.mjs';
import { forkDiagnostic } from './index-diagnostic.mjs';

const path = process.argv[2] ?? 'data/forks-index.json';
const local = JSON.parse(await readFile('data/forks-index.json', 'utf8'));
const summary = process.env.GITHUB_STEP_SUMMARY;
const scheduled = process.env.GITHUB_EVENT_NAME === 'schedule';
const production = process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY === 'dnfl1999/memediff' &&
  process.env.GITHUB_REF === 'refs/heads/main';
const runId = production ? process.env.GITHUB_RUN_ID : undefined;
const runAttempt = production ? process.env.GITHUB_RUN_ATTEMPT : undefined;
const sourceSha = production ? process.env.GITHUB_SHA : undefined;

function healthSummary(health) {
  if (!health) return 'Last successful verification and expiry are unavailable because the published index could not be validated.';
  const { counts, official } = health;
  return [
    `Published snapshot checked at ${health.indexCheckedAt} (UTC). Last successful record verification: ${health.lastVerifiedAt ?? 'unavailable'}.`,
    `${health.entryCount} associations: ${counts.fresh} fresh, ${counts.expiring} expiring within six hours, ${counts.expired} expired, ${counts.invalid} invalid.`,
    `Next active expiry: ${health.nextExpiry ?? 'none'}.`,
    `MEMEDIFF: ${official?.state ?? 'unavailable'}. Last verified ${official?.verifiedAt ?? 'unavailable'}. 48-hour expiry ${official?.expiresAt ?? 'unavailable'}.`
  ].join('\n\n');
}

function failureSummary(failure) {
  if (!failure) return '';
  const status = failure.status ? `, HTTP ${failure.status}` : '';
  const codes = failure.codes?.length ? `, ${failure.codes.join(', ')}` : '';
  return `Failure at ${failure.stage}: ${failure.category}${status}${codes}.`;
}

async function publishSummary(message, health, failure) {
  const details = [message, failureSummary(failure), healthSummary(health),
    'Automatic repository analysis requires a Fresh association. Market lookup and direct repository analysis remain separate.'].filter(Boolean).join('\n\n');
  console.log(details);
  if (summary) {
    try { await appendFile(summary, `### Forks index health\n\n${details}\n`); }
    catch { console.log('::warning::The Forks job summary could not be written. See the step log.'); }
  }
  if (health?.counts.expiring || health?.counts.expired) {
    console.log(`::warning title=Forks verification expiry::${health.counts.expiring} associations expiring within six hours and ${health.counts.expired} expired. MEMEDIFF expiry: ${health.official?.expiresAt ?? 'unavailable'}.`);
  }
}

async function publishDiagnostic(input) {
  if (!process.env.GITHUB_OUTPUT) return;
  try {
    const record = forkDiagnostic(input);
    await appendFile(process.env.GITHUB_OUTPUT, `state=${record.state}\ndiagnostic=${JSON.stringify(record)}\n`);
  }
  catch { console.log('::warning::Forks diagnostic output could not be recorded.'); }
}

try {
  const result = await refreshForksIndex({ path, local, runId, runAttempt, sourceSha, scheduled,
    allowDeployedFallback: process.env.ALLOW_DEPLOYED_FALLBACK === 'true' });
  const { status, health, failure, freshlyVerified, retainedCount } = result;
  const state = status === 'retained-published-index' ? 'retained' : status;
  const messages = {
    retained: scheduled ? 'Forks refresh failed. The scheduled deployment is skipped and the published index keeps its original timestamps.'
      : 'Forks refresh failed. The deployment artifact reuses the published records and their original timestamps.',
    unchanged: 'The recent Forks candidates are unchanged and existing verification is still current. The published index is untouched.',
    refreshed: 'Forks refresh completed and the validated index was written.'
  };
  const message = messages[state];
  if (state === 'retained') console.log(`::warning::${message}`);
  await publishDiagnostic({ state, health, failure, newlyVerified: freshlyVerified, retained: retainedCount });
  await publishSummary(`${message}\n\nNewly verified: ${freshlyVerified}. Retained: ${retainedCount}. Pages deployment and public QA are reported in their own jobs.`, health, failure);
} catch (error) {
  const message = 'Forks index refresh failed. The existing Pages deployment was preserved.';
  console.error(`::error::${message}`);
  const health = error.refresh?.health;
  await publishDiagnostic({ state: 'failed', health, failure: error.refresh?.failure, retained: health?.entryCount });
  await publishSummary(`${message}\n\nApplied to deployment artifact: 0 newly verified. ${health ? `${health.entryCount} previously published associations remain in place.` : 'Published association count unavailable.'}`,
    health, error.refresh?.failure);
  process.exitCode = 1;
}
