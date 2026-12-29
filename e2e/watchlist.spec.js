import { analyze, mockGitHub, test, expect } from './helpers.js';
import { readFile } from 'node:fs/promises';

const repo = 'fixture/project';
const base = Date.parse('2026-11-30T03:05:00Z');
const day = 86_400_000;

async function add(page) {
  const watch = page.locator('#watchlist');
  await watch.locator('summary').click();
  await watch.getByRole('textbox', { name: 'GitHub repository to watch' }).fill('https://github.com/Fixture/Project');
  await watch.getByRole('button', { name: 'Add repository' }).click();
  return watch;
}

test('report shortcuts save the weekly observation and prefill comparison and share', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.goto('./');
  await analyze(page);
  const before = api.requests.slice();
  const reportActions = page.getByRole('group', { name: 'Repository tools' });
  await reportActions.getByRole('button', { name: 'Save to Watchlist' }).click();
  const watch = page.locator('#watchlist');
  await expect(watch.getByRole('status')).toBeFocused();
  await expect(watch).toContainText('Saved 7-day observation');
  await expect(watch).toContainText('Daily rate');
  await expect(watch).toContainText('Observation within the last 7 days');
  await expect(watch.getByRole('region', { name: 'Saved weekly summary' })).toContainText('1 with observed activity');
  await expect(watch.getByRole('region', { name: 'Saved weekly summary' })).toContainText('1,000 commits and 500 releases');
  await expect(watch.getByRole('link', { name: 'Observed commit' })).toHaveAttribute('href', /^https:\/\/github\.com\/fixture\/project\/commit\/[a-f0-9]{40}$/);
  const latestRelease = watch.getByRole('link', { name: 'Fixture v1' });
  await expect(latestRelease).toHaveAttribute('href', 'https://github.com/fixture/project/releases/tag/v1');
  await expect(watch.getByText(/Latest observed public release in the saved week/)).toContainText('Prerelease');
  const weeklyDownload = page.waitForEvent('download');
  await watch.getByRole('button', { name: 'Download weekly summary' }).click();
  const summaryFile = await weeklyDownload;
  expect(summaryFile.suggestedFilename()).toBe('memediff-watchlist-weekly.txt');
  const summary = await readFile(await summaryFile.path(), 'utf8');
  expect(summary).toContain(`${repo} · main`);
  expect(summary).toContain(`Repository: https://github.com/${repo}`);
  expect(summary).toMatch(/Observed at: \S+Z/);
  expect(summary).toMatch(/UTC window: \S+Z through \S+Z/);
  expect(summary).toContain('Observation within the last 7 days.');
  expect(summary).toContain('1,000 commits and 500 releases');
  expect(summary).toContain('Public releases: 1 (complete)');
  expect(summary).toMatch(/Latest observed prerelease: Fixture v1 · \S+Z · https:\/\/github\.com\/fixture\/project\/releases\/tag\/v1/);

  const copySummary = watch.getByRole('button', { name: 'Copy weekly summary' });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => { window.copiedWeeklySummary = text; } }
    });
  });
  await copySummary.click();
  await expect(watch.getByRole('status')).toHaveText('Weekly summary copied.');
  expect(await page.evaluate(() => window.copiedWeeklySummary)).toBe(summary);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
  await copySummary.click();
  const weeklyText = watch.getByRole('textbox', { name: 'Weekly summary text' });
  await expect(weeklyText).toHaveValue(summary);
  await expect(weeklyText).toBeFocused();
  expect(await weeklyText.evaluate(field => field.selectionEnd - field.selectionStart)).toBe(summary.length);
  await watch.locator('summary').click();
  await watch.locator('summary').click();
  await expect(weeklyText).toBeHidden();
  await expect(watch.getByRole('status')).toBeEmpty();
  expect(api.requests).toEqual(before);

  await watch.getByRole('button', { name: `Compare ${repo}`, exact: true }).click();
  await expect(page.locator('#project-a')).toHaveValue(repo);
  await expect(page.locator('#project-b')).toBeFocused();
  expect(api.requests).toEqual(before);

  await reportActions.getByRole('button', { name: 'Compare with another' }).click();
  await expect(page.locator('#project-a')).toHaveValue(repo);
  await expect(page.locator('#project-b')).toBeFocused();

  await page.locator('#repo').fill('different/repository');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.reportShareRequest = data; } });
  });
  await expect(page.getByRole('status').and(page.locator('#report-share-status'))).toBeAttached();
  await reportActions.getByRole('button', { name: 'Copy repository link' }).click();
  const reportLink = page.locator('#report-link');
  const expectedLink = `https://dnfl1999.github.io/memediff/?repo=${encodeURIComponent(repo)}`;
  await expect(reportLink).toHaveValue(expectedLink);
  await expect(reportLink).toBeFocused();
  await expect(page.locator('#report-share-status')).toContainText('Clipboard unavailable');
  await reportActions.getByRole('button', { name: 'Share repository', exact: true }).click();
  await expect(page.locator('#report-share-status')).toContainText('Share request handed to your device');
  expect(await page.evaluate(() => window.reportShareRequest)).toEqual({ url: expectedLink });
  await expect(page.locator('#repo')).toHaveValue('different/repository');
  await expect(page.locator('#repo-share')).not.toHaveAttribute('open');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(api.requests).toEqual(before);
});

test('watchlist backups merge and the bookmark opens entries without sending requests', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const github = [];
  await page.route('https://api.github.com/**', route => {
    github.push(route.request().url());
    return route.abort();
  });
  await page.goto('./');
  const watch = await add(page);
  await expect(watch.getByRole('status')).toHaveText(`Added ${repo}.`);
  const backupScope = 'Watchlist backups contain repository names only. Observations are stored in this browser.';
  await expect(watch.getByText(backupScope, { exact: true })).toBeVisible();
  await expect(watch.getByRole('button', { name: 'Export watchlist' })).toHaveAccessibleDescription(backupScope);
  await expect(watch.getByRole('button', { name: 'Import watchlist' })).toHaveAccessibleDescription(backupScope);
  const downloaded = page.waitForEvent('download');
  await watch.getByRole('button', { name: 'Export watchlist' }).click();
  const backup = await downloaded;
  expect(backup.suggestedFilename()).toBe('memediff-watchlist.json');
  expect(JSON.parse(await readFile(await backup.path(), 'utf8'))).toEqual({ schema: 1, repositories: [repo] });

  const restore = watch.locator('#watchlist-file');
  await restore.setInputFiles({ name: 'backup.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schema: 1, repositories: ['Fixture/Project', 'another/repo'] })) });
  await expect(watch.getByRole('status')).toHaveText('Added 1 · Already on watchlist 1.');
  const shortcut = page.getByRole('link', { name: 'My Watchlist' });
  const savedRepo = watch.getByRole('link', { name: 'another/repo' });
  await watch.locator('summary').click();
  await shortcut.click();
  await expect(page).toHaveURL(/#watchlist$/);
  await expect(savedRepo).toBeVisible();
  await watch.locator('summary').click();
  await expect(savedRepo).toBeHidden();
  await shortcut.click();
  await expect(savedRepo).toBeVisible();
  await page.reload();
  await expect(savedRepo).toBeVisible();
  await expect(watch.getByRole('link', { name: repo })).toHaveCount(1);
  await expect(watch.getByRole('heading', { name: `${repo} Not analyzed yet`, exact: true })).toBeVisible();
  await expect(watch.getByRole('heading', { name: 'another/repo No saved observation', exact: true })).toBeVisible();
  await expect(watch.getByRole('region', { name: 'Saved weekly summary' })).toContainText('2 without a saved week');
  await expect(watch.getByRole('button', { name: 'Copy weekly summary' })).toBeDisabled();
  await expect(watch.getByRole('button', { name: 'Download weekly summary' })).toBeDisabled();

  const comparison = page.locator('#compare-projects');
  const picker = comparison.getByLabel('Repository B from Watchlist');
  const manualB = comparison.getByRole('textbox', { name: 'GitHub repository B' });
  await watch.getByRole('button', { name: `Compare ${repo}`, exact: true }).click();
  await expect(comparison.getByRole('textbox', { name: 'GitHub repository A' })).toHaveValue(repo);
  await expect(picker).toBeFocused();
  await expect(picker.locator('option')).toHaveText(['Choose a saved repository', 'another/repo']);
  await picker.selectOption('another/repo');
  await expect(manualB).toHaveValue('another/repo');
  await expect(comparison.getByRole('button', { name: 'Compare projects' })).toBeFocused();

  await manualB.fill('https://github.com/Another/Repo');
  await watch.getByRole('button', { name: 'Compare another/repo', exact: true }).click();
  await expect(manualB).toHaveValue('');
  await expect(picker.locator('option')).toHaveText(['Choose a saved repository', repo]);
  await watch.getByRole('button', { name: `Remove ${repo}`, exact: true }).click();
  await expect(picker).toBeHidden();
  await manualB.fill('manual/choice');
  await watch.getByRole('textbox', { name: 'GitHub repository to watch' }).fill('new/saved');
  await watch.getByRole('button', { name: 'Add repository' }).click();
  await expect(picker.locator('option')).toHaveText(['Choose a saved repository', 'new/saved']);
  await expect(manualB).toHaveValue('manual/choice');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(github).toEqual([]);
});

test('cached markup supports the watchlist and original report share controls', async ({ page, baseURL }) => {
  await mockGitHub(page);
  await page.route(baseURL, async route => {
    const response = await route.fetch();
    const html = (await response.text())
      .replace(/<button id="watchlist-weekly-download"[^>]*>[^<]+<\/button>/, '')
      .replace(/<button id="watchlist-weekly-copy"[^>]*>[^<]+<\/button>/, '')
      .replace(/<button id="native-report-share"[^>]*>[^<]+<\/button>/, '');
    await route.fulfill({ response, body: html });
  });
  await page.goto('./');
  const watch = await add(page);
  await expect(watch.getByRole('button', { name: 'Copy weekly summary' })).toHaveCount(0);
  await expect(watch.getByRole('button', { name: 'Download weekly summary' })).toHaveCount(0);
  await expect(watch.getByRole('status')).toHaveText(`Added ${repo}.`);
  await expect(watch.getByRole('button', { name: 'Export watchlist' })).toBeEnabled();
  await analyze(page);
  await page.getByRole('button', { name: 'Share link', exact: true }).click();
  await expect(page.locator('#copy-repo-link')).toBeFocused();
});

test('new report markup keeps the original share action without the new binding', async ({ page }) => {
  await mockGitHub(page);
  await page.route('**/src/app.js', async route => {
    const response = await route.fetch();
    const script = (await response.text()).replace('bindReportShare(() => report)', 'null');
    await route.fulfill({ response, body: script });
  });
  await page.goto('./');
  await analyze(page);
  await expect(page.locator('#native-report-share')).toBeHidden();
  await expect(page.locator('#report-share-help')).toBeHidden();
  await page.getByRole('button', { name: 'Share link', exact: true }).click();
  await expect(page.locator('#copy-repo-link')).toBeFocused();
});

test('a cached Watchlist module keeps analysis and backup available without unsupported weekly actions', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.route('**/src/watchlist.js', async route => {
    const response = await route.fetch();
    const source = (await response.text())
      .replace('export function exportWatchlistWeeklySummary', 'function exportWatchlistWeeklySummary')
      .replace('export function isStaleWatchlistObservation', 'function isStaleWatchlistObservation');
    await route.fulfill({ response, body: source });
  });
  await page.goto('./');
  await analyze(page);
  await expect(page.locator('#report-title')).toHaveText(repo);
  const collected = api.requests.slice();
  await page.locator('#watch-current').click();
  const watch = page.locator('#watchlist');
  await expect(watch).toContainText('Saved 7-day observation');
  await expect(watch.locator('#watchlist-weekly-copy')).toBeHidden();
  await expect(watch.locator('#watchlist-weekly-download')).toBeHidden();
  const requested = page.waitForEvent('download');
  await watch.getByRole('button', { name: 'Export watchlist' }).click();
  const backup = await requested;
  expect(JSON.parse(await readFile(await backup.path(), 'utf8')).repositories).toEqual([repo]);
  expect(api.requests).toEqual(collected);
});

test('an unrelated saved observation cannot populate a Watchlist card or block the selected Watch preview', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page, { now: base });
  await page.clock.setFixedTime(base);
  const original = JSON.stringify([{ repo, last: {
    repo: 'fixture/other', repositoryId: 99, branch: 'other', observedAt: new Date(base).toISOString(),
    commits: 5, releases: 0, commitsComplete: true, releasesComplete: true,
    week: { since: new Date(base - 7 * day).toISOString(), commits: 5, releases: 0, commitSha: 'a'.repeat(40) }
  } }]);
  await page.addInitScript(value => localStorage.setItem('memediff:watchlist:v1', value), original);
  await page.goto('./#watchlist');
  const row = page.locator('.watchlist-items li');
  await expect(row).toContainText('Saved observation unavailable');
  await expect(row.getByRole('button', { name: 'Analyze ' + repo, exact: true })).toBeEnabled();
  await expect(row.locator('a')).toHaveCount(1);
  await expect(page.locator('#watchlist-weekly-summary')).toContainText('1 without a saved week');
  await expect(page.locator('#watchlist-weekly-download')).toBeDisabled();
  await expect(page.locator('#watchlist-weekly-copy')).toBeDisabled();
  await page.locator('#watch-choices').getByRole('checkbox', { name: repo }).check();
  expect(api.requests).toHaveLength(0);
  await page.locator('#watch-preview').click();
  await expect(page.locator('#watch-note')).toHaveText('Summary ready.');
  await expect(page.locator('#watch-cards')).toContainText(repo);
  expect(api.requests.map(url => new URL(url).pathname)).toEqual([
    '/repos/fixture/project', '/repos/fixture/project/commits', '/repos/fixture/project/releases'
  ]);
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(original);
});

test('legacy change coverage and zero-week evidence agree with the weekly download', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.clock.setFixedTime(base);
  const original = JSON.stringify([{ repo, last: {
    repo, branch: 'main', observedAt: new Date(base).toISOString(),
    commits: 2, releases: 0, commitsComplete: true, releasesComplete: true,
    change: { previousAt: new Date(base - 30 * day - 1).toISOString(), clipped: false,
      commits: 2, releases: 0, commitsComplete: true, releasesComplete: true },
    week: { since: new Date(base - 7 * day).toISOString(), commits: 0, releases: 0,
      commitSha: 'a'.repeat(40), release: `https://github.com/${repo}/releases/tag/old` }
  } }, { repo: 'fixture/legacy', last: {
    repo: 'fixture/legacy', branch: 'main', observedAt: new Date(base - 8 * day).toISOString(),
    commits: 0, releases: 0, commitsComplete: true, releasesComplete: true
  } }]);
  await page.addInitScript(value => localStorage.setItem('memediff:watchlist:v1', value), original);
  await page.goto('./#watchlist');
  const rows = page.locator('.watchlist-items li');
  const row = rows.filter({ hasText: repo });
  await expect(row).toContainText('Saved 7-day observation · 0 commits · 0 public releases');
  await expect(row.locator('.watchlist-week-evidence')).toHaveCount(0);
  await expect(row.locator('.watchlist-change')).toContainText('2 observed commits · Unknown public releases');
  await expect(row.locator('.watchlist-change')).toContainText('Earlier dates are outside the current collection');
  await expect(rows.filter({ hasText: 'fixture/legacy' })).toContainText('Observation older than 7 days');
  const counts = page.locator('#watchlist-weekly-summary');
  await expect(counts).toContainText('1 without a saved week');
  await expect(counts).not.toContainText('Saved observations older than 7 days');
  const requested = page.waitForEvent('download');
  await page.locator('#watchlist-weekly-download').click();
  const download = await requested;
  const summary = await readFile(await download.path(), 'utf8');
  expect(summary).toContain('2 observed (incomplete) commits · Unknown (incomplete) public releases');
  expect(summary).toContain('1 within the last 7 days · 0 older than 7 days');
  expect(summary).not.toMatch(/Observed (commit|release):/);
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(original);
  expect(api.requests).toHaveLength(0);
});

test('watchlist shows stale and incomplete observations without fetching', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.clock.setFixedTime(base);
  await page.addInitScript(({ now, day }) => {
    const observation = (repo, end, complete) => ({
      repo,
      last: {
        repo, branch: 'main', observedAt: new Date(end).toISOString(), commits: 0, releases: 0,
        commitsComplete: complete, releasesComplete: true,
        week: { since: new Date(end - 7 * day).toISOString(), commits: 0, releases: 0 }
      }
    });
    localStorage.setItem('memediff:watchlist:v1', JSON.stringify([
      observation('fixture/stale', now - 7 * day - 1, false),
      observation('fixture/current', now - 7 * day, true),
      observation('fixture/recent', now - 6 * day, true),
      { repo: 'fixture/unavailable', last: { observedAt: 'invalid' } }
    ]));
  }, { now: base, day });
  await page.goto('./#watchlist');
  const watch = page.locator('#watchlist');
  const rows = watch.getByRole('listitem');
  const stale = rows.filter({ has: page.getByRole('heading', { name: 'fixture/stale' }) });
  const current = rows.filter({ has: page.getByRole('heading', { name: 'fixture/current' }) });
  await expect(watch.getByRole('region', { name: 'Saved weekly summary' })).toContainText('Saved observations older than 7 days: 1.');
  await expect(stale).toContainText('Observation older than 7 days · Incomplete commit collection');
  await expect(stale).toContainText('Saved 7-day observation · Unknown commits · 0 public releases');
  await expect(current).toContainText('Saved 7-day observation · 0 commits · 0 public releases');
  await expect(current).not.toContainText('Observation older than 7 days');
  const unavailable = rows.filter({ has: page.getByRole('heading', { name: 'fixture/unavailable', exact: true }) });
  await expect(unavailable).toContainText('Saved observation unavailable.');

  const storageBefore = await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'));
  const analyzeAgain = current.getByRole('button', { name: 'Analyze again fixture/current' });
  await analyzeAgain.focus();
  await page.clock.setFixedTime(base + 1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(current).toContainText('Observation older than 7 days');
  await expect(watch).toContainText('Saved observations older than 7 days: 2.');
  await expect(analyzeAgain).toBeFocused();

  await page.clock.setFixedTime(base + day + 1);
  const requested = page.waitForEvent('download');
  await watch.getByRole('button', { name: 'Download weekly summary' }).click();
  const download = await requested;
  const summary = await readFile(await download.path(), 'utf8');
  expect(summary).toContain('Commits: Unknown (incomplete)');
  expect(summary.match(/Observation older than 7 days\./g)).toHaveLength(3);
  await expect(watch).toContainText('Saved observations older than 7 days: 3.');
  await expect(watch).not.toContainText('Observation within the last 7 days');
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(storageBefore);
  expect(api.requests).toEqual([]);
});

test('manual weekly copy stays current across the seven-day boundary without another clipboard write', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.clock.setFixedTime(base);
  await page.addInitScript(({ repo, base, day }) => {
    localStorage.setItem('memediff:watchlist:v1', JSON.stringify([{ repo, last: {
      repo, branch: 'main', observedAt: new Date(base - 7 * day).toISOString(),
      commits: 0, releases: 0, commitsComplete: true, releasesComplete: true,
      week: { since: new Date(base - 14 * day).toISOString(), commits: 0, releases: 0 }
    } }]));
    window.clipboardWrites = 0;
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText() { window.clipboardWrites++; throw new DOMException('Denied', 'NotAllowedError'); }
    } });
  }, { repo, base, day });
  await page.goto('./#watchlist');
  const watch = page.locator('#watchlist');
  const copy = watch.getByRole('button', { name: 'Copy weekly summary' });
  const text = watch.locator('#watchlist-weekly-text');
  const stored = () => page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'));
  const before = await stored();
  await copy.click();
  await expect(text).toBeFocused();
  await expect(text).toHaveValue(/Observation within the last 7 days\./);

  await page.clock.setFixedTime(base + 1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(watch).toContainText('Saved observations older than 7 days: 1.');
  await expect(text).toHaveValue(/Observation older than 7 days\./);
  await expect(text).toBeFocused();
  const stale = await text.inputValue();
  expect(await text.evaluate(field => [field.selectionStart, field.selectionEnd])).toEqual([0, stale.length]);
  const requested = page.waitForEvent('download');
  await watch.getByRole('button', { name: 'Download weekly summary' }).click();
  const download = await requested;
  expect(await readFile(await download.path(), 'utf8')).toBe(stale);

  await text.evaluate(field => {
    const start = field.value.indexOf('Daily commit rate');
    field.setSelectionRange(start, start + 'Daily commit rate'.length);
  });
  await copy.focus();
  await page.clock.setFixedTime(base);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(text).toHaveValue(/Observation within the last 7 days\./);
  await expect(copy).toBeFocused();
  expect(await text.evaluate(field => field.value.slice(field.selectionStart, field.selectionEnd))).toBe('Daily commit rate');
  expect(await page.evaluate(() => window.clipboardWrites)).toBe(1);

  await page.evaluate(() => {
    navigator.clipboard.writeText = () => new Promise((resolve, reject) => {
      window.clipboardWrites++;
      window.denyCopy = () => reject(new DOMException('Denied', 'NotAllowedError'));
    });
  });
  await copy.click();
  await expect(text).toBeHidden();
  await page.clock.setFixedTime(base + 1);
  await page.evaluate(() => window.denyCopy());
  await expect(text).toHaveValue(stale);
  await expect(text).toBeFocused();
  expect(await page.evaluate(() => window.clipboardWrites)).toBe(2);
  expect(await stored()).toBe(before);
  await page.evaluate(() => {
    const key = 'memediff:watchlist:v1';
    localStorage.removeItem(key);
    window.dispatchEvent(new StorageEvent('storage', { key }));
  });
  await expect(text).toBeHidden();
  await expect(text).toHaveValue('');
  expect(api.requests).toEqual([]);
});

test('manual copy refreshes two aging weeks without waiting for a tab switch or expanding a selection', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.clock.setFixedTime(base);
  const original = JSON.stringify([repo, 'fixture/second'].map((name, i) => ({
    repo: name, last: {
      repo: name, branch: 'main', observedAt: new Date(base - 7 * day - i).toISOString(),
      commits: i, releases: 0, commitsComplete: !i, releasesComplete: true,
      week: { since: new Date(base - 14 * day - i).toISOString(), commits: i, releases: 0 }
    }
  })));
  await page.addInitScript(value => {
    localStorage.setItem('memediff:watchlist:v1', value);
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  }, original);
  await page.goto('./#watchlist');
  await page.locator('#watchlist-weekly-copy').click();
  const field = page.locator('#watchlist-weekly-text');
  await expect(field).toBeFocused();
  // Exercise the browser event without reading or writing the system clipboard.
  const copy = () => field.evaluate(input => {
    const data = new DataTransfer();
    const event = new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true });
    const native = input.dispatchEvent(event);
    return native ? input.value.slice(input.selectionStart, input.selectionEnd) : data.getData('text/plain');
  });
  const boundary = await copy();
  expect(boundary).toContain('1 within the last 7 days · 1 older than 7 days');
  await page.clock.setFixedTime(base + 1);
  const refreshed = await copy();
  expect(refreshed).toContain('0 within the last 7 days · 2 older than 7 days');
  expect(refreshed).toContain('Commits: 1 observed (incomplete)');
  expect(refreshed).toBe(await field.inputValue());
  await expect(page.locator('#watchlist-weekly-summary')).toContainText('Saved observations older than 7 days: 2.');
  await field.evaluate(input => {
    const start = input.value.indexOf('fixture/second');
    input.setSelectionRange(start, start + 'fixture/second'.length, 'backward');
  });
  await page.clock.setFixedTime(base - 1);
  expect(await copy()).toBe('fixture/second');
  await expect(field).toHaveValue(/2 within the last 7 days · 0 older than 7 days/);
  await expect(field).toBeFocused();
  expect(await field.evaluate(input => input.selectionDirection)).toBe('backward');
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(original);
  await field.evaluate(input => {
    const start = input.value.indexOf('Observation within');
    input.setSelectionRange(start, input.value.indexOf('\n', start));
  });
  await page.clock.setFixedTime(base + 1);
  expect(await copy()).toBe('');
  await expect(page.locator('#watchlist-status')).toContainText('Review the selection');
  expect(await copy()).toBe('Observation older than 7 days.');
  await expect(page.locator('#watchlist-status')).not.toContainText('Review the selection');
  await field.evaluate(input => {
    input.select();
    const key = 'memediff:watchlist:v1';
    const entries = JSON.parse(localStorage.getItem(key));
    entries[1].repo = entries[1].last.repo = 'fixture/replacement';
    localStorage.setItem(key, JSON.stringify(entries));
  });
  expect(await copy()).toBe('');
  await expect(page.locator('#watchlist-status')).toContainText('Review the selection');
  await expect(field).toHaveValue(/fixture\/replacement/);
  await page.evaluate(() => localStorage.removeItem('memediff:watchlist:v1'));
  expect(await copy()).toBe('');
  await expect(field).toBeHidden();
  await expect(field).toHaveValue('');
  expect(api.requests).toEqual([]);
});

test('tabs serialize concurrent changes to the same watchlist', async ({ page }) => {
  const second = await page.context().newPage();
  await Promise.all([page.goto('./'), second.goto('./')]);
  const watch = [page, second].map(tab => tab.locator('#watchlist'));
  await page.evaluate(() => {
    void navigator.locks.request('memediff:watchlist:v1', () => new Promise(release => { window.releaseWatch = release; }));
  });
  await expect.poll(() => page.evaluate(() => typeof window.releaseWatch)).toBe('function');
  try {
    for (const [i, box] of watch.entries()) {
      await box.locator('summary').click();
      await box.getByRole('textbox', { name: 'GitHub repository to watch' }).fill(`fixture/entry-${i}`);
      await box.getByRole('button', { name: 'Add repository' }).click();
    }
    expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBeNull();
  } finally {
    await page.evaluate(() => window.releaseWatch());
  }
  for (const box of watch) {
    await expect(box.getByRole('link', { name: 'fixture/entry-0' })).toBeVisible();
    await expect(box.getByRole('link', { name: 'fixture/entry-1' })).toBeVisible();
  }
  await second.close();
});

test('watchlist persists locally, refreshes on explicit clicks and shows changes since the last observation', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const untouched = 'fixture/untouched';
  let now = base;
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path.endsWith('/commits')) {
      const commits = now === base ? [] : [{ sha: 'a'.repeat(40), commit: { committer: { date: new Date(now - 1).toISOString() } } }];
      return route.fulfill({ json: commits });
    }
    if (path.endsWith('/releases')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { full_name: repo, default_branch: 'main', private: false } });
  });
  await page.clock.setFixedTime(base);
  await page.goto('./?repo=another%2Frepo');
  await page.evaluate(() => localStorage.setItem('memediff:v1:baseline', 'untouched'));
  const watch = await add(page);
  await expect(watch.getByRole('status')).toHaveText(`Added ${repo}.`);
  await expect(watch.getByRole('heading', { name: `${repo} Not analyzed yet`, exact: true })).toBeVisible();
  expect(requests).toEqual([]);

  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  const analyzed = watch.getByRole('listitem').filter({ has: page.getByRole('heading', { name: repo, exact: true }) });
  await expect(analyzed).toContainText('30-day observation · 0 commits · 0 public releases');
  await expect(analyzed).toContainText('Saved 7-day observation · 0 commits · 0 public releases');
  await expect(page.locator('#report-title')).toBeFocused();
  const firstCalls = requests.length;
  expect(firstCalls).toBeGreaterThan(0);

  await watch.getByRole('textbox', { name: 'GitHub repository to watch' }).fill(untouched);
  await watch.getByRole('button', { name: 'Add repository' }).click();
  const untouchedHeading = watch.getByRole('heading', { name: `${untouched} Not analyzed yet`, exact: true });
  await expect(untouchedHeading).toBeVisible();
  await page.reload();
  await watch.locator('summary').click();
  await expect(untouchedHeading).toBeVisible();
  await expect(analyzed).toContainText('30-day observation · 0 commits · 0 public releases');
  await expect(analyzed).toContainText('Last analyzed Nov 30, 2026, 03:05:00 UTC');
  await expect(analyzed.locator('.watchlist-week-window')).toHaveText('Nov 23, 2026, 03:05:00 UTC → Nov 30, 2026, 03:05:00 UTC');
  expect(requests).toHaveLength(firstCalls);

  now += day;
  await page.clock.setFixedTime(now);
  await watch.getByRole('button', { name: `Analyze again ${repo}` }).click();
  await expect(watch.locator('.watchlist-change')).toContainText('1 commit · 0 public releases');
  expect(requests.length).toBeGreaterThan(firstCalls);
  await watch.getByRole('button', { name: `Remove ${repo}` }).click();
  await watch.getByRole('button', { name: `Remove ${untouched}` }).click();
  await expect(watch).toContainText('Your watchlist is empty.');
  expect(await page.evaluate(() => localStorage.getItem('memediff:v1:baseline'))).toBe('untouched');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('watchlist keeps its last observation when analysis fails', async ({ page, diagnostics }) => {
  const other = 'fixture/other';
  let fail = false;
  let releaseFailure;
  const failure = new Promise(resolve => { releaseFailure = resolve; });
  diagnostics.expectedStatuses = [500];
  await page.route('https://api.github.com/**', async route => {
    if (fail) {
      await failure;
      return route.fulfill({ status: 500, json: {} });
    }
    if (new URL(route.request().url()).pathname.endsWith(`/${repo}`)) {
      return route.fulfill({ json: { full_name: repo, default_branch: 'main', private: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto('./');
  const watch = await add(page);
  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  await expect(watch).toContainText('Last analyzed');
  await watch.getByRole('textbox', { name: 'GitHub repository to watch' }).fill(other);
  await watch.getByRole('button', { name: 'Add repository' }).click();
  await expect(watch.getByRole('heading', { name: `${other} Not analyzed yet`, exact: true })).toBeVisible();
  const before = await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'));
  fail = true;
  try {
    await watch.getByRole('button', { name: `Analyze again ${repo}` }).click();
    await expect(watch.getByRole('heading', { name: `${repo} Analyzing…`, exact: true })).toBeVisible();
    await expect(watch).toContainText('Last analyzed');
  } finally {
    releaseFailure();
  }
  await expect(watch.getByRole('status')).toContainText('Analysis did not complete');
  await expect(watch.getByRole('heading', { name: `${repo} Analysis failed`, exact: true })).toBeVisible();
  await expect(watch).toContainText('Showing the last saved observation.');
  await expect(watch.locator('.watchlist-retained time')).toHaveAttribute('datetime', JSON.parse(before)[0].last.observedAt);
  await expect(watch).toContainText('Observation within the last 7 days');
  await expect(watch.getByRole('button', { name: 'Download weekly summary' })).toBeEnabled();
  await watch.getByRole('button', { name: `Analyze ${other}`, exact: true }).click();
  await expect(watch.getByRole('heading', { name: `${other} Analysis failed`, exact: true })).toBeVisible();
  await expect(watch.locator('.watchlist-retained')).toHaveCount(1);
  await expect(watch.getByRole('heading', { name: `${repo} Analysis failed`, exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(before);
  await expect(watch).toContainText('Last analyzed');
});

test('canceling a Watchlist analysis leaves the repository unanalyzed', async ({ page, diagnostics }) => {
  diagnostics.allowApiAbort = true;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/**', async route => {
    await pending;
    await route.abort('aborted').catch(() => {});
  });
  await page.goto('./');
  const watch = await add(page);
  const request = page.waitForRequest(url => url.url().startsWith('https://api.github.com/'));
  try {
    await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
    await request;
    await page.locator('#cancel').click();
    await expect(watch.getByRole('status')).toHaveText(`Analysis canceled for ${repo}.`);
    await expect(watch.getByRole('heading', { name: `${repo} Not analyzed yet`, exact: true })).toBeVisible();
  } finally {
    release();
  }
});

test('a partial analysis after reloading keeps the last saved week', async ({ page, diagnostics }) => {
  diagnostics.expectedStatuses = [500, 429];
  const api = await mockGitHub(page);
  await page.goto('./');
  const watch = await add(page);
  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  await expect(watch.getByRole('status')).toHaveText(`Analysis complete for ${repo}.`);
  const saved = () => page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'));
  const baseline = await saved();
  expect(JSON.parse(baseline)[0].last.releasesComplete).toBe(true);
  api.revision++;
  const releases = 'https://api.github.com/repos/fixture/project/releases?';
  for (const status of [500, 429]) {
    await page.reload();
    await page.route(releases + '**', route =>
      route.fulfill({ status, headers: status === 429 ? { 'retry-after': '60' } : {}, json: {} }), { times: 1 });
    if (!await watch.evaluate(root => root.open)) await watch.locator('summary').first().click();
    // A partial result can render on headers alone. Finish the response before the next reload.
    const [request] = await Promise.all([
      page.waitForEvent('requestfinished', { predicate: req => req.url().startsWith(releases), timeout: 10000 }),
      watch.getByRole('button', { name: `Analyze again ${repo}` }).click()
    ]);
    const response = await request.response();
    expect(response.status()).toBe(status);
    expect(await response.json()).toEqual({});
    await expect(watch.getByRole('status')).toHaveText(`Partial results for ${repo}.`);
    await expect(page.locator('#report')).toBeVisible();
    await expect(watch).toContainText('30-day observation · 3 commits · 2 public releases');
    expect(await saved()).toBe(baseline);
    const notice = watch.locator('.watchlist-retained');
    await expect(notice).toContainText('Partial refresh');
    await expect(notice.locator('time')).toHaveAttribute('datetime', JSON.parse(baseline)[0].last.observedAt);
    await expect(notice).toContainText('UTC');
    await expect(notice).toContainText('weekly summary');
  }
});

test('watchlist identifies a partially collected first observation', async ({ page, diagnostics }) => {
  diagnostics.expectedStatuses = [500];
  await mockGitHub(page, { commitError: 500 });
  await page.goto('./');
  const watch = await add(page);
  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  await expect(watch.getByRole('heading', { name: `${repo} Partial observation`, exact: true })).toBeVisible();
  await expect(watch.getByRole('status')).toHaveText(`Partial results for ${repo}.`);
  await expect(watch).toContainText('30-day observation · Unknown commits · 2 public releases');
  await expect(watch.locator('.watchlist-retained')).toHaveCount(0);
});

test('a partial refresh keeps the saved zero week and Watch selection until the next complete result', async ({ page, diagnostics }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  diagnostics.expectedStatuses = [500];
  const api = await mockGitHub(page, { empty: true, now: base });
  await page.clock.setFixedTime(base);
  await page.goto('./');
  const watch = await add(page);
  const status = watch.getByRole('status');
  const notice = watch.locator('.watchlist-retained');
  const again = watch.getByRole('button', { name: 'Analyze again ' + repo });
  const stored = () => page.evaluate(() => [localStorage.getItem('memediff:watchlist:v1'), localStorage.getItem('memediff:watch-selection:v1')]);
  const download = async () => {
    const event = page.waitForEvent('download');
    await watch.getByRole('button', { name: 'Download weekly summary' }).click();
    const file = await event;
    return readFile(await file.path(), 'utf8');
  };
  await expect(watch).toContainText('Not analyzed yet');
  await watch.locator('#watch input[type=checkbox]').first().check();
  expect(api.requests).toEqual([]);
  await watch.getByRole('button', { name: 'Analyze ' + repo, exact: true }).click();
  await expect(status).toContainText('Analysis complete');
  const before = await stored();
  expect(JSON.parse(before[1])).toEqual([repo]);
  const week = await download();
  expect(week).toContain('1 with confirmed zero activity');
  await page.clock.setFixedTime(base + 1000);
  api.empty = false;
  api.commitError = 500;
  await again.click();
  await expect(notice).toContainText('Partial refresh');
  await expect(notice).toContainText('Nov 30, 2026, 03:05:00 UTC');
  await expect(watch).toContainText('Saved 7-day observation · 0 commits · 0 public releases');
  expect(await download()).toBe(week);
  expect(await stored()).toEqual(before);
  expect(api.requests).toHaveLength(6);
  api.commitError = null;
  await page.clock.setFixedTime(base + 2000);
  await again.click();
  await expect(status).toContainText('Analysis complete');
  await expect(notice).toHaveCount(0);
  await expect(watch).toContainText('Last analyzed Nov 30, 2026, 03:05:02 UTC');
  expect((await stored())[1]).toBe(before[1]);
  expect(api.requests).toHaveLength(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('cancel and timeout retain only the unchanged observation, including when another tab updates it', async ({ page }) => {
  const api = await mockGitHub(page, { now: base });
  await page.clock.setFixedTime(base);
  await page.goto('./');
  const watch = await add(page);
  const again = watch.getByRole('button', { name: 'Analyze again ' + repo });
  await watch.getByRole('button', { name: 'Analyze ' + repo, exact: true }).click();
  await expect(again).toBeEnabled();
  const storageKey = 'memediff:watchlist:v1';
  const saved = await page.evaluate(key => localStorage.getItem(key), storageKey);
  const notice = watch.locator('.watchlist-retained');
  await page.evaluate(() => {
    const original = window.fetch;
    const later = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) => {
      if (ms === 45000) window.expireAnalysis = fn;
      return later(fn, ms, ...args);
    };
    window.attempts = 0;
    window.fetch = (url, options) => {
      if (!String(url).startsWith('https://api.github.com/')) return original(url, options);
      window.attempts++;
      return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
    };
  });
  await again.click();
  await page.locator('#cancel').click();
  await expect(watch.getByRole('status')).toHaveText('Analysis canceled for ' + repo + '.');
  await expect(notice).toContainText('Refresh canceled');
  await expect(notice.locator('time')).toHaveAttribute('datetime', new Date(base).toISOString());
  await again.click();
  await page.evaluate(() => window.expireAnalysis());
  await expect(notice).toContainText('Refresh timed out');
  await expect(page.locator('#status')).toContainText('timed out after 45 seconds');
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved);
  await again.click();
  const other = await page.context().newPage();
  try {
    await other.goto('./');
    await other.evaluate(key => {
      const entries = JSON.parse(localStorage.getItem(key));
      entries[0].last.commits = 42;
      localStorage.setItem(key, JSON.stringify(entries));
    }, storageKey);
    await expect(watch).toContainText('30-day observation · 42 commits');
    await page.locator('#cancel').click();
    await expect(again).toBeEnabled();
    await expect(notice).toHaveCount(0);
    expect(await page.evaluate(() => window.attempts)).toBe(3);
    expect(api.requests).toHaveLength(3);
  } finally {
    await other.close();
  }
});
