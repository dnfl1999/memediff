import {nativeShareLink, repositoryLink} from './share.js';

const $ = id => document.getElementById(id);

export function bindShare({inputs, copyButton, shareButton, fallback, field, status, makeLink, instructions, copied, updateContext}) {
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
  const help = $('report-share-help');
  if (![copyButton, shareButton, fallback, field, status, help].every(Boolean)) return null;
  copyButton.textContent = 'Copy repository link';
  copyButton.setAttribute('aria-describedby', help.id);
  shareButton.hidden = false;
  help.hidden = false;
  return bindShare({
    inputs: [], copyButton, shareButton, fallback, field, status,
    makeLink: () => repositoryLink(currentReport()?.repo),
    instructions: '',
    copied: 'Repository link copied.'
  });
}
