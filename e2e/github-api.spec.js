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
  await expect(page.locator('#status')).toContainText('collections could not be confirmed');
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
});
