import {test, expect, mockGitHub, trackIsolation} from './helpers.js';

const canonical = 'https://dnfl1999.github.io/memediff/?repo=fixture%2Fproject';
const ca = 'DPcyk5GUWkjtZV6PXzrxsAyAUKGZ4pkUsHb9cFnBfork';

async function openSharing(page) {
  await page.locator('#repo-share summary').click();
}

test('a shared repository prefills without API requests and runs the ordinary analysis on submit', async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width: 360, height: 800});
  const api = await mockGitHub(page);
  await page.goto('./?repo=Fixture%2FProject&unrelated=private#main');
  await expect(page.locator('#repo')).toHaveValue('fixture/project');
  await expect(page.locator('#repo-share-prefill')).toContainText('Shared repository loaded');
  await expect(page.locator('#token-ca')).toHaveValue('');
  await expect(page.locator('#report')).toBeHidden();
  expect(api.requests).toEqual([]);

  const check = await trackIsolation(page);
  await openSharing(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: {writeText: async url => { window.copiedRepo = url; }}
  }));
  await page.getByRole('button', {name: 'Copy repository link'}).press('Enter');
  await expect(page.locator('#repo-share-status')).toHaveText('Repository link copied.');
  expect(await page.evaluate(() => window.copiedRepo)).toBe(canonical);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await check();

  await page.locator('#analyze').click();
  await expect(page.locator('#report-title')).toHaveText('fixture/project');
  await expect(page.locator('#report-title')).toBeFocused();
  expect(api.requests.map(url => new URL(url).pathname)).toEqual([
    '/repos/fixture/project', '/repos/fixture/project/commits', '/repos/fixture/project/releases'
  ]);
});

test('repository native share hands off the canonical URL and never copies after cancellation', async ({page}) => {
  await page.goto('./');
  await page.locator('#repo').fill('https://github.com/fixture/project');
  await openSharing(page);
  await page.evaluate(() => {
    window.repoShares = [];
    window.repoCopies = [];
    Object.defineProperty(navigator, 'share', {configurable: true, value: async data => { window.repoShares.push(data); }});
    Object.defineProperty(navigator, 'canShare', {configurable: true, value: () => true});
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: async url => { window.repoCopies.push(url); }}});
  });
  await page.getByRole('button', {name: 'Share repository'}).click();
  await expect(page.locator('#repo-share-status')).toContainText('Share request handed');
  expect(await page.evaluate(() => window.repoShares)).toEqual([{url: canonical}]);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', {
    configurable: true, value: async () => { throw new DOMException('Canceled', 'AbortError'); }
  }));
  await page.getByRole('button', {name: 'Share repository'}).click();
  await expect(page.locator('#repo-share-status')).toContainText('Share canceled');
  expect(await page.evaluate(() => window.repoCopies)).toEqual([]);
});

test('unsupported native sharing and clipboard denial keep a selectable link at 360 pixels', async ({page}, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({width: 360, height: 800});
  await page.goto('./?repo=fixture%2Fproject');
  await openSharing(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {configurable: true, value: undefined});
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: undefined});
  });
  await page.getByRole('button', {name: 'Share repository'}).click();
  await expect(page.locator('#repo-share-status')).toContainText('Clipboard unavailable');
  const field = page.locator('#repo-link');
  await expect(field).toHaveValue(canonical);
  await expect(field).toBeFocused();
  expect(await field.evaluate(input => input.selectionEnd - input.selectionStart)).toBe(canonical.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('invalid links stay inert and mixed URLs retain the CA input flow', async ({page}) => {
  const api = await mockGitHub(page);
  await page.goto('./?repo=one%2Frepo&repo=another%2Frepo');
  await expect(page.locator('#repo')).toHaveValue('');
  await expect(page.locator('#repo-share-prefill')).toContainText('Invalid shared repository');
  await page.goto(`./?ca=${ca}&repo=fixture%2Fproject`);
  await expect(page.locator('#repo')).toHaveValue('');
  await expect(page.locator('#token-ca')).toHaveValue(ca);
  expect(api.requests).toEqual([]);
});
