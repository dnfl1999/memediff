import {test, expect, analyze, mockGitHub} from './helpers.js';

test('repeated direct analysis reuses metadata but fetches a new observation', async ({page}) => {
  const api = await mockGitHub(page);
  await page.goto('./');
  await analyze(page);
  api.revision = 1;
  await analyze(page);
  const paths = api.requests.map(input => new URL(input).pathname);
  expect(paths.filter(path => path === '/repos/fixture/project')).toHaveLength(1);
  expect(paths.filter(path => path.endsWith('/commits'))).toHaveLength(2);
  expect(paths.filter(path => path.endsWith('/releases'))).toHaveLength(2);
  await expect(page.locator('#warnings')).toContainText('Repository metadata was reused');
  await expect(page.locator('#metrics .metric').first().locator('strong')).toHaveText('4');
  await page.getByText('Original API evidence and collection scope', { exact: true }).click();
  await expect(page.locator('#coverage')).toBeVisible();
  await expect(page.locator('#coverage')).toContainText('Collected 1 commit page.');
  await expect(page.locator('#coverage')).toContainText('Collected 1 release page.');
});

test('a confirmed zero quota offers samples and an exact UTC retry time without more requests', async ({page}) => {
  const at = Date.parse('2026-11-30T03:15:00Z');
  await page.clock.setFixedTime(at);
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({
      headers: {'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((at + 60_000) / 1000),
        'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-reset'},
      json: {full_name: 'fixture/project', default_branch: 'main', private: false}
    });
  });
  await page.goto('./');
  await analyze(page);
  expect(requests).toEqual(['/repos/fixture/project']);
  await expect(page.locator('#warnings')).toContainText('03:16:00 UTC');
  await expect(page.locator('#activity-rate')).toContainText('Unknown');
  await expect(page.locator('#chart-coverage')).toBeVisible();
  await expect(page.locator('#chart')).toHaveAttribute('aria-label', /2026-11-30: Unknown/);
  await page.getByText('Activity by UTC date', { exact: true }).click();
  const latest = page.locator('#activity-calendar-days').getByRole('row').filter({ hasText: '2026-11-30' });
  await expect(latest.getByRole('cell', { name: 'Unknown', exact: true })).toHaveCount(2);
  await expect(page.locator('#status')).toContainText('collections could not be confirmed');
  await expect(page.locator('#status')).toHaveAttribute('data-query-state', 'limited');
  await page.locator('#warnings').getByRole('link', {name: 'Open a recorded sample'}).click();
  await expect(page).toHaveURL(/#samples$/);
  expect(requests).toHaveLength(1);
});

test('completed empty days remain zero and need no missing-coverage legend', async ({ page }) => {
  await page.route('https://api.github.com/**', route => route.fulfill({ json:
    new URL(route.request().url()).pathname === '/repos/fixture/project'
      ? { full_name: 'fixture/project', default_branch: 'main', private: false }
      : [] }));
  await page.goto('./');
  await analyze(page);
  await expect(page.locator('#chart')).toHaveAttribute('aria-label', /0 commits/);
  await expect(page.locator('#chart .bar-unknown')).toHaveCount(0);
  await expect(page.locator('#chart-coverage')).toBeHidden();
  await page.getByText('Activity by UTC date', { exact: true }).click();
  const firstRow = page.locator('#activity-calendar-days tr').first();
  await expect(firstRow.getByRole('cell', { name: '0', exact: true })).toHaveCount(2);
});

test('incomplete releases show a lower bound and leave confirmed commit zeros visible', async ({ page }) => {
  const now = '2026-11-30T03:15:00.000Z';
  await page.clock.setFixedTime(Date.parse(now));
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/releases')) {
      return route.fulfill({ json: [
        { id: 1, name: 'Fixture release', published_at: now, html_url: 'https://github.com/fixture/project/releases/tag/v1' },
        { id: 2, published_at: 'invalid' }
      ] });
    }
    return route.fulfill({ json: path.endsWith('/commits')
      ? [] : { full_name: 'fixture/project', default_branch: 'main', private: false } });
  });
  await page.goto('./');
  await analyze(page);
  await page.getByText('Activity by UTC date', { exact: true }).click();
  const rows = page.locator('#activity-calendar-days').getByRole('row');
  await expect(rows.filter({ hasText: '2026-11-30' }).getByRole('cell').nth(1)).toContainText('1+');
  const earlier = rows.filter({ hasText: '2026-11-29' });
  await expect(earlier.getByRole('cell', { name: '0', exact: true })).toBeVisible();
  await expect(earlier.getByRole('cell', { name: 'Unknown', exact: true })).toBeVisible();
});

test('activity dates expose original evidence on narrow screens and preserve the applied period comparison', async ({ page, isMobile }) => {
  const now = Date.parse('2026-11-30T03:15:00Z');
  if (isMobile) await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(now);
  const api = await mockGitHub(page, { now });
  await page.goto('./');
  await analyze(page);
  const requestCount = api.requests.length;
  await page.getByText('Activity by UTC date', { exact: true }).click();
  const calendar = page.getByRole('table', { name: 'Activity by UTC date' });
  await expect(calendar.getByRole('rowheader')).toHaveCount(31);
  await expect(calendar.getByRole('link', { name: 'View commit for 2026-11-28' }))
    .toHaveAttribute('href', `https://github.com/fixture/project/commit/${'a'.repeat(40)}`);
  await expect(calendar.getByRole('link', { name: 'View release for 2026-11-29' }))
    .toHaveAttribute('href', 'https://github.com/fixture/project/releases/tag/v1');
  expect(await calendar.evaluate(table => table.scrollWidth <= table.parentElement.clientWidth + 1)).toBe(true);
  const comparison = page.getByRole('region', { name: 'Compare Two Periods' });
  await comparison.getByRole('button', { name: 'Compare periods', exact: true }).click();
  await expect(comparison.getByRole('status')).toHaveText('Period comparison updated.');
  const periodB = comparison.getByRole('article', { name: 'Period B evidence' });
  const applied = await periodB.innerText();
  await page.getByRole('button', { name: '7 days', exact: true }).click();
  await expect(calendar.getByRole('rowheader')).toHaveCount(8);
  await expect(calendar.getByRole('rowheader', { name: '2026-11-10' })).toHaveCount(0);
  await expect(periodB).toHaveText(applied, { useInnerText: true });
  await expect(comparison.getByRole('button', { name: 'Export Comparison JSON' })).toBeEnabled();
  expect(api.requests).toHaveLength(requestCount);
});
