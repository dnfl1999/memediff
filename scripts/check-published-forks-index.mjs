import { verifyPublishedForksUpdate } from './forks-refresh.mjs';

const health = await verifyPublishedForksUpdate({
  runId: process.env.GITHUB_RUN_ID,
  runAttempt: process.env.GITHUB_RUN_ATTEMPT,
  sourceSha: process.env.GITHUB_SHA
});
console.log(`Confirmed the scheduled public Forks index with ${health.entryCount} entries, checked at ${health.indexCheckedAt}.`);
