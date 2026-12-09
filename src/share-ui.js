import {analysisLink, nativeShareLink, projectComparisonLink, repositoryLink, sharedRepository, sharedToken} from './share.js';
import {OFFICIAL_CA} from './token-data.js';

const $ = id => document.getElementById(id);

function bindShare({inputs, copyButton, shareButton, fallback, field, status, makeLink, instructions, copied, updateContext}) {
  let revision = 0;
  let busy = false;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  function clearLink() {
    fallback.hidden = true;
    field.value = '';
  }

  function reset() {
    revision++;
    clearLink();
    message(instructions);
    updateContext?.();
  }

  function setBusy(value) {
    busy = value;
    copyButton.disabled = value;
    shareButton.disabled = value;
  }

  function showLink(url) {
    field.value = url;
    fallback.hidden = false;
  }

  async function copyLink(url, attempt, prefix = '') {
    showLink(url);
    try {
      await navigator.clipboard.writeText(url);
      if (attempt === revision) message(prefix + copied);
    } catch {
      if (attempt !== revision) return;
      field.focus();
      field.select();
      field.setSelectionRange(0, url.length);
      message(prefix + 'Clipboard unavailable. Copy the selected link manually (Ctrl/Cmd+C, or long-press and Copy on mobile).', true);
    }
  }

  async function run(mode) {
    if (busy) return;
    const attempt = ++revision;
    let url;
    try {
      url = makeLink();
    } catch (error) {
      clearLink();
      message(error.message, true);
      return;
    }
    updateContext?.();
    setBusy(true);
    try {
      if (mode === 'copy') {
        await copyLink(url, attempt);
        return;
      }
      message('Opening your device share menu…');
      const result = await nativeShareLink(url, navigator);
      if (attempt !== revision) return;
      if (result.status === 'unsupported') await copyLink(url, attempt, 'Native sharing unavailable. ');
      else if (result.status === 'completed') message('Share request handed to your device. Delivery to a recipient is not confirmed.');
      else if (result.status === 'canceled') message('Share canceled or no share target was available. Nothing was copied.');
      else {
        showLink(url);
        message('Native sharing could not complete. Use the copy button or select the link to copy manually.', true);
      }
    } finally {
      setBusy(false);
    }
  }

  for (const input of inputs) input.addEventListener('input', reset);
  copyButton.addEventListener('click', () => run('copy'));
  shareButton.addEventListener('click', () => run('share'));
  return {reset, message};
}

export function bindReportShare(currentReport) {
  const copyButton = $('share-current');
  const shareButton = $('native-report-share');
  const fallback = $('report-share-fallback');
  const field = $('report-link');
  const status = $('report-share-status');
  if (![copyButton, shareButton, fallback, field, status].every(Boolean)) return null;
  return bindShare({
    inputs: [], copyButton, shareButton, fallback, field, status,
    makeLink: () => repositoryLink(currentReport()?.repo),
    instructions: '',
    copied: 'Repository link copied.'
  });
}

const tokenInput = $('token-ca');
function tokenContext() {
  $('share-context').textContent = tokenInput.value.trim() === OFFICIAL_CA
    ? 'This address matches the official MEMEDIFF CA. A shared link is not a recommendation or safety certification.'
    : 'This input is not the official MEMEDIFF CA. Address format alone does not verify a token, its safety or a GitHub association.';
}

const tokenShare = bindShare({
  inputs: [tokenInput], copyButton: $('copy-analysis-link'), shareButton: $('native-share'),
  fallback: $('share-fallback'), field: $('analysis-link'), status: $('share-status'), makeLink: () => analysisLink(tokenInput.value),
  instructions: 'Share only the CA currently in the input. Recipients choose when to run a fresh query.',
  copied: 'Analysis link copied. Only the CA is included; no report or saved baseline is shared.', updateContext: tokenContext
});
$('token-query').addEventListener('submit', tokenShare.reset);
$('live-demo').addEventListener('click', tokenShare.reset);
try {
  const mint = sharedToken(window.location.search);
  if (mint) {
    tokenInput.value = mint;
    tokenContext();
    tokenShare.message('Shared CA loaded. No analysis has run. Review the address, then select Analyze Token for current source data.');
  }
} catch {
  tokenShare.message('Invalid shared CA. Enter a valid Solana address to continue; no analysis was started.', true);
}

const repoInput = $('repo');
const prefill = $('repo-share-prefill');
const repoShare = bindShare({
  inputs: [repoInput], copyButton: $('copy-repo-link'), shareButton: $('native-repo-share'),
  fallback: $('repo-share-fallback'), field: $('repo-link'), status: $('repo-share-status'), makeLink: () => repositoryLink(repoInput.value),
  instructions: 'The link fills the repository field. Recipients choose when to run an analysis.',
  copied: 'Repository link copied.'
});
function clearPrefill() {
  prefill.textContent = '';
  prefill.classList.remove('error');
}
repoInput.addEventListener('input', clearPrefill);
for (const link of document.querySelectorAll('a[data-sample-repository]')) {
  link.addEventListener('click', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const repo = sharedRepository(new URL(link.href).search);
    if (!repo) return;
    event.preventDefault();
    if (repoInput.disabled) {
      prefill.textContent = 'Wait for the current analysis before choosing a sample repository.';
      prefill.scrollIntoView({ block: 'nearest' });
      return;
    }
    // Stay on this page so an existing GitHub cooldown still applies when the user submits.
    repoInput.value = repo;
    $('token').value = '';
    repoInput.dispatchEvent(new Event('input', { bubbles: true }));
    prefill.textContent = 'Sample repository loaded. Select Analyze GitHub to query it.';
    repoInput.focus();
  });
}
$('query').addEventListener('submit', () => {
  repoShare.reset();
  clearPrefill();
});
try {
  const repo = sharedRepository(window.location.search);
  if (repo) {
    repoInput.value = repo;
    prefill.textContent = 'Shared repository loaded. Select Analyze GitHub to query it.';
  }
} catch {
  prefill.textContent = 'Invalid shared repository. Enter a public GitHub repository to continue.';
  prefill.classList.add('error');
}

const projectA = $('project-a'), projectB = $('project-b'), projectDays = $('project-days');
bindShare({
  inputs: [projectA, projectB, projectDays],
  copyButton: $('copy-project-link'), shareButton: $('native-project-share'),
  fallback: $('project-share-fallback'), field: $('project-link'), status: $('project-share-status'),
  makeLink: () => projectComparisonLink(projectA.value, projectB.value, Number(projectDays.value)),
  instructions: 'Recipients can run a fresh comparison using the same repositories and period.',
  copied: 'Comparison link copied.'
});
