import { test, expect, mockGitHub } from './helpers.js';

const cases = [
  {
    name: 'vite',
    card: 'sample-vite',
    repository: 'vitejs/vite',
    asset: 'vitejs-vite',
    counts: ['127', '14+', '33'],
    detail: 'reached its 500-record limit',
    evidence: ['Observed commit 86bf306', 'https://github.com/vitejs/vite/commit/86bf3067e8fcaea2ad6226bb77adc72fbb2ab95a']
  },
  {
    name: 'hello-world',
    card: 'sample-hello-world',
    repository: 'octocat/hello-world',
    asset: 'octocat-hello-world',
    counts: ['0', '0', '0'],
    detail: 'Both collections finished successfully',
    evidence: ['Release API request', 'https://api.github.com/repos/octocat/hello-world/releases?per_page=100&page=1']
  },
  {
    name: 'memediff',
    card: 'sample-memediff',
    repository: 'dnfl1999/memediff',
    asset: 'dnfl1999-memediff',
    counts: ['6 commits', '49 commits', '55'],
    detail: '0.40 and 3.27 observed commits per day',
    evidence: ['Observed commit 7d196bf', 'https://github.com/dnfl1999/memediff/commit/7d196bf6f514ab4f583e16d64af8ee0c848799da']
  }
];

test.describe('static observation evidence', () => {
  test.use({ javaScriptEnabled: false });

  for (const sample of cases) {
    test(`${sample.name} is linked and readable without JavaScript`, async ({ page }, info) => {
      if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
      await page.goto('./#samples');
      const { origin } = new URL(page.url());
      const imageUrl = new URL(`./assets/examples/${sample.asset}.png`, page.url()).href;
      const thirdParty = [];
      page.on('request', request => {
        if (new URL(request.url()).origin !== origin) thirdParty.push(request.url());
      });
      const [imageRequest] = await Promise.all([
        page.waitForRequest(request => request.resourceType() === 'image' && request.url() === imageUrl),
        page.locator(`#${sample.card}`).getByRole('link', { name: 'Read case study' }).click()
      ]);
      const imageResponse = await imageRequest.response();
      const imageOutcome = imageResponse ? `HTTP ${imageResponse.status()}` : imageRequest.failure()?.errorText;
      expect(imageResponse?.ok(), `Case PNG request: ${imageUrl} (${imageOutcome})`).toBe(true);

      await expect(page).toHaveURL(new RegExp(`/cases/${sample.name}\\.html$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', `https://dnfl1999.github.io/memediff/cases/${sample.name}.html`);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `https://dnfl1999.github.io/memediff/cases/${sample.name}.html`);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `https://dnfl1999.github.io/memediff/assets/examples/${sample.asset}.png`);
      await expect(page.locator('script')).toHaveCount(0);
      await expect(page.locator('.case-facts dd')).toHaveText(sample.counts);
      await expect(page.getByText(sample.detail)).toBeVisible();
      await expect(page.getByRole('link', { name: sample.evidence[0] })).toHaveAttribute('href', sample.evidence[1]);
      for (const type of ['JSON', 'PNG']) {
        await expect(page.getByRole('link', { name: `Download ${type}` }))
          .toHaveAttribute('href', `../assets/examples/${sample.asset}.${type.toLowerCase()}`);
      }
      await expect(page.getByRole('link', { name: /Open .* in MemeDiff/ }))
        .toHaveAttribute('href', `../?repo=${encodeURIComponent(sample.repository)}#query`);
      const image = page.getByRole('img');
      await expect(image).toBeVisible();
      await expect(image, 'Case PNG loading has finished').toHaveJSProperty('complete', true);
      await expect(image, 'Decoded case PNG width').toHaveJSProperty('naturalWidth', 1400);
      await expect(image, 'Decoded case PNG height').toHaveJSProperty('naturalHeight', 1020);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(thirdParty).toEqual([]);
    });
  }
});

test('a case analysis link prefills the repository and waits for explicit analysis', async ({ page }) => {
  const api = await mockGitHub(page);
  await page.goto('./cases/vite.html');
  await page.getByRole('link', { name: 'Open Vite in MemeDiff' }).click();
  await expect(page).toHaveURL(url => url.hash === '#query');
  await expect(page.locator('#repo')).toHaveValue('vitejs/vite');
  await expect(page.locator('#analyze')).toBeEnabled();
  await expect(page.locator('#report')).toBeHidden();
  expect(api.requests).toEqual([]);
});
