import { analyze, downloadReport, expect, test } from './helpers.js';
import { formatDate } from '../src/format.js';

const observedAt = Date.parse('2026-12-10T03:12:10.000Z');
const day = 86_400_000;
const hello = 'octocat/hello-world';
const alpha = 'fixture/alpha';
const beta = 'fixture/beta';
const unavailable = 'fixture/unavailable';
const limited = 'fixture/limited';
const held = 'fixture/held';
const iso = (age = 0) => new Date(observedAt - age * day).toISOString();

const repositories = new Map([
  [hello, { branch: 'master', commits: [], releases: [] }],
  [alpha, { branch: 'main', commits: [2, 11], releases: [3] }],
  [beta, { branch: 'main', commits: [1, 9, 20], releases: [5, 25] }],
  [unavailable, { branch: 'main', commitStatus: 500, releases: [] }],
  [limited, { status: 429 }],
  [held, { branch: 'main', commits: [3], releases: [] }]
]);

async function setup(page, info, delayed) {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(observedAt);
  const requests = [];
  await page.route('https://api.github.com/**', async route => {
    const url = new URL(route.request().url());
    requests.push(url);
    const [, , owner, name, collection] = url.pathname.split('/');
    const repo = `${owner}/${name}`;
    const fixture = repositories.get(repo);
    if (!fixture) return route.fulfill({ status: 404, json: {} });
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'x-ratelimit-remaining, retry-after',
      'x-ratelimit-remaining': '50'
    };
    if (repo === held && delayed) {
      delayed.started.resolve();
      await delayed.response.promise;
      await route.fulfill({ headers, json: { full_name: repo, default_branch: fixture.branch, private: false } }).catch(() => {});
      delayed.finished.resolve();
      return;
    }
    if (fixture.status === 429) {
      return route.fulfill({ status: 429,
        headers: { ...headers, 'retry-after': '60', 'x-ratelimit-remaining': '0' }, json: { message: 'Rate limited' } });
    }
    if (collection === 'commits' && fixture.commitStatus) return route.fulfill({ status: fixture.commitStatus, headers, json: {} });
    if (collection === 'commits') return route.fulfill({ headers, json: fixture.commits.map((age, index) => ({
      sha: String(index + 1).repeat(40), author: { login: `developer-${index}` },
      commit: { committer: { date: iso(age) }, message: 'Observed commit' }
    })) });
    if (collection === 'releases') return route.fulfill({ headers, json: fixture.releases.map((age, index) => ({
      id: index + 1, name: 'Observed release', published_at: iso(age),
      html_url: `https://github.com/${repo}/releases/tag/v${index + 1}`
    })) });
    return route.fulfill({ headers, json: { full_name: repo, default_branch: fixture.branch, private: false } });
  });
  await page.goto('./');
  return requests;
}

const displayedState = (page, state, repo) => expect(page.locator('#report-result-status')).toHaveText(`${state} result — ${repo}`);

test('invalid input preserves a confirmed zero report, its evidence, and report-specific sharing and exports', async ({ page }, info) => {
  const requests = await setup(page, info);
  await analyze(page, 'octocat/Hello-World');
  await displayedState(page, 'Current', hello);
  await expect(page.locator('#metrics strong')).toHaveText(['0', '0', '0']);
  await expect(page.locator('#report-meta')).toContainText('master');
  await expect(page.locator('#report-meta')).toContainText(formatDate(observedAt));
  await expect(page.locator('#report-window')).toHaveText(`Report display period: 30 days · ${formatDate(iso(30))} → ${formatDate(observedAt)}`);
  await expect(page.locator('#report-coverage-summary')).toContainText(/complete/i);
  await expect(page.locator('#report-title a')).toHaveAttribute('href', `https://github.com/${hello}`);
  const originalEvidence = await page.locator('#sources a').evaluateAll(links => links.map(link => link.href));
  expect(originalEvidence).toHaveLength(3);

  await page.locator('#repo').fill('invalid repository');
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toHaveClass('error');
  await expect(page.locator('#status')).toContainText('owner/repo');
  const previous = page.getByRole('link', { name: 'View previous result' });
  await expect(previous).toBeVisible();
  await previous.press('Enter');
  await expect(page.locator('#report-title')).toBeFocused();
  await displayedState(page, 'Previous', hello);
  await expect(page.locator('#report-result-note')).toHaveText('The new input is invalid. Your last successful report is preserved.');
  await expect(page.locator('#metrics strong')).toHaveText(['0', '0', '0']);
  expect(await page.locator('#sources a').evaluateAll(links => links.map(link => link.href))).toEqual(originalEvidence);
  expect(requests).toHaveLength(3);

  await expect(page.locator('#report-share-target')).toHaveText(`Share repository link — ${hello}`);
  await expect(page.locator('#report-export-target')).toHaveText(`Export this report — ${hello}`);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async value => { window.lastFeedbackCopy = value; }
    } });
  });
  const share = page.locator('#share-current');
  await share.focus();
  await expect(share).toBeFocused();
  await share.press('Enter');
  await expect(page.locator('#report-share-status')).toHaveText('Repository link copied.');
  const sharedLink = new URL(await page.evaluate(() => window.lastFeedbackCopy));
  expect(sharedLink.origin + sharedLink.pathname).toBe('https://dnfl1999.github.io/memediff/');
  expect([...sharedLink.searchParams]).toEqual([['repo', hello]]);
  await expect(page.locator('#repo')).toHaveValue('invalid repository');

  await page.locator('#repo-share summary').click();
  await page.locator('#copy-repo-link').click();
  await expect(page.locator('#repo-share-status')).toContainText('owner/repo');
  await expect(page.locator('#repo-share-fallback')).toBeHidden();
  expect(await page.evaluate(() => window.lastFeedbackCopy)).toBe(sharedLink.href);

  await page.locator('[data-days="7"]').click();
  const json = await downloadReport(page, 'json', info);
  expect(json).toMatchObject({ schema: 1, repo: hello, fetchedAt: iso(), since: iso(30),
    selectedDays: 7, branch: 'master', evidence: originalEvidence, coverage: { commits: true, releases: true } });
  expect(json.metrics['7']).toMatchObject({ commits: 0, releases: 0, contributors: 0 });
  await page.evaluate(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    window.feedbackReceiptText = [];
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (this.canvas.width === 1400) window.feedbackReceiptText.push(value);
      return fillText.call(this, value, ...args);
    };
  });
  const png = await downloadReport(page, 'png', info);
  expect(png.path).toMatch(/memediff-octocat-hello-world-2026-12-10\.png$/);
  const receipt = await page.evaluate(() => window.feedbackReceiptText);
  const receiptTime = value => value.replace('T', ' ').replace('.000Z', 'Z');
  expect(receipt).toEqual(expect.arrayContaining([json.repo, `Observed at: ${json.fetchedAt}`,
    `UTC window: ${receiptTime(iso(7))} → ${receiptTime(json.fetchedAt)} | ${json.selectedDays} rolling days`,
    `https://github.com/${json.repo}`, 'Commits: complete | Releases: complete | Unlinked-author commits: 0']));
  expect(receipt).not.toContain('invalid repository');
  await displayedState(page, 'Previous', hello);
  await expect(page.locator('#status')).toHaveClass('error');
  expect(requests).toHaveLength(3);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('#native-report-share')).toBeVisible();
  await page.locator('#report-result-status').evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const screenshot = info.outputPath('after-previous-result.png');
  await page.screenshot({ path: screenshot });
  await info.attach('after-previous-result', { path: screenshot, contentType: 'image/png' });

  await page.goto(`./${sharedLink.search}`);
  await expect(page.locator('#repo')).toHaveValue(hello);
  await expect(page.locator('#repo-share-prefill')).toContainText('Shared repository loaded');
  await expect(page.locator('#report')).toBeHidden();
  expect(requests).toHaveLength(3);
});

test('editing valid input shows its pending state and a successful analysis replaces the previous report', async ({ page }, info) => {
  const requests = await setup(page, info);
  await analyze(page, hello);
  await page.locator('#repo').fill(alpha);
  await displayedState(page, 'Previous', hello);
  await expect(page.locator('#report-result-note')).toContainText('Select Analyze GitHub to analyze the new input.');
  await expect(page.locator('#report-title')).toHaveText(hello);
  expect(requests).toHaveLength(3);

  await page.locator('#analyze').click();
  await displayedState(page, 'Current', alpha);
  await expect(page.locator('#view-previous-report')).toBeHidden();
  await expect(page.locator('#report-result-note')).toBeEmpty();
  await expect(page.locator('#report-title')).toBeFocused();
  await expect(page.locator('#metrics strong')).toHaveText(['2', '1', '2']);
  await expect(page.locator('#report-share-target')).toHaveText(`Share repository link — ${alpha}`);
  expect(requests).toHaveLength(6);
});

test('a failed collection or rate limit keeps the previous successful report without retrying', async ({ page, diagnostics }, info) => {
  diagnostics.expectedStatuses = [500, 429];
  const requests = await setup(page, info);
  await analyze(page, hello);

  await page.locator('#repo').fill(unavailable);
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toHaveClass('error');
  await expect(page.locator('#status')).toContainText(/failed|could not be confirmed|500/i);
  await displayedState(page, 'Previous', hello);
  await expect(page.locator('#report-result-note')).toContainText('Your last successful report is preserved.');
  await expect(page.locator('#metrics strong')).toHaveText(['0', '0', '0']);
  expect(requests.slice(3).map(url => url.pathname)).toEqual([
    `/repos/${unavailable}`, `/repos/${unavailable}/commits`, `/repos/${unavailable}/releases`
  ]);

  await page.locator('#repo').fill(limited);
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText(/rate limit.*429/i);
  await displayedState(page, 'Previous', hello);
  await expect(page.locator('#report-result-note')).toContainText('Your last successful report is preserved.');
  await expect(page.locator('#report-share-target')).toHaveText(`Share repository link — ${hello}`);
  await expect(page.locator('#analyze')).toBeEnabled();
  await page.locator('#analyze').click();
  await expect(page.locator('#status')).toContainText('Retry after 60 seconds');
  await expect(page.locator('#analyze')).toBeEnabled();
  expect(requests.slice(6).map(url => url.pathname)).toEqual([`/repos/${limited}`]);
});

test('a delayed canceled response cannot replace a later successful report', async ({ page, diagnostics }, info) => {
  diagnostics.allowApiAbort = true;
  const delayed = { started: Promise.withResolvers(), response: Promise.withResolvers(), finished: Promise.withResolvers() };
  const requests = await setup(page, info, delayed);
  await analyze(page, hello);
  try {
    await page.locator('#repo').fill(held);
    await page.locator('#analyze').click();
    await delayed.started.promise;
    await displayedState(page, 'Previous', hello);
    await expect(page.locator('#report-result-note')).toContainText('A new analysis is running.');
    await page.locator('#cancel').click();
    await expect(page.locator('#status')).toContainText('canceled');
    await displayedState(page, 'Previous', hello);
    await expect(page.locator('#analyze')).toBeEnabled();
    await analyze(page, beta);
    await displayedState(page, 'Current', beta);
  } finally {
    delayed.response.resolve();
  }
  await delayed.finished.promise;
  await displayedState(page, 'Current', beta);
  await expect(page.locator('#report-title')).toHaveText(beta);
  expect(requests.filter(url => url.pathname.startsWith(`/repos/${held}`)).map(url => url.pathname)).toEqual([`/repos/${held}`]);
});

test('report and comparison periods show independent UTC windows and recompute counts from cached observations', async ({ page }, info) => {
  const requests = await setup(page, info);
  await analyze(page, alpha);
  await expect(page.locator('#metrics strong')).toHaveText(['2', '1', '2']);
  const reportPeriod = page.getByRole('group', { name: 'Report display period' });
  await reportPeriod.getByRole('button', { name: '7 days' }).click();
  await expect(page.locator('#report-window')).toHaveText(`Report display period: 7 days · ${formatDate(iso(7))} → ${formatDate(observedAt)}`);
  await expect(page.locator('#metrics strong')).toHaveText(['1', '1', '1']);
  expect(requests).toHaveLength(3);

  const panel = page.locator('#compare-projects');
  await panel.locator('summary').first().click();
  const select = panel.getByLabel('Project comparison period');
  await expect(select).toHaveValue('30');
  await panel.getByLabel('GitHub repository A').fill(alpha);
  await panel.getByLabel('GitHub repository B').fill(beta);
  await panel.getByRole('button', { name: 'Compare projects' }).click();
  await expect(panel.locator('.period-range')).toContainText('Applied project comparison period: 30 days');
  await expect(panel.locator('.period-range')).toContainText(iso(30));
  await expect(panel.locator('.period-range')).toContainText(iso());
  const betaCard = panel.getByRole('article', { name: `${beta} comparison` });
  await expect(betaCard.locator('dd')).toHaveText(['3', '2', '3', '0.1 commits/day']);
  await expect(page.locator('#metrics strong')).toHaveText(['1', '1', '1']);
  expect(requests).toHaveLength(9);

  await select.selectOption('7');
  await expect(panel.locator('.period-range')).toContainText('Applied project comparison period: 7 days');
  await expect(panel.locator('.period-range')).toContainText(iso(7));
  await expect(betaCard.locator('dd')).toHaveText(['1', '1', '1', '0.143 commits/day']);
  await reportPeriod.getByRole('button', { name: '30 days' }).click();
  await expect(select).toHaveValue('7');
  await expect(page.locator('#report-window')).toContainText('Report display period: 30 days');
  await expect(page.locator('#metrics strong')).toHaveText(['2', '1', '2']);
  expect(requests).toHaveLength(9);
});
