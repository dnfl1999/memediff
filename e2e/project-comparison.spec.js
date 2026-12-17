import {test, expect, downloadReport} from './helpers.js';

const now = Date.parse('2026-11-30T03:15:00.375Z');
const day = 86_400_000;
const date = age => new Date(now - age * day).toISOString();

async function setup(page, unavailable) {
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    const url = new URL(route.request().url());
    const name = url.pathname.split('/')[3];
    const repo = 'fixture/' + name;
    requests.push(url);
    if (name === unavailable) return route.fulfill({status: 404, json: {}});
    if (url.pathname.endsWith('/commits')) {
      const ages = name === 'alpha' ? [1] : [1, 4, 8];
      const symbols = ['a', 'b', 'c'];
      return route.fulfill({json: ages.map((age, index) => ({
        sha: symbols[index].repeat(40), commit: {committer: {date: date(age)}, message: 'Observed commit'},
        author: {login: 'developer-' + index}
      }))});
    }
    if (url.pathname.endsWith('/releases')) {
      return route.fulfill({json: [{id: 1, name: 'Observed release', published_at: date(3),
        html_url: 'https://github.com/' + repo + '/releases/tag/v1', prerelease: false}]});
    }
    return route.fulfill({json: {full_name: repo, default_branch: 'main', private: false}});
  });
  await page.clock.setFixedTime(now);
  await page.goto('./');
  const panel = page.locator('#compare-projects');
  await panel.locator('summary').first().click();
  return {panel, requests};
}

test('two projects share one exact window and open existing reports and exports without more requests', async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width: 360, height: 800});
  const {panel, requests} = await setup(page);
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('https://github.com/fixture/beta');
  expect(requests).toEqual([]);
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  await expect(panel.getByRole('status')).toHaveText('Project comparison ready.');
  const dates = requests.filter(url => url.pathname.endsWith('/commits'));
  expect(dates).toHaveLength(2);
  expect(dates[0].searchParams.get('since')).toBe(dates[1].searchParams.get('since'));
  expect(dates[0].searchParams.get('until')).toBe(dates[1].searchParams.get('until'));
  await expect(panel.locator('.period-range')).toContainText('2026-11-30T03:15:00.375Z');
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  await expect(beta.locator('dd')).toHaveText(['3', '1', '3', '0.1 commits/day']);
  const afterFetch = requests.length;
  await panel.getByLabel('Project comparison period').selectOption('7');
  await expect(beta.locator('dd')).toHaveText(['2', '1', '2', '0.286 commits/day']);
  await beta.getByText('Original GitHub evidence').click();
  await expect(beta.locator('.source-list a').first()).toHaveAttribute('href', 'https://github.com/fixture/beta/commit/' + 'a'.repeat(40));
  await beta.getByRole('button', {name: 'Open report and exports'}).click();
  await expect(page.locator('#report-title')).toHaveText('fixture/beta');
  await expect(page.locator('#status')).toHaveAttribute('data-query-state', 'current');
  await expect(page.locator('#report-title')).toBeFocused();
  expect(await downloadReport(page, 'json', info)).toMatchObject({schema: 1, repo: 'fixture/beta', selectedDays: 7});
  await downloadReport(page, 'png', info);
  expect(requests).toHaveLength(afterFetch);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('equal inputs are rejected and missing projects remain unknown beside available evidence', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [404];
  const {panel, requests} = await setup(page, 'missing');
  await panel.getByLabel('GitHub repository A').fill('Fixture/Alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/alpha');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  await expect(panel.getByRole('status')).toContainText('two different GitHub repositories');
  expect(requests).toEqual([]);
  await panel.getByLabel('GitHub repository B').fill('fixture/missing');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  await expect(panel.getByRole('article', {name: 'fixture/alpha comparison'}).locator('dd').first()).toHaveText('1');
  await expect(panel.getByRole('article', {name: 'fixture/missing comparison'})).toContainText('Unknown');
  await expect(page.locator('#analyze')).toBeEnabled();
});

for (const { status, reason } of [{ status: 429, reason: 'rate-limited' }, { status: 500, reason: 'interrupted' }]) {
  test(`an earlier Watchlist observation survives a ${reason} comparison`, async ({page, diagnostics}) => {
    diagnostics.expectedStatuses = [status];
    const {panel, requests} = await setup(page);
    const watch = page.locator('#watchlist');
    await watch.locator('summary').click();
    await watch.getByRole('textbox', {name: 'GitHub repository to watch'}).fill('fixture/alpha');
    await watch.getByRole('button', {name: 'Add repository'}).click();
    await watch.getByRole('button', {name: 'Analyze fixture/alpha', exact: true}).click();
    await expect(watch).toContainText('30-day observation · 1 commit · 1 public release');
    const key = 'memediff:watchlist:v1';
    const before = await page.evaluate(key => localStorage.getItem(key), key);
    const collected = requests.length;
    await page.clock.setFixedTime(now + day);
    await page.route(/\/repos\/fixture\/alpha\/releases\?/, route => {
      requests.push(new URL(route.request().url()));
      return route.fulfill({ status, headers: status === 429 ? { 'Retry-After': '60' } : {}, json: {} });
    });
    await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
    await panel.getByLabel('GitHub repository B').fill('fixture/beta');
    await panel.getByRole('button', {name: 'Compare projects'}).click();
    await expect(panel.getByRole('article', {name: 'fixture/alpha comparison'}).locator('dd').nth(1)).toHaveText('Unknown');
    const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
    if (status === 429) await expect(beta).toContainText('Unknown');
    else await expect(beta.locator('dd').first()).toHaveText('3');
    const after = await page.evaluate(key => navigator.locks.request(key, () => localStorage.getItem(key)), key);
    expect(after).toBe(before);
    const expected = ['/repos/fixture/alpha', '/repos/fixture/alpha/commits', '/repos/fixture/alpha/releases'];
    if (status === 500) expected.push('/repos/fixture/beta', '/repos/fixture/beta/commits', '/repos/fixture/beta/releases');
    expect(requests.slice(collected).map(url => url.pathname)).toEqual(expected);
  });
}

test('a shared comparison restores projects and period before any GitHub request', async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width: 360, height: 800});
  const {panel, requests} = await setup(page);
  await panel.getByLabel('GitHub repository A').fill('https://github.com/Fixture/Alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByLabel('Project comparison period').selectOption('7');
  await panel.getByText('Share comparison link', {exact: true}).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable: true, value: undefined}));
  await panel.getByRole('button', {name: 'Copy comparison link'}).click();
  const field = panel.getByRole('textbox', {name: 'Comparison link', exact: true});
  await expect(field).toHaveValue('https://dnfl1999.github.io/memediff/?compare=fixture%2Falpha&compare=fixture%2Fbeta&days=7#compare-projects');
  await expect(field).toBeFocused();
  const url = new URL(await field.inputValue());
  await panel.getByLabel('Project comparison period').selectOption('30');
  await expect(field).toBeHidden();
  expect(requests).toEqual([]);

  await page.goto(`./${url.search}${url.hash}`);
  await expect(panel.getByLabel('GitHub repository A')).toHaveValue('fixture/alpha');
  await expect(panel.getByLabel('GitHub repository B')).toHaveValue('fixture/beta');
  await expect(panel.getByLabel('Project comparison period')).toHaveValue('7');
  await expect(panel.locator('#project-status')).toContainText('Shared comparison loaded');
  await expect(panel.locator('#project-results')).toBeHidden();
  expect(requests).toEqual([]);
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  await expect(panel.locator('#project-status')).toHaveText('Project comparison ready.');
  expect(requests.filter(request => request.pathname.endsWith('/commits'))).toHaveLength(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a failed release collection identifies the partial project without hiding observed commits', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [500];
  const {panel, requests} = await setup(page);
  await page.route(/\/repos\/fixture\/alpha\/releases\?/, route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({status: 500, json: {}});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const status = panel.getByRole('status');
  await expect(status).toContainText('fixture/alpha: Partial collection. Incomplete: public releases.');
  await expect(status).not.toContainText('fixture/beta');
  const alpha = panel.getByRole('article', {name: 'fixture/alpha comparison'});
  await expect(alpha.locator('.warning')).toContainText('Incomplete: public releases.');
  await expect(alpha.locator('dd').first()).toHaveText('1');
  await expect(alpha.locator('dd').nth(1)).toHaveText('Unknown');
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  await expect(beta.locator('.warning')).toHaveCount(0);
  await expect(beta.locator('dd')).toHaveText(['3', '1', '3', '0.1 commits/day']);
  await panel.getByLabel('Project comparison period').selectOption('7');
  await expect(alpha.locator('dd').nth(1)).toHaveText('Unknown');
  await expect(alpha.locator('.warning')).toContainText('Incomplete: public releases.');
  expect(requests.map(url => url.pathname)).toEqual([
    '/repos/fixture/alpha', '/repos/fixture/alpha/commits', '/repos/fixture/alpha/releases',
    '/repos/fixture/beta', '/repos/fixture/beta/commits', '/repos/fixture/beta/releases'
  ]);
});

test('a rate limit on the second release collection remains visible beside the partial report', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [429];
  const {panel, requests} = await setup(page);
  await page.route(/\/repos\/fixture\/beta\/releases\?/, route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({status: 429, headers: {'Retry-After': '60'}, json: {}});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const status = panel.getByRole('status');
  await expect(status).toContainText('fixture/beta: Partial collection. Incomplete: public releases.');
  await expect(status).toContainText(/rate limit|429/i);
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  await expect(beta.locator('.warning')).toContainText(/rate limit|429/i);
  await expect(beta.locator('dd').first()).toHaveText('3');
  await expect(beta.locator('dd').nth(1)).toHaveText('Unknown');
  await expect(panel.getByRole('article', {name: 'fixture/alpha comparison'}).locator('dd').nth(1)).toHaveText('1');
  expect(requests.map(url => url.pathname)).toEqual([
    '/repos/fixture/alpha', '/repos/fixture/alpha/commits', '/repos/fixture/alpha/releases',
    '/repos/fixture/beta', '/repos/fixture/beta/commits', '/repos/fixture/beta/releases'
  ]);
});

test('a first-project rate limit explains why the second report is unavailable and stops requests', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [429];
  const {panel, requests} = await setup(page);
  await page.route(/\/repos\/fixture\/alpha\/releases\?/, route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({status: 429, headers: {'Retry-After': '60'}, json: {}});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const status = panel.getByRole('status');
  await expect(status).toContainText('fixture/alpha: Partial collection. Incomplete: public releases.');
  await expect(status).toContainText('fixture/beta: Report unavailable.');
  await expect(status).toContainText(/rate limit|429/i);
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  await expect(beta.locator('.warning')).toContainText('Unknown · Report unavailable.');
  await expect(beta.locator('dd')).toHaveCount(0);
  await expect(panel.getByRole('button', {name: 'Compare projects'})).toBeEnabled();
  expect(requests.map(url => url.pathname)).toEqual([
    '/repos/fixture/alpha', '/repos/fixture/alpha/commits', '/repos/fixture/alpha/releases'
  ]);
});
