import { test, expect, mockGitHub, openAdvanced, trackIsolation } from './helpers.js';

test('first screen offers direct analysis and recorded samples open without requests', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./');
  const hero = page.locator('.hero');
  await expect(hero.getByRole('heading')).toHaveText('See what changed on GitHub');
  const repoInput = hero.getByRole('textbox', { name: 'Public GitHub repository' });
  await expect(repoInput).toBeInViewport({ ratio: 1 });
  await expect(hero.getByRole('button', { name: 'Analyze GitHub', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(hero.locator('#repository-search > summary')).toBeInViewport({ ratio: 1 });
  await expect(hero.getByRole('link', { name: 'Try Sample Report' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#advanced')).not.toHaveAttribute('open');
  await expect(page.locator('#saved-tools')).not.toHaveAttribute('open');
  await expect(page.getByRole('link', { name: 'Give feedback' })).toHaveAttribute('href', 'https://github.com/dnfl1999/memediff/issues/new?template=feedback.md');
  await expect(page.getByRole('link', { name: 'Give feedback' })).toHaveAccessibleDescription(/GitHub feedback is public/);
  await openAdvanced(page);
  const token = page.locator('#token');
  await token.fill('11111111111111111111111111111111');
  await page.locator('#advanced > summary').click();
  const check = await trackIsolation(page);
  await page.context().setOffline(true);
  await hero.getByRole('link', { name: 'Try Sample Report' }).press('Enter');
  await expect(page).toHaveURL(/#samples$/);
  const samples = page.getByRole('region', { name: 'Sample reports' });
  await expect(samples).toContainText('Recorded 30-day GitHub observations');
  await expect(samples.getByRole('article')).toHaveCount(3);
  await expect(samples.getByRole('article', { name: 'vitejs/vite' })).toContainText('14+ releases');
  await expect(samples.getByRole('article', { name: 'octocat/Hello-World' })).toContainText('0 commits');
  await expect(samples.getByRole('article', { name: 'dnfl1999/memediff' })).toContainText('6 commits in the first 15 days and 49 in the next 15');
  await expect(samples.getByRole('link', { name: 'Download JSON' })).toHaveCount(3);
  await expect(samples.getByRole('link', { name: 'View PNG' })).toHaveCount(3);
  const sampleLinks = samples.getByRole('link', { name: 'Use this repository' });
  await expect(sampleLinks).toHaveCount(3);
  for (const [index, repository] of ['vitejs/vite', 'octocat/hello-world', 'dnfl1999/memediff'].entries()) {
    await expect(sampleLinks.nth(index)).toHaveAttribute('href', `./?repo=${encodeURIComponent(repository)}#query`);
  }
  await sampleLinks.first().press('Enter');
  await expect(page).toHaveURL(/#samples$/);
  await expect(repoInput).toHaveValue('vitejs/vite');
  await expect(token).toHaveValue('');
  await expect(repoInput).toBeFocused();
  await expect(page.locator('#repo-share-prefill')).toContainText('Sample repository loaded.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('#report')).toBeHidden();
  await info.attach('onboarding-proof', { contentType: 'application/json', body: JSON.stringify({
    project: info.project.name, viewport: page.viewportSize(), firstScreenDirect: true, offlineSamples: 3, ...await check()
  }) });
});

test('report introduction opens the existing evidence sample without external requests', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./');
  const origin = new URL(page.url()).origin;
  const externalRequests = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== origin) externalRequests.push(request.url());
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());

  await expect(page.getByRole('link', { name: 'Explore the Development Intelligence Report' }))
    .toHaveAttribute('href', './reports/index.html');
  await page.goto('./reports/index.html');
  await expect(page).toHaveURL(/\/reports\/index\.html$/);
  await expect(page.getByRole('heading', { name: 'MemeDiff Development Intelligence Report' })).toBeVisible();
  const reportUrl = 'https://dnfl1999.github.io/memediff/reports/index.html';
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', reportUrl);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', reportUrl);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title());
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content',
    'https://dnfl1999.github.io/memediff/assets/social-preview.png');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  await expect(page.getByRole('link', { name: 'Try the analyzer with Vite' })).toHaveAttribute('href', '../?repo=vitejs%2Fvite#query');
  await expect(page.getByRole('heading', { name: 'Report format feedback' })).toBeVisible();
  const reportFeedback = page.getByRole('link', { name: 'Give report feedback on GitHub' });
  await expect(reportFeedback).toHaveAccessibleDescription(/message publicly/);
  await expect(reportFeedback).toHaveAttribute('href', 'https://github.com/dnfl1999/memediff/issues/new?template=report-feedback.yml');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('link', { name: 'Read the sample report' }).click();
  await expect(page).toHaveURL(/\/reports\/sample\.html$/);
  await expect(page.getByRole('heading', { name: 'Executive summary' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'MemeDiff’s free analysis' }))
    .toHaveAttribute('href', 'https://dnfl1999.github.io/memediff/#query');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack();
  await page.getByRole('link', { name: 'Try the analyzer with Vite' }).click();
  await page.waitForLoadState('load');
  await expect(page.getByRole('textbox', { name: 'Public GitHub repository' })).toHaveValue('vitejs/vite');
  await expect(page.locator('#report')).toBeHidden();
  expect(externalRequests).toEqual([]);
});

test('explicit Live GitHub Demo never queries Forks or market data', async ({ page }) => {
  const github = await mockGitHub(page);
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('./');
  expect(github.requests).toEqual([]);
  const demo = page.getByRole('button', { name: 'Live GitHub Demo', exact: true });
  await demo.press('Enter');
  await expect(page.locator('#repo')).toHaveValue('dnfl1999/memediff');
  await expect(page.locator('#report-title')).toHaveText('fixture/project');
  await expect(page.locator('#report-title')).toBeFocused();
  await expect(page.locator('#token-result')).toBeHidden();
  expect(github.requests.some(url => new URL(url).pathname === '/repos/dnfl1999/memediff')).toBe(true);
  expect(requests.filter(url => url.includes('forks-index') || url.includes('dexscreener.com'))).toEqual([]);
});

test('GitHub demo keeps an honest rate-limit message and a recorded fallback', async ({ page, diagnostics }) => {
  diagnostics.expectedStatuses = [403];
  const github = await mockGitHub(page, { error: 403 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Live GitHub Demo', exact: true }).click();
  await expect(page.locator('#status')).toContainText('GitHub API rate limit or access denied (403)');
  await expect(page.locator('#report')).toBeHidden();
  await page.getByRole('link', { name: 'open a recorded sample' }).click();
  await expect(page).toHaveURL(/#samples$/);
  const samples = page.getByRole('region', { name: 'Sample reports' });
  await expect(samples).toBeVisible();
  const priorRequests = github.requests.slice();
  await samples.getByRole('article', { name: 'vitejs/vite' }).getByRole('link', { name: 'Use this repository' }).click();
  await expect(page.locator('#repo')).toHaveValue('vitejs/vite');
  const analyze = page.getByRole('button', { name: 'Analyze GitHub', exact: true });
  await analyze.click();
  await expect(analyze).toBeEnabled();
  await expect(page.locator('#status')).toContainText('GitHub API rate limit or access denied (403)');
  expect(github.requests).toEqual(priorRequests);
});
