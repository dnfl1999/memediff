import {test,expect,mockGitHub,downloadReport,analyze,openAdvanced} from './helpers.js';
const ca='DPcyk5GUWkjtZV6PXzrxsAyAUKGZ4pkUsHb9cFnBfork';
async function open(page){await page.goto('./');await page.locator('#repository-search > summary').click();}
test('project documentation suggestions name the source without querying GitHub', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const api = await mockGitHub(page);
  await open(page);
  const input = page.getByLabel('GitHub project name');
  const documented = page.getByRole('region', { name: 'Repositories linked by project docs' });
  for (const ticker of ['BTC', 'ETH', 'SOL', 'ARB']) {
    await input.fill(ticker);
    await expect(documented).toBeHidden();
  }
  await input.fill('Bitcoin Core');
  await expect(documented.getByRole('button', { name: 'Use bitcoin/bitcoin' })).toBeVisible();
  await expect(documented).toContainText('Bitcoin full-node and wallet implementation');
  await input.fill('Solana');
  await expect(documented.getByRole('button')).toHaveText(['Use anza-xyz/agave', 'Use anza-xyz/kit']);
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
    await expect(documented.getByRole('button')).toHaveText(`Use ${repo}`);
    await expect(documented.getByRole('link', { name: 'Project documentation' })).toHaveAttribute('href', source);
  }
  await documented.getByRole('link', { name: 'Read the recorded Vite case study' }).click();
  const reopen = page.getByRole('link', { name: 'Open Vite in MemeDiff' });
  await expect(reopen).toBeVisible();
  await reopen.click();
  await expect(page.locator('#repo')).toHaveValue('vitejs/vite');
  await expect(page.locator('#report')).toBeHidden();
  expect(api.requests).toEqual([]);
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
