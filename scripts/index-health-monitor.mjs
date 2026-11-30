import { appendFile } from 'node:fs/promises';
import { MonitorReadError, monitorClient, observeMonitor } from './index-monitor-data.mjs';
import { previewIssue, renderSummary } from './index-monitor-issues.mjs';

const request = monitorClient({ token: process.env.GH_TOKEN });
const mode = process.argv[2] ?? 'observe';
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
const writeSummary = async text => {
  console.log(text);
  if (summaryPath) await appendFile(summaryPath, `${text}\n`);
};

try {
  if (mode !== 'observe') throw new MonitorReadError('Index Health Monitor', 'only read-only observation is supported');
  const observation = await observeMonitor(request);
  let transition;
  try {
    const preview = await previewIssue(request, observation);
    const action = preview.actions.length ? `Suggested maintainer action: ${preview.actions.join(', ')}` : 'No issue change indicated';
    transition = preview.url ? `${action} · ${preview.url}` : action;
  } catch (error) {
    if (!(error instanceof MonitorReadError)) throw error;
    transition = `Issue evidence unavailable (${error.signal})`;
  }
  await writeSummary(renderSummary(observation, 'Read-only', transition));
  if (observation.index.state === 'unavailable' || observation.schedule.status === 'unavailable') {
    console.log('::warning::At least one monitor source was unavailable. Read the observation summary for the scope.');
  }
  if (observation.index.state === 'unavailable' && observation.schedule.status === 'unavailable' && !observation.activeFailure) {
    throw new MonitorReadError('Index Health Monitor', 'both observation sources unavailable');
  }
} catch (error) {
  const message = error instanceof MonitorReadError ? error.message : 'Index Health Monitor: could not complete this operation';
  console.error(`::error::${message}`);
  await writeSummary(`### Index Health Monitor\n\n${message}.`);
  process.exitCode = 1;
}
