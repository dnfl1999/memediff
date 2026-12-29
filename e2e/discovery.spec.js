import {test,expect,mockGitHub,downloadReport,analyze,openAdvanced} from './helpers.js';
const ca='DPcyk5GUWkjtZV6PXzrxsAyAUKGZ4pkUsHb9cFnBfork';
async function open(page){await page.goto('./');await page.locator('#repository-search > summary').click();}
async function checkViteReceipt(page) {
  const image = page.locator('img[src="../assets/examples/vitejs-vite.png"]');
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty('complete', true);
  await image.evaluate(img => img.decode());
  await expect(image).toHaveJSProperty('naturalWidth', 1400);
  await expect(image).toHaveJSProperty('naturalHeight', 1020);
}
test('project documentation suggestions name the source without querying GitHub', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await open(page);
  const input = page.getByLabel('GitHub project name');
  const documented = page.getByRole('region', { name: 'Repositories linked by project docs' });
  for (const ticker of ['BTC', 'ETH', 'SOL', 'ARB', 'OP', 'AVAX', 'APT']) {
    await input.fill(ticker);
    await expect(documented).toBeHidden();
  }
  await input.fill('Bitcoin Core');
  await expect(documented.getByRole('button', { name: 'Use bitcoin/bitcoin' })).toBeVisible();
  await expect(documented).toContainText('Bitcoin full-node and wallet implementation');
  await input.fill('Solana');
  await expect(documented.getByRole('button')).toHaveText(['Use anza-xyz/agave', '+ Watch', 'Use anza-xyz/kit', '+ Watch']);
  await expect(documented).toContainText('Solana validator client');
  await expect(documented).toContainText('TypeScript SDK for building Solana applications');
  await input.fill('  Anza   AGAVE ');
  await expect(documented.getByRole('link', { name: 'Project documentation' }))
    .toHaveAttribute('href', 'https://docs.anza.xyz/cli/install#download-prebuilt-binaries');
  await expect(documented.getByRole('link', { name: 'View on GitHub' }))
    .toHaveAttribute('href', 'https://github.com/anza-xyz/agave');
  await expect(documented).toContainText('Project documentation link verified 2026-12-14');
  await input.fill('A different Agave');
  await expect(documented).toBeHidden();
  await input.fill('Arbitrum');
  await expect(documented.getByRole('button', { name: 'Use OffchainLabs/nitro' })).toBeVisible();
  await expect(documented).toContainText('Node software for Arbitrum chains');
  for (const [query, repo, source] of [
    [' OP   Stack ', 'ethereum-optimism/optimism', 'https://docs.optimism.io/op-stack/components/op-node'],
    ['Avalanche', 'ava-labs/avalanchego', 'https://build.avax.network/docs/nodes/run-a-node/from-source'],
    ['Sui', 'MystenLabs/sui', 'https://docs.sui.io/references/contribute/sui-environment'],
    ['Aptos', 'aptos-labs/aptos-core', 'https://aptos.dev/network/nodes/building-from-source']
  ]) {
    await input.fill(query);
    await expect(documented.getByRole('button')).toHaveText([`Use ${repo}`, '+ Watch']);
    await expect(documented.getByRole('link', { name: 'Project documentation' })).toHaveAttribute('href', source);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await input.fill('Ethereum');
  await expect(documented).toContainText('Go implementation of an Ethereum execution client');
  await openAdvanced(page);
  await page.locator('#token').fill(ca);
  await documented.getByRole('button', { name: 'Use ethereum/go-ethereum' }).click();
  await expect(page.locator('#repo')).toHaveValue('ethereum/go-ethereum');
  await expect(page.locator('#repo')).toBeFocused();
  await expect(page.locator('#token')).toHaveValue('');
  expect(api.requests).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('pasting a documented repository into name search offers a local handoff without requests', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await open(page);
  const input = page.getByLabel('GitHub project name');
  const suggestions = page.locator('#documented-repositories');
  await input.fill('ANZA-XYZ/agave');
  await expect(suggestions.getByRole('button')).toHaveText(['Use anza-xyz/agave', '+ Watch']);
  for (const value of ['other/agave', 'https://github.com/anza-xyz/agave/tree/main']) {
    await input.fill(value);
    await expect(suggestions).toBeHidden();
  }
  await input.fill('https://github.com/Anza-XYZ/Agave.GIT');
  await expect(suggestions.getByRole('link', { name: 'Project documentation' }))
    .toHaveAttribute('href', 'https://docs.anza.xyz/cli/install#download-prebuilt-binaries');
  await expect(suggestions.getByRole('button')).toHaveText(['Use anza-xyz/agave', '+ Watch']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(api.requests).toEqual([]);
  await suggestions.getByRole('button', { name: 'Use anza-xyz/agave' }).click();
  await expect(page.locator('#repo')).toHaveValue('anza-xyz/agave');
  await expect(page.locator('#repo')).toBeFocused();
  expect(api.requests).toEqual([]);
});

test('changing a query or choosing a documented project discards late GitHub results', async ({ page }) => {
  await open(page);
  // Simulate a response already in flight even after cancellation.
  await page.evaluate(() => {
    window.pendingSearches = [];
    const original = window.fetch;
    window.fetch = (url, options) => {
      if (!String(url).startsWith('https://api.github.com/search/')) return original(url, options);
      return new Promise(resolve => window.pendingSearches.push({
        signal: options.signal,
        finish: () => resolve(Response.json({ items: [{ full_name: 'fixture/previous', private: false }] }))
      }));
    };
  });
  const query = page.getByLabel('GitHub project name');
  const status = page.locator('#discovery-status');
  const results = page.locator('#discovery-results');
  const submit = page.locator('#search-submit');
  await query.fill('previous');
  await query.press('Enter');
  await page.evaluate(() => window.pendingSearches[0].finish());
  await expect(results).toContainText('fixture/previous');
  await query.fill('Solana');
  await expect(results).toBeEmpty();
  await expect(status).toBeEmpty();
  await submit.click();
  await query.fill('Optimism');
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => window.pendingSearches[1].signal.aborted)).toBe(true);
  await submit.click();
  await page.evaluate(() => window.pendingSearches[1].finish());
  await page.waitForFunction(() => window.pendingSearches.length === 3);
  await expect(results).toBeEmpty();
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: 'Use ethereum-optimism/optimism' }).click();
  expect(await page.evaluate(() => window.pendingSearches[2].signal.aborted)).toBe(true);
  await page.evaluate(() => window.pendingSearches[2].finish());
  await expect(status).toContainText('Selected ethereum-optimism/optimism.');
  await expect(results).toBeEmpty();
  await expect(submit).toBeEnabled();
  await expect(page.locator('#repo')).toHaveValue('ethereum-optimism/optimism');
});

test('name search still works if a cached page cannot load the project catalog', async ({ page, diagnostics, baseURL }) => {
  const catalog = new URL('src/project-repositories.js', baseURL).href;
  diagnostics.expectedResponses.push({ url: catalog, status: 404 });
  // Chromium can report both the module's 404 and a failed request for the same import.
  diagnostics.expectedURLs.push(catalog);
  diagnostics.allowApiAbort = true;
  await page.route(catalog, route => route.fulfill({ status: 404, contentType: 'text/javascript', body: '' }));
  let queries = 0;
  await page.route('https://api.github.com/search/repositories?**', route => {
    queries++;
    return route.fulfill({ json: { items: [{ full_name: 'fixture/project', private: false }] } });
  });
  await open(page);
  await expect(page.locator('#search-help')).toContainText('documentation links are unavailable');
  await page.getByLabel('GitHub project name').fill('Solana');
  await expect(page.locator('#documented-repositories')).toBeHidden();
  expect(queries).toBe(0);
  await page.locator('#search-submit').click();
  await page.getByRole('button', { name: 'Select fixture/project' }).click();
  await expect(page.locator('#repo')).toHaveValue('fixture/project');
  expect(queries).toBe(1);
  expect(diagnostics.responses).toContainEqual({ url: catalog, status: 404 });
  expect(diagnostics.failures.filter(f => f.url !== catalog || f.error !== 'net::ERR_ABORTED')).toEqual([]);
});

test('web project names offer documented repositories and the recorded Vite case', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await open(page);
  const input = page.getByLabel('GitHub project name');
  const documented = page.getByRole('region', { name: 'Repositories linked by project docs' });
  for (const [name, repo, source] of [
    ['React', 'react/react', 'https://react.dev/versions#changelog'],
    ['Vue.js', 'vuejs/core', 'https://vuejs.org/about/releases.html#pre-releases'],
    ['Next JS', 'vercel/next.js', 'https://nextjs.org/governance#additional-resources'],
    ['Vite', 'vitejs/vite', 'https://vite.dev/guide/#using-unreleased-commits']
  ]) {
    await input.fill(name);
    await expect(documented.getByRole('button')).toHaveText([`Use ${repo}`, '+ Watch']);
    await expect(documented.getByRole('link', { name: 'Project documentation' })).toHaveAttribute('href', source);
  }
  await documented.getByRole('link', { name: 'Read the recorded Vite case study' }).click();
  const reopen = page.getByRole('link', { name: 'Open Vite in MemeDiff' });
  await expect(reopen).toBeVisible();
  await checkViteReceipt(page);
  await reopen.click();
  await expect(page.locator('#repo')).toHaveValue('vitejs/vite');
  await expect(page.locator('#report')).toBeHidden();
  expect(api.requests).toEqual([]);
});

test('a Vite reader can choose another project and see its first report without an automatic search', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  let searches = 0;
  await page.route('https://api.github.com/search/repositories?**', route => {
    searches++;
    return route.fulfill({ json: { items: [{full_name:'fixture/project', private:false}] } });
  });
  await page.goto('./cases/vite.html');
  await checkViteReceipt(page);
  await page.getByRole('link', {name: 'Find another project by name'}).click();
  const input = page.getByLabel('GitHub project name');
  await expect(input).toBeVisible();
  await expect(input).toBeFocused();
  await input.fill('fixture');
  expect(searches).toBe(0);
  await input.press('Enter');
  await page.getByRole('button', {name: 'Select fixture/project', exact:true}).click();
  await expect(page.locator('#repo')).toHaveValue('fixture/project');
  expect(api.requests).toEqual([]);
  await page.locator('#analyze').click();
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#report')).toContainText('fixture/project');
  expect(searches).toBe(1);
  expect(api.requests.map(url => new URL(url).pathname)).toEqual([
    '/repos/fixture/project', '/repos/fixture/project/commits', '/repos/fixture/project/releases'
  ]);
});

test('name search supports keyboard selection, safe text and existing analysis',async({page},info)=>{
 if(info.project.name==='mobile')await page.setViewportSize({width:360,height:800});
 const api=await mockGitHub(page);let searches=0;
 await page.route('https://api.github.com/search/repositories?**',route=>{searches++;return route.fulfill({json:{items:[{full_name:'fixture/project',private:false,description:'<img src=x onerror=alert(1)>'}],incomplete_results:true}});});
 await page.goto('./');
 await page.locator('#repository-search > summary').press('Enter');
 await expect(page.locator('#search-name')).toBeFocused();
 await expect(page.locator('#advanced')).not.toHaveAttribute('open');
 await expect(page.locator('#token')).toBeHidden();
 expect(searches).toBe(0);
 expect(api.requests).toEqual([]);
 await page.locator('#repo').fill('previous/example');
 await page.locator('#repo-share summary').click();
 await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable: true, value: undefined}));
 await page.locator('#copy-repo-link').click();
 await expect(page.locator('#repo-link')).toHaveValue('https://dnfl1999.github.io/memediff/?repo=previous%2Fexample');
 await page.locator('#search-name').fill('fixture');expect(searches).toBe(0);await page.locator('#search-name').press('Enter');
 const select=page.getByRole('button',{name:'Select fixture/project',exact:true});await expect(select).toBeVisible();await expect(page.locator('#discovery-status')).toContainText('incomplete');await expect(page.locator('#discovery-results img')).toHaveCount(0);
 await select.focus();await page.keyboard.press('Enter');await expect(page.locator('#repo')).toBeFocused();await expect(page.locator('#repo')).toHaveValue('fixture/project');
 await expect(page.locator('#repo-share-fallback')).toBeHidden();
 expect(api.requests).toEqual([]);
 await page.locator('#analyze').click();await expect(page.locator('#report')).toBeVisible();expect(searches).toBe(1);await page.screenshot({path:info.outputPath('discovery.png'),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('canceling a queued analysis immediately restores the previous report while name search continues', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  const search = Promise.withResolvers();
  await page.route('https://api.github.com/search/**', route => search.resolve(route));
  await open(page);
  await analyze(page);
  await page.locator('#search-name').fill('other');
  await page.locator('#search-name').press('Enter');
  const route = await search.promise;
  try {
    await page.locator('#repo').fill('fixture/other');
    await page.locator('#analyze').click();
    await page.locator('#cancel').click();
    await expect(page.locator('#status')).toHaveAttribute('data-query-state', 'canceled');
    await expect(page.locator('#analyze')).toBeEnabled();
    await expect(page.locator('#search-submit')).toBeDisabled();
    await expect(page.locator('#report-result-status')).toHaveText('Previous result — fixture/project');
  } finally {
    await route.fulfill({ json: { items: [{ full_name: 'fixture/other', private: false }] } });
  }
  await expect(page.locator('#discovery-results')).toContainText('fixture/other');
  await expect(page.locator('#status')).toHaveAttribute('data-query-state', 'canceled');
  expect(api.requests).toHaveLength(3);
});

test('a timed-out search discards a late JSON body and supports a fresh search', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (url, options) => {
      if (!String(url).startsWith('https://api.github.com/search/')) return original(url, options);
      const result = Response.json({ items: [{ full_name: 'fixture/fresh', private: false }] });
      if (!window.finishBody) {
        result.json = () => new Promise(resolve => {
          window.finishBody = () => resolve({ items: [{ full_name: 'fixture/late', private: false }] });
        });
      }
      return result;
    };
  });
  const query = page.locator('#search-name');
  await query.fill('late');
  await query.press('Enter');
  await page.waitForFunction(() => Boolean(window.finishBody));
  await page.clock.fastForward(15_001);
  await page.evaluate(() => window.finishBody());
  await expect(page.locator('#discovery-status')).toHaveText('Search timed out or was canceled.');
  await expect(page.locator('#discovery-results')).toBeEmpty();
  await expect(page.locator('#search-submit')).toBeEnabled();
  await query.fill('fresh');
  await query.press('Enter');
  await expect(page.locator('#discovery-results')).toContainText('fixture/fresh');
});

test('search empty results and API rate limit provide recovery without retry',async({page,diagnostics})=>{
 let count=0;diagnostics.expectedStatuses=[429];await page.route('https://api.github.com/search/**',r=>{count++;return count===1?r.fulfill({json:{items:[]}}):r.fulfill({status:429,headers:{'retry-after':'60','access-control-expose-headers':'retry-after'},json:{}});});await open(page);await page.locator('#search-name').fill('unknown');await page.locator('#search-submit').click();await expect(page.locator('#discovery-status')).toContainText('No public repository matches');await page.locator('#search-submit').click();await expect(page.locator('#discovery-status')).toContainText('Retry after 60 seconds');expect(count).toBe(2);await expect(page.locator('#search-submit')).toBeEnabled();
});

test('selecting the same repository without its optional CA leaves the CA report as previous', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.route('https://api.github.com/search/repositories?**', route =>
    route.fulfill({ json: { items: [{ full_name: 'fixture/project', private: false }] } }));
  await page.goto('./');
  await openAdvanced(page);
  await page.locator('#token').fill(ca);
  await analyze(page);
  await expect(page.locator('#report-result-status')).toHaveText('Current result — fixture/project');
  await page.locator('#repository-search > summary').click();
  await page.locator('#search-name').fill('fixture');
  await page.locator('#search-name').press('Enter');
  await page.getByRole('button', { name: 'Select fixture/project' }).click();
  await expect(page.locator('#token')).toHaveValue('');
  await expect(page.locator('#report-result-status')).toHaveText('Previous result — fixture/project');
  await expect(page.locator('#token-note')).toContainText(ca);
  expect(api.requests).toHaveLength(3);
});

test('closing name search cancels pending work and preserves completed results on reopen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await page.goto('./');
  await page.evaluate(() => {
    window.pendingSearches = [];
    const original = window.fetch;
    window.fetch = async (url, options) => {
      if (!String(url).startsWith('https://api.github.com/search/')) return original(url, options);
      // Release the shared GitHub queue at the headers. Delay only the body so
      // the canceled search can finish parsing after the next search completes.
      const response = new Response();
      const query = new URL(url).searchParams.get('q').split(' ')[0];
      response.json = () => new Promise(resolve => window.pendingSearches.push({
        signal: options.signal, query,
        finish: () => resolve({ items: [{ full_name: 'fixture/' + query, private: false }] })
      }));
      return response;
    };
  });
  const summary = page.locator('#repository-search > summary');
  const query = page.getByLabel('GitHub project name');
  const submit = page.locator('#search-submit');
  const status = page.locator('#discovery-status');
  const results = page.locator('#discovery-results');
  await summary.press('Enter');
  await expect(query).toBeFocused();
  await query.fill('previous');
  await query.press('Enter');
  const queries = () => page.evaluate(() => window.pendingSearches.map(search => search.query));
  await expect.poll(queries).toEqual(['previous']);
  await expect(submit).toBeDisabled();
  await expect(status).toContainText('Searching public GitHub repository names');
  await summary.press('Enter');
  await expect(query).toBeHidden();
  await expect(submit).toBeEnabled();
  expect(await page.evaluate(() => window.pendingSearches[0].signal.aborted)).toBe(true);
  await expect(status).toBeEmpty();
  await summary.press('Enter');
  await expect(query).toBeFocused();
  await expect(query).toHaveValue('previous');
  await expect(submit).toBeEnabled();
  await expect(results).toBeEmpty();
  expect(await queries()).toEqual(['previous']);
  await query.fill('current');
  await query.press('Enter');
  await expect.poll(queries).toEqual(['previous', 'current']);
  await expect(submit).toBeDisabled();
  await page.evaluate(() => window.pendingSearches[1].finish());
  await expect(results).toContainText('fixture/current');
  await expect(status).toContainText('Choose a repository below');
  await expect(submit).toBeEnabled();
  await page.evaluate(async () => {
    window.pendingSearches[0].finish();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(results.locator('li')).toHaveCount(1);
  await expect(results).toContainText('fixture/current');
  await expect(results).not.toContainText('fixture/previous');
  await expect(status).toContainText('Choose a repository below');
  await summary.press('Enter');
  await expect(query).toBeHidden();
  await summary.press('Enter');
  await expect(query).toBeFocused();
  await expect(query).toHaveValue('current');
  await expect(results).toContainText('fixture/current');
  await expect(status).toContainText('Choose a repository below');
  await expect(submit).toBeEnabled();
  expect(await queries()).toEqual(['previous', 'current']);
  expect(api.requests).toEqual([]);
});

test('editing the analysis repository clears only the selection notice and keeps documented suggestions', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  let searches = 0;
  await page.route('https://api.github.com/search/**', route => {
    searches++;
    return route.fulfill({ json: { items: [] } });
  });
  await page.goto('./');
  const summary = page.locator('#repository-search > summary');
  const query = page.getByLabel('GitHub project name');
  const repo = page.locator('#repo');
  const status = page.locator('#discovery-status');
  const suggestions = page.locator('#documented-repositories');
  const vite = suggestions.getByRole('button', { name: 'Use vitejs/vite', exact: true });
  await summary.press('Enter');
  await expect(query).toBeFocused();
  await query.fill('Vite');
  await vite.press('Enter');
  await expect(repo).toBeFocused();
  await expect(repo).toHaveValue('vitejs/vite');
  await expect(status).toContainText('Selected vitejs/vite.');
  await repo.fill('invalid');
  await expect(status).toBeEmpty();
  await expect(vite).toBeVisible();
  await summary.press('Enter');
  await expect(query).toBeHidden();
  await summary.press('Enter');
  await expect(query).toBeFocused();
  await expect(query).toHaveValue('Vite');
  await expect(status).toBeEmpty();
  await expect(vite).toBeVisible();
  await expect(suggestions.getByRole('link', { name: 'Project documentation' })).toBeVisible();
  await vite.press('Enter');
  await expect(status).toContainText('Selected vitejs/vite.');
  await repo.fill('');
  await expect(status).toBeEmpty();
  await repo.fill('vuejs/core');
  await expect(repo).toHaveValue('vuejs/core');
  await expect(status).toBeEmpty();
  await expect(vite).toBeVisible();
  await vite.press('Enter');
  await expect(status).toContainText('Selected vitejs/vite.');
  await repo.fill('vuejs/core');
  await expect(status).toBeEmpty();
  await query.fill('Vue.js');
  await suggestions.getByRole('button', { name: 'Use vuejs/core', exact: true }).press('Enter');
  await expect(repo).toBeFocused();
  await expect(repo).toHaveValue('vuejs/core');
  await expect(status).toContainText('Selected vuejs/core.');
  await expect(page.locator('#report')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(searches).toBe(0);
  expect(api.requests).toEqual([]);
});

test('submitting a pasted repository in name search prepares a first analysis without searching', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await open(page);
  const name = page.getByLabel('GitHub project name');
  const input = page.locator('#repo');
  await input.fill('fixture/previous');
  await page.locator('#token').evaluate((field, value) => { field.value = value; }, ca);
  for (const invalid of ['https://github.com/fixture/project/issues/1', 'https://example.org/fixture/project', 'fixture/project.git.git']) {
    await name.fill(invalid);
    await name.press('Enter');
    await expect(page.locator('#discovery-status')).toHaveClass(/error/);
    await expect(input).toHaveValue('fixture/previous');
    await expect(page.locator('#token')).toHaveValue(ca);
  }
  const long = 'fixture/' + 'a'.repeat(90);
  await name.fill('https://github.com/' + long + '.git');
  await page.locator('#search-submit').click();
  await expect(input).toHaveValue(long);
  await expect(page.locator('#token')).toHaveValue('');
  await name.fill('Fixture/Project.GIT');
  await name.press('Enter');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('fixture/project');
  await expect(page.locator('#discovery-status')).toContainText('Selected fixture/project.');
  await expect(page.locator('#report')).toBeHidden();
  expect(api.requests).toEqual([]);
  await input.press('Enter');
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#analyze')).toBeEnabled();
  expect(api.requests.map(value => new URL(value).pathname)).toEqual([
    '/repos/fixture/project', '/repos/fixture/project/commits', '/repos/fixture/project/releases'
  ]);
});
