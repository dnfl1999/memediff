import { test, expect } from './helpers.js';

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

test('watchlist persists locally, refreshes on explicit clicks and shows changes since the last observation', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  let now = base;
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    if (path.endsWith('/commits')) return route.fulfill({ json: [{ sha: 'a'.repeat(40), commit: { committer: { date: new Date(now - 1).toISOString() } } }] });
    if (path.endsWith('/releases')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { full_name: repo, default_branch: 'main', private: false } });
  });
  await page.clock.setFixedTime(base);
  await page.goto('./?repo=another%2Frepo');
  await page.evaluate(() => localStorage.setItem('memediff:v1:baseline', 'untouched'));
  const watch = await add(page);
  await expect(watch.getByRole('status')).toHaveText(`Added ${repo}.`);
  expect(requests).toEqual([]);

  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  await expect(watch).toContainText('30-day observation · 1 commit · 0 public releases');
  await expect(page.locator('#report-title')).toBeFocused();
  const firstCalls = requests.length;
  expect(firstCalls).toBeGreaterThan(0);
  await page.reload();
  await watch.locator('summary').click();
  await expect(watch).toContainText('Last analyzed');
  expect(requests).toHaveLength(firstCalls);

  now += day;
  await page.clock.setFixedTime(now);
  await watch.getByRole('button', { name: `Analyze again ${repo}` }).click();
  await expect(watch.locator('.watchlist-change')).toContainText('1 commit · 0 public releases');
  expect(requests.length).toBeGreaterThan(firstCalls);
  await watch.getByRole('button', { name: `Remove ${repo}` }).click();
  await expect(watch).toContainText('Your watchlist is empty.');
  expect(await page.evaluate(() => localStorage.getItem('memediff:v1:baseline'))).toBe('untouched');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('watchlist keeps its last observation when analysis fails', async ({ page, diagnostics }) => {
  let fail = false;
  diagnostics.expectedStatuses = [500];
  await page.route('https://api.github.com/**', route => {
    if (fail) return route.fulfill({ status: 500, json: {} });
    if (new URL(route.request().url()).pathname.endsWith(`/${repo}`)) {
      return route.fulfill({ json: { full_name: repo, default_branch: 'main', private: false } });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto('./');
  const watch = await add(page);
  await watch.getByRole('button', { name: `Analyze ${repo}`, exact: true }).click();
  await expect(watch).toContainText('Last analyzed');
  const before = await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'));
  fail = true;
  await watch.getByRole('button', { name: `Analyze again ${repo}` }).click();
  await expect(watch.getByRole('status')).toContainText('Analysis did not complete');
  expect(await page.evaluate(() => localStorage.getItem('memediff:watchlist:v1'))).toBe(before);
  await expect(watch).toContainText('Last analyzed');
});
