import {test, expect, downloadReport} from './helpers.js';

const now = Date.parse('2026-11-30T03:15:00.375Z');
const day = 86_400_000;
const date = age => new Date(now - age * day).toISOString();

test.beforeEach(async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width: 360, height: 800});
});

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

test('a shared comparison restores projects and period before any GitHub request', async ({page}) => {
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

for (const outcome of ['canceled', 'timed out']) {
  test(`a ${outcome} refresh keeps the previous comparison and saved observation for the same pair`, async ({page, diagnostics}) => {
    await page.clock.install({time: now});
    const {panel, requests} = await setup(page);
    const first = panel.getByLabel('GitHub repository A');
    const second = panel.getByLabel('GitHub repository B');
    const duration = panel.getByLabel('Project comparison period');
    const submit = panel.getByRole('button', {name: 'Compare projects'});
    const cancel = panel.locator('#cancel-project-comparison');
    const status = panel.locator('#project-status');
    const results = panel.locator('#project-results');
    const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
    const watch = page.locator('#watchlist');
    await watch.locator('summary').first().click();
    await watch.getByRole('textbox', {name: 'GitHub repository to watch'}).fill('fixture/alpha');
    await watch.getByRole('button', {name: 'Add repository'}).click();
    await expect(watch).toContainText('Added fixture/alpha.');
    await first.fill('fixture/alpha');
    await second.fill('fixture/beta');
    await submit.click();
    await expect(status).toHaveText('Project comparison ready.');
    const originalWindow = await results.locator('.period-range').innerText();
    expect(originalWindow).toContain(date(0));
    const saved = () => page.evaluate(key => navigator.locks.request(key, () => localStorage.getItem(key)), 'memediff:watchlist:v1');
    const before = await saved();
    expect(JSON.parse(before)[0].last.observedAt).toBe(date(0));
    const releases = results.locator('.comparison-release');
    async function expectOriginalReleases() {
      await expect(releases.locator('time')).toHaveText([/Nov 27, 2026, 03:15:00 UTC/, /Nov 27, 2026, 03:15:00 UTC/]);
      await expect(releases.locator('a')).toHaveText(['Observed release', 'Observed release']);
      for (const [i, repo] of ['alpha', 'beta'].entries()) {
        await expect(releases.nth(i).locator('time')).toHaveAttribute('datetime', date(3));
        await expect(releases.nth(i)).toContainText('Regular release');
        await expect(releases.nth(i).locator('a')).toHaveAttribute('href', 'https://github.com/fixture/' + repo + '/releases/tag/v1');
      }
    }
    await expectOriginalReleases();
    const collected = requests.length;

    // Let A finish before interrupting B. Neither half of the new pair should be applied.
    await page.clock.setFixedTime(now + day);
    await first.fill('https://github.com/Fixture/Alpha.GIT');
    await page.route(/\/repos\/fixture\/alpha\/releases\?/, route => {
      requests.push(new URL(route.request().url()));
      return route.fulfill({json: [{id: 2, name: 'Replacement preview', prerelease: true,
        published_at: date(-1), html_url: 'https://github.com/fixture/alpha/releases/tag/v2'}]});
    });
    const pendingURL = 'https://api.github.com/repos/fixture/beta';
    diagnostics.allowApiAbort = true;
    async function interruptComparison(repo) {
      const start = requests.length;
      let pending;
      await page.route(pendingURL, route => {
        requests.push(new URL(route.request().url()));
        pending = route;
      }, {times: 1});
      try {
        await submit.click();
        const path = '/repos/' + repo;
        await expect.poll(() => requests.slice(start).map(url => url.pathname)).toEqual([
          path, path + '/commits', path + '/releases', '/repos/fixture/beta'
        ]);
        await expect(submit).toBeDisabled();
        await expect(results).toBeHidden();
        if (outcome === 'canceled') await cancel.click();
        else await page.clock.fastForward(60_000);
        await expect(status).toContainText(`Project comparison ${outcome}.`);
      } finally {
        await pending?.fulfill({json: {full_name: 'fixture/beta', default_branch: 'main', private: false}});
      }
    }
    await interruptComparison('fixture/alpha');
    await expect(cancel).toBeHidden();
    for (const control of [first, second, duration, submit, page.locator('#analyze')]) await expect(control).toBeEnabled();
    await expect(results).toBeVisible();
    await expect(status).toContainText('Showing the previous comparison from ' + date(0));
    await expect(results.locator('.period-range')).toHaveText(originalWindow);
    await expectOriginalReleases();
    await expect(beta.locator('dd')).toHaveText(['3', '1', '3', '0.1 commits/day']);
    await duration.selectOption('7');
    await expect(status).toContainText('Showing the previous comparison');
    await expect(results.locator('.period-range')).toContainText(date(0));
    await expectOriginalReleases();
    await expect(beta.locator('dd')).toHaveText(['2', '1', '2', '0.286 commits/day']);
    await beta.getByText('Original GitHub evidence').click();
    await expect(beta.locator('.source-list a').first()).toHaveAttribute('href', 'https://github.com/fixture/beta/commit/' + 'a'.repeat(40));
    expect(await saved()).toBe(before);
    expect(requests).toHaveLength(collected + 4);

    if (outcome === 'canceled') {
      await first.fill('fixture/gamma');
      await expect(results).toBeHidden();
      await expect(results.locator('article')).toHaveCount(0);
      await expect(releases).toHaveCount(0);
      await expect(results.locator('a[href*="/releases/tag/"]')).toHaveCount(0);
      await expect(status).toContainText('Repositories changed.');
      expect(requests).toHaveLength(collected + 4);
      await interruptComparison('fixture/gamma');
      await expect(status).toHaveText('Project comparison canceled.');
      await expect(results).toBeHidden();
      expect(await saved()).toBe(before);
      expect(requests).toHaveLength(collected + 8);
    } else {
      await submit.click();
      await expect(status).toHaveText('Project comparison ready.');
      await expect(results.locator('.period-range')).toContainText(date(-1));
      await expect(releases.first()).toContainText('Pre-release');
      await expect(releases.first().getByRole('link', {name: 'Replacement preview'})).toHaveAttribute('href', 'https://github.com/fixture/alpha/releases/tag/v2');
      await second.fill('fixture/gamma');
      await expect(releases).toHaveCount(0);
      await expect(results.locator('a[href*="/releases/tag/"]')).toHaveCount(0);
      expect(requests).toHaveLength(collected + 10);
    }
    expect(diagnostics.failures.filter(failure => failure.url !== pendingURL)).toEqual([]);
  });
}

test('comparison shows the newest observed release in each UTC window without refetching', async ({page}, info) => {
  expect(page.viewportSize().width).toBe(info.project.name === 'mobile' ? 360 : 1440);
  const {panel, requests} = await setup(page);
  const longName = 'Preview-' + 'x'.repeat(100);
  await page.route(/\/repos\/fixture\/(alpha|beta)\/releases\?/, route => {
    const url = new URL(route.request().url());
    requests.push(url);
    const repo = url.pathname.split('/')[3];
    const release = (id, name, age, prerelease) => ({
      id, name, tag_name: 'v' + id, published_at: date(age), prerelease,
      html_url: 'https://github.com/fixture/' + repo + '/releases/tag/v' + id
    });
    return route.fulfill({json: repo === 'alpha' ? [
      release(1, 'Older version', 5, false), release(2, longName, 2, true),
      release(3, 'Outside the window', 31, false)
    ] : [release(4, 'Stable version', 12, false)]});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  const duration = panel.getByLabel('Project comparison period');
  await duration.selectOption('30');
  expect(requests).toEqual([]);
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  await expect(panel.getByRole('status')).toHaveText('Project comparison ready.');
  const collected = requests.length;
  const alpha = panel.getByRole('article', {name: 'fixture/alpha comparison'}).locator('.comparison-release');
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'}).locator('.comparison-release');
  await expect(alpha).toContainText('Latest observed release');
  await expect(alpha).toContainText('Published Nov 28, 2026, 03:15:00 UTC');
  await expect(alpha.locator('time')).toHaveAttribute('datetime', date(2));
  await expect(panel).toContainText('500 releases per repository');
  await expect(alpha).toContainText('Pre-release');
  await expect(alpha.locator('time')).toHaveAttribute('title', date(2));
  await expect(alpha).not.toContainText('Older version');
  await expect(alpha).not.toContainText('Outside the window');
  const preview = alpha.getByRole('link', {name: longName});
  await expect(preview).toHaveAttribute('href', 'https://github.com/fixture/alpha/releases/tag/v2');
  await expect(preview).toHaveAttribute('rel', 'noopener noreferrer');
  await preview.focus();
  await expect(preview).toBeFocused();
  await expect(beta).toContainText('Regular release');
  await expect(beta.locator('time')).toHaveAttribute('datetime', date(12));
  await expect(beta.locator('time')).toHaveText('Nov 18, 2026, 03:15:00 UTC');
  await expect(beta.getByRole('link', {name: 'Stable version'})).toHaveAttribute('href', 'https://github.com/fixture/beta/releases/tag/v4');
  const sources = panel.locator('.source-list a[href*="/releases/tag/"]');
  await expect(sources).toHaveCount(2);
  await expect(sources.first()).toHaveAttribute('href', await preview.getAttribute('href'));
  await expect(sources.last()).toHaveAttribute('href', 'https://github.com/fixture/beta/releases/tag/v4');
  expect(await alpha.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(await panel.evaluate(node => [...node.querySelectorAll('.comparison-release, .comparison-release time')].every(el =>
    el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await info.attach('release-comparison', {body: await panel.locator('#project-results').screenshot({scale: 'css'}), contentType: 'image/png'});
  await duration.selectOption('7');
  await expect(alpha).toContainText(longName);
  await expect(beta).toHaveText('No public releases in this period.');
  await expect(beta.getByRole('link')).toHaveCount(0);
  await expect(sources).toHaveCount(1);
  await expect(sources.first()).toHaveAttribute('href', await preview.getAttribute('href'));
  await duration.selectOption('30');
  await expect(beta).toContainText('Stable version');
  await expect(sources).toHaveCount(2);
  expect(collected).toBe(6);
  expect(requests).toHaveLength(collected);
});

test('comparison keeps failed release collection unknown and excludes another repository’s release link', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [500];
  const {panel, requests} = await setup(page);
  await page.route(/\/repos\/fixture\/(alpha|beta)\/releases\?/, route => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.pathname.includes('/alpha/')) return route.fulfill({status: 500, json: {}});
    return route.fulfill({json: [{id: 10, name: 'Unverified source', tag_name: 'v10',
      published_at: date(1), prerelease: false,
      html_url: 'https://github.com/fixture/alpha/releases/tag/v10'}]});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const alpha = panel.getByRole('article', {name: 'fixture/alpha comparison'});
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  await expect(alpha.locator('.comparison-release')).toHaveText('Public releases unknown for this period.');
  await expect(alpha.locator('dd').nth(1)).toHaveText('Unknown');
  await expect(beta.locator('.comparison-release')).toHaveText('Public releases unknown for this period.');
  await expect(beta.locator('.source-list a[href*="/releases/tag/"]')).toHaveCount(0);
  await expect(beta.locator('.comparison-release a[href*="/fixture/alpha/"]')).toHaveCount(0);
  const collected = requests.length;
  await panel.getByLabel('Project comparison period').selectOption('7');
  await expect(alpha.locator('.comparison-release')).toHaveText('Public releases unknown for this period.');
  await expect(alpha.locator('.comparison-release a')).toHaveCount(0);
  expect(requests).toHaveLength(collected);
});

test('an interrupted second page keeps observed release evidence, UTC cutoffs and lower bounds', async ({page, diagnostics}) => {
  diagnostics.expectedStatuses = [500];
  const {panel, requests} = await setup(page);
  const beforeWeek = new Date(now - 7 * day - 1).toISOString();
  const source = 'https://github.com/fixture/alpha/releases/tag/series%2Frc';
  await page.route(/\/repos\/fixture\/(alpha|beta)\/releases\?/, route => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.pathname.includes('/beta/')) return route.fulfill({json: [
      {id: 1, name: null, tag_name: 'v7', published_at: date(7), html_url: 'https://github.com/fixture/beta/releases/tag/v7'},
      {id: 2, name: 'Draft', draft: true, published_at: date(0)},
      {id: 3, name: 'Future', published_at: new Date(now + 1).toISOString()}
    ]});
    if (url.searchParams.get('page') === '2') return route.fulfill({status: 500, json: {}});
    return route.fulfill({headers: {link: '<https://api.github.com/repos/fixture/alpha/releases?page=2>; rel="next"',
      'access-control-expose-headers': 'link'}, json: [
      {id: 4, name: 'First', prerelease: false, published_at: date(30), html_url: 'https://github.com/fixture/alpha/releases/tag/v1'},
      {id: 5, name: 'Preview', prerelease: true, published_at: beforeWeek, html_url: source}
    ]});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const alpha = panel.getByRole('article', {name: 'fixture/alpha comparison'});
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  const observed = alpha.locator('.comparison-release');
  const duration = panel.getByLabel('Project comparison period');
  await expect(alpha.locator('dd').nth(1)).toHaveText('2 observed');
  await expect(observed).toContainText('Newer releases may be missing.');
  await expect(observed).toContainText('Pre-release');
  await expect(observed.locator('time')).toHaveAttribute('datetime', beforeWeek);
  await expect(observed.getByRole('link', {name: 'Preview'})).toHaveAttribute('href', source);
  await expect(beta.locator('.comparison-release')).toContainText('Release type unknown');
  await expect(beta.locator('.comparison-release')).not.toContainText('Regular release');
  const collected = requests.length;
  expect(collected).toBe(7);
  await duration.selectOption('7');
  await expect(alpha.locator('dd').nth(1)).toHaveText('Unknown');
  await expect(observed).toHaveText('Public releases unknown for this period.');
  await expect(alpha.locator('a[href*="/releases/tag/"]')).toHaveCount(0);
  await expect(beta.locator('dd').nth(1)).toHaveText('1');
  await expect(beta.locator('.comparison-release time')).toHaveAttribute('datetime', date(7));
  await expect(beta.locator('.comparison-release a')).toHaveText('v7');
  await duration.selectOption('30');
  await expect(observed.locator('a')).toHaveAttribute('href', source);
  await expect(observed).toContainText('Newer releases may be missing.');
  expect(requests).toHaveLength(collected);
});

test('a rejected release keeps incomplete and confirmed zero counts distinct across period changes', async ({page}) => {
  const {panel, requests} = await setup(page);
  const title = 'sdk@' + 'x'.repeat(105) + '-rc.1';
  const tag = 'https://github.com/fixture/beta/releases/tag/sdk%402-rc.1';
  await page.route(/\/repos\/fixture\/(alpha|beta)\/releases\?/, route => {
    const url = new URL(route.request().url());
    requests.push(url);
    return route.fulfill({json: url.pathname.includes('/alpha/') ? [] : [
      {id: 1, name: 'Earlier', published_at: date(15), prerelease: false, html_url: 'https://github.com/fixture/beta/releases/tag/v1'},
      {id: 2, name: title, published_at: date(8), prerelease: true, html_url: tag},
      {id: 3, name: 'Wrong repo', published_at: date(2), html_url: 'https://github.com/fixture/other/releases/tag/v3'}
    ]});
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  expect(requests).toHaveLength(0);
  await panel.getByRole('button', {name: 'Compare projects'}).click();
  const alpha = panel.getByRole('article', {name: 'fixture/alpha comparison'});
  const beta = panel.getByRole('article', {name: 'fixture/beta comparison'});
  const evidence = beta.locator('.comparison-release');
  const source = beta.locator('.source-list a[href*="/releases/tag/"]');
  const period = panel.getByLabel('Project comparison period');
  await expect(alpha.locator('.comparison-release')).toHaveText('No public releases in this period.');
  await expect(alpha.locator('a[href*="/releases/tag/"]')).toHaveCount(0);
  await expect(beta.locator('dd').nth(1)).toHaveText('2 observed');
  await expect(evidence).toContainText('Latest observed release');
  await expect(evidence).toContainText('Pre-release');
  await expect(evidence.locator('time')).toHaveAttribute('datetime', date(8));
  await expect(evidence.locator('time')).toHaveText('Nov 22, 2026, 03:15:00 UTC');
  await expect(evidence.getByRole('link', {name: title})).toHaveAttribute('href', tag);
  await expect(source).toHaveAttribute('href', tag);
  await expect(beta.locator('a[href*="/fixture/other/"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const collected = requests.map(url => url.href);
  expect(collected).toHaveLength(6);
  await period.selectOption('7');
  await expect(alpha.locator('dd').nth(1)).toHaveText('0');
  await expect(beta.locator('dd').nth(1)).toHaveText('Unknown');
  await expect(evidence).toHaveText('Public releases unknown for this period.');
  await expect(beta.locator('a[href*="/releases/tag/"], .comparison-release time')).toHaveCount(0);
  await period.selectOption('30');
  await expect(evidence.locator('a')).toHaveAttribute('href', tag);
  await expect(source).toHaveAttribute('href', tag);
  expect(requests.map(url => url.href)).toEqual(collected);
});

test('project evidence identifies the latest in-window commit regardless of response order', async ({page}) => {
  const { panel, requests } = await setup(page);
  await page.route('https://api.github.com/repos/fixture/alpha/commits?**', route => {
    requests.push(new URL(route.request().url()));
    return route.fulfill({ json: [5, 8, 1].map((age, i) => ({
      sha: 'abc'[i].repeat(40), commit: { committer: { date: date(age) }, message: 'Update' }
    })) });
  });
  await panel.getByLabel('GitHub repository A').fill('fixture/alpha');
  await panel.getByLabel('GitHub repository B').fill('fixture/beta');
  await panel.getByRole('button', { name: 'Compare projects' }).click();
  const alpha = panel.getByRole('article', { name: 'fixture/alpha comparison' });
  const url = 'https://github.com/fixture/alpha/commit/' + 'c'.repeat(40);
  for (const days of ['30', '7']) {
    await panel.getByLabel('Project comparison period').selectOption(days);
    await alpha.getByText('Original GitHub evidence').click();
    await expect(alpha.locator('.source-list a').first()).toHaveAttribute('href', url);
    await expect(alpha.locator('.source-list')).toContainText('Latest observed commit');
    await expect(alpha.locator('.source-list')).toContainText(date(1));
    await expect(alpha.locator('.source-list a[href*="/releases/tag/"]')).toHaveAttribute('href', 'https://github.com/fixture/alpha/releases/tag/v1');
  }
  expect(requests).toHaveLength(6);
});

test('a single text report exports the applied project pair and selected week without more requests', async ({ page }) => {
  const { panel, requests } = await setup(page);
  const a = panel.getByLabel('GitHub repository A');
  const b = panel.getByLabel('GitHub repository B');
  const exportPair = panel.getByRole('button', { name: 'Download comparison (TXT)' });
  await a.fill('fixture/alpha');
  await b.fill('fixture/beta');
  await expect(exportPair).toHaveCount(0);
  await panel.getByRole('button', { name: 'Compare projects' }).click();
  await expect(panel.getByRole('status')).toHaveText('Project comparison ready.');
  await expect(exportPair).toBeVisible();
  const before = await page.evaluate(() => JSON.stringify(localStorage));
  for (const days of [30, 7]) {
    await panel.getByLabel('Project comparison period').selectOption(String(days));
    const pending = page.waitForEvent('download');
    await exportPair.click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe('memediff-projects-2026-11-30-' + days + 'd.txt');
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    expect(text).toContain(date(days) + ' → ' + date(0));
    for (const repo of ['alpha', 'beta']) {
      expect(text).toContain('https://github.com/fixture/' + repo + '/commit/' + 'a'.repeat(40));
      expect(text).toContain('https://github.com/fixture/' + repo + '/releases/tag/v1');
    }
    expect(text).toContain('Commits · ' + (days === 7 ? '2' : '3'));
    expect(text).toContain('Regular release · Observed release');
    expect(text).toContain(date(3));
  }
  await b.fill('fixture/next');
  await expect(exportPair).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
  expect(requests).toHaveLength(6);
});
