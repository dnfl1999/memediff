import { readFile } from 'node:fs/promises';
import { expect, test } from './helpers.js';

const saved = () => JSON.stringify(localStorage);
const sample = async name => JSON.parse(await readFile(new URL('../assets/examples/' + name + '.json', import.meta.url)));

test('an additional Vite release opens and copies from a saved preview without a new request', async ({ page }, info) => {
  const data = await sample('vitejs-vite');
  const calls = [];
  await page.clock.setFixedTime(Date.parse('2026-11-08T23:59:59Z'));
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    return route.fulfill({ json: path.endsWith('/releases') ? data.releases.map(r => ({
      id: r.id, published_at: r.date, name: r.name, html_url: r.url
    })) : path.endsWith('/commits') ? [] : { full_name: data.repo, default_branch: data.branch, private: false } });
  });
  const watch = await openWatch(page, info, [data.repo]);
  await watch.getByRole('checkbox', { name: data.repo }).check();
  expect(calls).toHaveLength(0);
  const before = await page.evaluate(saved);
  await watch.locator('#watch-preview').click();
  const url = 'https://github.com/vitejs/vite/releases/tag/v8.3.6';
  for (const [lang, label] of [['en', 'More observed releases'], ['ko', '추가로 확인한 릴리스']]) {
    await watch.locator('#watch-language').selectOption(lang);
    const more = watch.locator('article details');
    await expect(more.locator('summary')).toContainText(label + ' (1)');
    await expect(more.locator('a')).toBeHidden();
    await more.locator('summary').press('Enter');
    await expect(more.getByRole('link', { name: 'v8.3.6' })).toHaveAttribute('href', url);
    await expect(watch.locator('#watch-message')).toHaveValue(/v8\.3\.6\nhttps:\/\/github.com\/vitejs\/vite\/releases\/tag\/v8\.3\.6/);
  }
  expect(calls).toHaveLength(3);
  const after = JSON.parse(await page.evaluate(saved));
  expect(after).toEqual({ ...JSON.parse(before), 'memediff:watch-language:v1': 'ko' });
});

test('a first visit can watch a name search result, copy a summary and return without retyping or refreshing', async ({ page, context }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    const { pathname } = new URL(route.request().url());
    requests.push(pathname);
    const repo = { full_name: 'dnfl1999/memediff', private: false, default_branch: 'main' };
    return route.fulfill({ json: pathname === '/search/repositories' ? { items: [repo] }
      : pathname.endsWith('/memediff') ? repo : [] });
  });
  await page.goto('./');
  const hero = page.getByRole('link', { name: /MemeDiff Watch/ });
  await expect(hero).toBeInViewport({ ratio: 1 });
  await hero.click();
  const watch = page.getByRole('region', { name: 'MemeDiff Watch' });
  await watch.getByRole('button', { name: 'Find a project by name' }).click();
  const query = page.getByLabel('GitHub project name');
  await expect(query).toBeFocused();
  await query.fill('memediff');
  expect(requests).toHaveLength(0);
  await query.press('Enter');
  await page.getByRole('button', { name: 'Watch dnfl1999/memediff' }).click();
  await expect(watch.getByRole('checkbox')).toBeChecked();
  await expect(page.locator('#watchlist-repo')).toHaveValue('');
  await expect(page.locator('#repo')).toHaveValue('');
  expect(requests).toEqual(['/search/repositories']);
  await watch.locator('#watch-language').selectOption('ko');
  await watch.locator('#watch-preview').click();
  expect(await paste(page, watch, info, 'first-watch')).toContain('커밋과 공개 릴리스 없음');
  await page.goto('./#watch');
  await page.reload();
  await expect(watch.getByRole('checkbox')).toBeChecked();
  await expect(watch.locator('#watch-language')).toHaveValue('ko');
  await expect(watch.locator('#watch-result')).toBeHidden();
  expect(requests).toEqual(['/search/repositories', '/repos/dnfl1999/memediff', '/repos/dnfl1999/memediff/commits', '/repos/dnfl1999/memediff/releases']);
});

test('documented projects reuse Watchlist entries and a fourth choice never evicts the first three', async ({ page }, info) => {
  const calls = [];
  await page.route('https://api.github.com/**', route => { calls.push(route.request().url()); return route.abort(); });
  const watch = await openWatch(page, info, ['fixture/first', 'fixture/second']);
  await watch.locator('#watch-pick').click();
  for (const [name, repo] of [['Vite', 'vitejs/vite'], ['Vite', 'vitejs/vite'], ['Vue', 'vuejs/core']]) {
    await watch.locator('#watch-search').click();
    await page.getByLabel('GitHub project name').fill(name);
    await page.getByRole('button', { name: 'Watch ' + repo, exact: true }).click();
    await expect(watch.locator('#watch-added')).toBeFocused();
    await expect(watch.locator('#watch-choices :checked')).toHaveCount(3);
  }
  await expect(watch.getByRole('checkbox')).toHaveCount(4);
  await expect(watch.getByRole('checkbox', { name: 'vuejs/core' })).toBeDisabled();
  await expect(watch.locator('#watch-added')).toContainText('Uncheck one');
  await page.reload();
  await expect(watch.getByRole('checkbox', { name: 'vitejs/vite' })).toBeChecked();
  await expect(watch.getByRole('checkbox', { name: 'vuejs/core' })).not.toBeChecked();
  expect(calls).toHaveLength(0);
});

test('a Watch link accepts a pasted repository and restores it without automatic lookups', async ({ page }, info) => {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  const requests = [];
  const repo = 'fixture/project';
  const source = 'https://github.com/' + repo + '/releases/tag/v2';
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    return route.fulfill({ json: path.endsWith('/releases') ? [
      { id: 2, name: 'v2', published_at: new Date(Date.now() - 60000).toISOString(), html_url: source }
    ] : path.endsWith('/commits') ? [] : { full_name: repo, private: false, default_branch: 'main' } });
  });
  await page.goto('./#watch');
  const watch = page.getByRole('region', { name: 'MemeDiff Watch' });
  await watch.getByRole('button', { name: 'Use a repository URL' }).click();
  const input = page.getByLabel('GitHub repository to watch');
  await expect(input).toBeFocused();
  await expect(page.getByLabel('Include in 7-day preview')).toBeChecked();
  const before = await page.evaluate(saved);
  await input.fill('https://github.com/fixture/project/issues/1');
  await input.press('Enter');
  await expect(page.locator('#watchlist-status')).toContainText('without credentials');
  expect(await page.evaluate(saved)).toBe(before);
  await input.fill('https://github.com/Fixture/Project.GIT');
  await input.press('Enter');
  await expect(watch.getByRole('checkbox', { name: repo })).toBeChecked();
  await expect(watch.locator('#watch-added')).toBeFocused();
  await expect(page.getByLabel('Include in 7-day preview')).not.toBeChecked();
  await expect(input).toHaveValue('');
  expect(requests).toEqual([]);
  const stored = await page.evaluate(saved);
  await watch.locator('#watch-preview').click();
  await expect(watch.locator('article a[href="' + source + '"]')).toBeVisible();
  await expect(watch.locator('#watch-note')).toHaveText('Summary ready.');
  await page.reload();
  await expect(watch.getByRole('checkbox', { name: repo })).toBeChecked();
  await expect(watch.locator('#watch-preview')).toBeEnabled();
  await expect(watch.locator('#watch-result')).toBeHidden();
  expect(await page.evaluate(saved)).toBe(stored);
  expect(requests).toEqual(['/repos/' + repo, '/repos/' + repo + '/commits', '/repos/' + repo + '/releases']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('pasting an existing Watch entry keeps saved data and never evicts a full selection', async ({ page }, info) => {
  const requests = [];
  await page.route('https://api.github.com/**', r => { requests.push(r.request().url()); return r.abort(); });
  const watch = await openWatch(page, info, ['fixture/first', 'fixture/second', 'fixture/third', 'fixture/fourth']);
  await watch.locator('#watch-pick').click();
  const before = await page.evaluate(saved);
  await watch.getByRole('button', { name: 'Use a repository URL' }).click();
  await page.getByLabel('GitHub repository to watch').fill('Fixture/Fourth');
  await page.getByRole('button', { name: 'Add repository' }).click();
  await expect(watch.locator('#watch-added')).toContainText('Uncheck one');
  await expect(watch.getByRole('checkbox', { name: 'fixture/fourth' })).not.toBeChecked();
  expect(await page.evaluate(saved)).toBe(before);
  expect(requests).toEqual([]);
});

async function openWatch(page, info, repos) {
  if (info.project.name === 'mobile') await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('./');
  await page.getByRole('link', { name: 'My Watchlist' }).click();
  for (const repo of repos) {
    await page.getByLabel('GitHub repository to watch').fill(repo);
    await page.getByRole('button', { name: 'Add repository' }).click();
    await expect(page.locator('#watchlist-repo')).toHaveValue('');
  }
  return page.getByRole('region', { name: 'MemeDiff Watch' });
}

async function paste(page, watch, info, name) {
  await watch.getByRole('button', { name: 'Copy for Telegram' }).click();
  await expect(watch.locator('#watch-copy-note')).toHaveText('Copied. Nothing was sent.');
  // Paste via the browser shortcut into a separate local text field. No clipboard mock or Telegram request.
  await page.evaluate(() => {
    const target = document.createElement('textarea');
    target.id = 'paste-check';
    document.body.append(target);
    target.focus();
  });
  await page.keyboard.press('ControlOrMeta+v');
  const target = page.locator('#paste-check');
  await expect(target).not.toHaveValue('');
  const text = await target.inputValue();
  await target.evaluate(element => element.remove());
  expect(text).toBe(await watch.locator('#watch-message').inputValue());
  await info.attach(name, { body: text, contentType: 'text/plain' });
  return text;
}

test('saved public projects → one preview → real clipboard paste matches archived GitHub sources', async ({ page, context, diagnostics }, info) => {
  const reports = await Promise.all(['dnfl1999-memediff', 'octocat-hello-world', 'vitejs-vite'].map(sample));
  const [meme, empty, vite] = reports;
  const requests = [];
  diagnostics.expectedStatuses = [502];
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.setFixedTime(Date.parse(meme.fetchedAt));
  await page.route('https://api.github.com/**', route => {
    const url = new URL(route.request().url());
    requests.push(url);
    const report = reports.find(r => url.pathname.startsWith('/repos/' + r.repo));
    if (!report) return route.fulfill({ status: 400 });
    if (url.pathname.endsWith('/commits')) {
      return route.fulfill({ json: report.commits.slice(0, 100).map(row => ({
        sha: row.sha, commit: { committer: { date: row.date }, message: row.message }
      })) });
    }
    if (url.pathname.endsWith('/releases')) {
      // Keep the archived Vite release coverage incomplete by failing the next page.
      if (url.searchParams.get('page') === '2') return route.fulfill({ status: 502, json: {} });
      const headers = report.coverage.releases ? {} : { link: '<next>; rel="next"', 'access-control-expose-headers': 'link' };
      return route.fulfill({ headers, json: report.releases.map(row => ({
        id: row.id, published_at: row.date, name: row.name, prerelease: row.prerelease, html_url: row.url
      })) });
    }
    return route.fulfill({ json: { full_name: report.repo, default_branch: report.branch, private: false } });
  });
  const watch = await openWatch(page, info, [meme.repo, empty.repo, vite.repo, 'fixture/fourth']);
  const preview = watch.getByRole('button', { name: 'Preview 7-day summary' });
  const observations = await page.evaluate(saved);
  await expect(preview).toBeDisabled();
  const select = repo => watch.getByRole('checkbox', { name: repo });
  await select(meme.repo).check();
  const firstPicks = await page.evaluate(saved);
  expect(JSON.parse(firstPicks)).toEqual({ ...JSON.parse(observations), 'memediff:watch-selection:v1': JSON.stringify([meme.repo]) });
  expect(requests).toHaveLength(0);
  await preview.click();
  const card = watch.getByRole('article');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Commits 24 · Public releases 0');
  const one = await paste(page, watch, info, 'single-paste');
  expect(one).toContain('2026-11-19 – 11-26 UTC');
  expect(one).not.toContain('T06:38:28');
  await watch.locator('#watch-evidence').click();
  await expect(watch.locator('#watch-range')).toBeVisible();
  await expect(watch.locator('#watch-range')).toHaveText('2026-11-19T06:38:28.639Z → ' + meme.fetchedAt);
  await watch.locator('#watch-evidence').click();
  expect(one).toContain(meme.commits[1].url);
  expect(one).toContain('New feature · ' + meme.commits[1].message.slice(6));
  expect(one).not.toContain(meme.commits[0].message);
  expect(await page.evaluate(saved)).toBe(firstPicks);
  expect(requests).toHaveLength(3);
  await select(empty.repo).check();
  await expect(watch.locator('#watch-result')).toBeHidden();
  await select(vite.repo).check();
  await expect(select('fixture/fourth')).toBeDisabled();
  const before = await page.evaluate(saved);
  expect(JSON.parse(before)).toEqual({ ...JSON.parse(observations), 'memediff:watch-selection:v1': JSON.stringify(reports.map(r => r.repo)) });
  await preview.click();
  await expect(card).toHaveCount(3);
  await expect(card.nth(1)).toContainText('No commits or public releases');
  await expect(card.nth(2)).toContainText('Incomplete collection');
  await expect(card.nth(2)).toContainText('Prerelease');
  expect(requests).toHaveLength(13);
  const screenshot = await watch.screenshot({ animations: 'disabled', scale: 'css' });
  await info.attach('watch-preview', { body: screenshot, contentType: 'image/png' });
  const text = await paste(page, watch, info, 'three-paste');
  const links = [[meme.commits[1], meme.commits[3], meme.commits[7]], [], [vite.releases[0], vite.commits[7], vite.commits[1]]];
  for (const [i, report] of reports.entries()) {
    const totals = 'Commits ' + report.metrics[7].commits + ' · Public releases ' + report.metrics[7].releases + (report.coverage.releases ? '' : '+');
    await expect(card.nth(i)).toContainText(totals);
    expect(text).toContain(totals);
    const urls = ['https://github.com/' + report.repo, ...links[i].map(item => item.url)];
    expect(await card.nth(i).getByRole('link').evaluateAll(nodes => nodes.map(a => a.href))).toEqual(urls);
    for (const url of urls) expect(text).toContain(url);
  }
  expect(text.match(/No commits or public releases/g)).toHaveLength(1);
  expect(text).toContain('Incomplete collection');
  expect(await page.evaluate(saved)).toBe(before);
  await watch.locator('#watch-language').selectOption('ko');
  const korean = await paste(page, watch, info, 'ko-three');
  expect(korean).toContain('커밋 24건 · 공개 릴리스 0건');
  expect(korean).toContain('기능 추가 · ' + meme.commits[1].message);
  expect(korean).toContain('버그 수정 · ' + meme.commits[7].message);
  expect(korean).toContain('수집 완료 · 커밋과 공개 릴리스 없음');
  expect(korean).toContain('공개 릴리스 1건 이상');
  expect(korean).toContain('일부만 수집');
  expect(korean).toContain('사전 릴리스 · v8.4.0-beta.2');
  expect(korean.split('\n').filter(line => line.startsWith('https://'))).toEqual(text.split('\n').filter(line => line.startsWith('https://')));
  await info.attach('ko-preview', { body: await watch.screenshot({ scale: 'css' }), contentType: 'image/png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Remove ' + empty.repo }).click();
  await expect(watch.locator('#watch-result')).toBeHidden();
  await expect(select('fixture/fourth')).toBeEnabled();
  await page.reload();
  await expect(select(meme.repo)).toBeChecked();
  await expect(watch.locator('#watch-language')).toHaveValue('ko');
  await expect(select(vite.repo)).toBeChecked();
  await expect(select(empty.repo)).toHaveCount(0);
  await expect(select('fixture/fourth')).not.toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('memediff:watch-selection:v1')))).toEqual([meme.repo, vite.repo]);
  await expect(watch.locator('#watch-result')).toBeHidden();
  expect(requests).toHaveLength(13);
});

test('Korean and English previews preserve every long release link across copyable parts without refetching', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let calls = 0;
  const links = [1, 2, 3].map(i => 'https://github.com/a/b/releases/tag/v' + i + '-'+ 'x'.repeat(1950));
  await page.clock.setFixedTime(Date.parse('2026-12-30T00:00:00Z'));
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    calls++;
    if (path.endsWith('/commits')) return route.fulfill({ json: [{
      sha: 'a'.repeat(40), commit: { message: 'feat: ' + '🌳'.repeat(100), committer: { date: '2026-12-29T01:00:00Z' } }
    }] });
    if (path.endsWith('/releases')) return route.fulfill({ json: links.slice(0, 2).map((html_url, i) => ({
      html_url, id: i + 1, tag_name: 'v' + (i + 1), name: 'Winter ' + (i + 1), published_at: '2026-12-29T00:00:00Z'
    })) });
    return route.fulfill({ json: { full_name: 'a/b', default_branch: 'main', private: false } });
  });
  const watch = await openWatch(page, info, ['a/b']);
  await watch.getByRole('checkbox').check();
  await watch.locator('#watch-language').selectOption('ko');
  expect(calls).toBe(0);
  await watch.locator('#watch-preview').click();
  await watch.locator('#watch-inspect').click();
  await expect(watch.locator('#watch-message')).toBeVisible();
  await expect(watch.locator('#watch-part option')).toHaveCount(2);
  const first = await paste(page, watch, info, 'ko-part-1');
  expect(first).toContain('[1/2]');
  expect(first).toContain('새 릴리스 · v1 · Winter 1\n' + links[0]);
  await watch.locator('#watch-part').selectOption('1');
  const second = await paste(page, watch, info, 'ko-part-2');
  expect(second).toContain('[2/2]');
  expect(second).toContain('새 릴리스 · v2 · Winter 2\n' + links[1]);
  expect(second).toContain('기능 추가 · feat: 🌳');
  for (const text of [first, second]) {
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text).toContain('커밋 1건 · 공개 릴리스 2건');
    expect(text).toContain('2026-12-23 – 12-30 UTC');
  }
  await watch.locator('#watch-language').selectOption('en');
  await expect(watch.locator('#watch-part')).toHaveValue('0');
  expect(await paste(page, watch, info, 'en-part-1')).toContain('Release · v1 · Winter 1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(calls).toBe(3);
});

test('missing repo and throttling stay visible on manual copy and stop later calls', async ({ page, diagnostics }, info) => {
  diagnostics.expectedStatuses = [404, 429];
  const requests = [];
  await page.route('https://api.github.com/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ status: requests.length === 1 ? 404 : 429, json: {}, headers: { 'retry-after': '60' } });
  });
  const watch = await openWatch(page, info, ['a/missing', 'a/limited', 'a/skip']);
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  for (const input of await watch.getByRole('checkbox').all()) await input.check();
  await watch.locator('#watch-preview').click();
  await expect(watch.getByRole('article')).toHaveCount(3);
  await expect(watch).toContainText('404');
  await expect(watch).toContainText('429');
  await expect(watch).toContainText('Skipped');
  await watch.locator('#watch-copy').click();
  const field = watch.getByLabel('Telegram text');
  await expect(field).toBeVisible();
  expect(await field.evaluate(el => el.selectionEnd - el.selectionStart)).toBe((await field.inputValue()).length);
  expect(await field.inputValue()).toMatch(/429[\s\S]*404[\s\S]*Skipped/);
  expect(await field.inputValue()).not.toMatch(/No commits|Commits 0/);
  await watch.locator('#watch-preview').click();
  await expect(watch.locator('#watch-pause')).toContainText('429');
  await expect(watch.getByRole('article').first()).toContainText('GitHub requests paused');
  expect(requests).toHaveLength(2);
});

test('exhausted anonymous quota shows its UTC reset in the pasted message', async ({ page, context, diagnostics }, info) => {
  const time = Date.parse('2026-12-16T04:06:41.839Z');
  await page.clock.setFixedTime(time);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  diagnostics.expectedStatuses = [403];
  let requests = 0;
  await page.route('https://api.github.com/**', route => {
    requests++;
    return route.fulfill({ status: 403, json: {}, headers: {
      'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.parse('2026-12-16T04:50:58Z') / 1000),
      'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-reset'
    } });
  });
  const watch = await openWatch(page, info, ['dnfl1999/memediff']);
  await watch.getByRole('checkbox').check();
  await watch.locator('#watch-preview').click();
  const text = await paste(page, watch, info, 'quota-paste');
  expect(text).toContain('GitHub API rate limit reached (403). Retry at Dec 16, 2026, 04:50:58 UTC.');
  expect(text).not.toMatch(/Commits 0|No commits/);
  expect(requests).toBe(1);
});

test('canceling a pending preview releases the existing analysis controls and leaves no stale copy', async ({ page, diagnostics }, info) => {
  diagnostics.allowApiAbort = true;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('https://api.github.com/**', async route => {
    await pending;
    await route.abort().catch(() => {});
  });
  const watch = await openWatch(page, info, ['a/b']);
  await watch.getByRole('checkbox').check();
  await watch.locator('#watch-preview').click();
  try {
    await expect(page.locator('#analyze')).toBeDisabled();
    await watch.locator('#watch-cancel').click();
    await expect(watch.locator('#watch-note')).toContainText('canceled');
    await expect(page.locator('#analyze')).toBeEnabled();
    await expect(watch.locator('#watch-preview')).toBeEnabled();
    await expect(watch.locator('#watch-copy')).toBeHidden();
  } finally { release(); }
});

test('quick selection, long names and denied clipboard preserve readable evidence without another lookup', async ({ page }, info) => {
  const repos = ['x'.repeat(39) + '/' + 'y'.repeat(100), 'a/second', 'a/third', 'a/fourth'];
  let calls = 0;
  const times = [];
  const now = Date.parse('2026-12-10T12:03:24.005Z');
  await page.clock.setFixedTime(now);
  await page.route('https://api.github.com/**', route => {
    calls++;
    const url = new URL(route.request().url());
    const repo = url.pathname.split('/').slice(2, 4).join('/');
    if (url.pathname.endsWith('/releases')) return route.fulfill({ json: [{
      name: 'Winter ' + 'long'.repeat(120), tag_name: 'v4.5.6', id: 5,
      published_at: new Date(now - 1).toISOString(), html_url: 'https://github.com/' + repo + '/releases/tag/v4.5.6'
    }] });
    if (url.pathname.endsWith('/commits')) {
      times.push([url.searchParams.get('since'), url.searchParams.get('until')]);
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: { full_name: repo, private: false, default_branch: 'main' } });
  });
  const watch = await openWatch(page, info, repos);
  const select = watch.getByRole('button', { name: 'Select first 3' });
  await select.click();
  await expect(watch.locator('input:checked')).toHaveCount(3);
  await watch.getByRole('button', { name: 'Clear picks' }).click();
  await expect(watch.locator('input:checked')).toHaveCount(0);
  await select.click();
  await page.reload();
  await expect(watch.locator('input:checked')).toHaveCount(3);
  expect(calls).toBe(0);
  await watch.locator('#watch-preview').click();
  await expect(watch.getByRole('article')).toHaveCount(3);
  expect(times).toEqual(Array(3).fill(['2026-12-03T12:03:24Z', '2026-12-10T12:03:25Z']));
  await expect(watch.locator('#watch-range')).toHaveText('2026-12-03T12:03:24.005Z → 2026-12-10T12:03:24.005Z');
  await expect(watch.getByRole('article').first()).toContainText('v4.5.6 · Winter');
  await expect(watch.getByRole('article').first()).toContainText('…');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => { throw new DOMException('blocked', 'NotAllowedError'); } }
  }));
  await watch.locator('#watch-copy').click();
  const field = watch.getByLabel('Telegram text');
  await expect(field).toBeFocused();
  expect(await field.evaluate(el => el.selectionEnd - el.selectionStart)).toBe((await field.inputValue()).length);
  expect(await field.inputValue()).toContain('https://github.com/' + repos[0] + '/releases/tag/v4.5.6');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(calls).toBe(9);
  await info.attach('long-preview', { body: await watch.screenshot({ scale: 'css' }), contentType: 'image/png' });
});

test('a partial retry keeps the previous complete preview, and both copy independently of the saved observation', async ({ page, context, diagnostics }, info) => {
  diagnostics.expectedStatuses = [502];
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let fail = false, calls = 0;
  await page.route('https://api.github.com/**', route => {
    calls++;
    const path = new URL(route.request().url()).pathname;
    if (fail && path.endsWith('/releases')) return route.fulfill({ status: 502, json: {} });
    return route.fulfill({ json: path.endsWith('/a/b') ? { full_name: 'a/b', default_branch: 'main', private: false } : [] });
  });
  const watch = await openWatch(page, info, ['a/b']);
  await page.getByRole('button', { name: 'Analyze a/b', exact: true }).click();
  await expect(page.locator('#watchlist')).toContainText('Saved 7-day observation');
  await watch.getByRole('checkbox').check();
  const before = await page.evaluate(saved);
  await watch.locator('#watch-preview').click();
  const text = await paste(page, watch, info, 'complete');
  expect(text).toContain('No commits or public releases');
  fail = true;
  await watch.locator('#watch-preview').click();
  const partial = await paste(page, watch, info, 'partial');
  expect(partial).toContain('Public releases Unknown');
  expect(partial).not.toContain('No commits or public releases');
  await watch.getByRole('button', { name: 'View last complete preview' }).click();
  expect(await paste(page, watch, info, 'previous')).toBe(text);
  await watch.getByRole('button', { name: 'View latest attempt' }).click();
  expect(await watch.locator('#watch-message').inputValue()).toBe(partial);
  expect(await page.evaluate(saved)).toBe(before);
  expect(calls).toBe(9);
});

test('returning to Watch after a week flags the old preview without refreshing or changing the message', async ({ page }, info) => {
  const start = Date.parse('2026-12-10T10:00:00Z');
  await page.clock.setFixedTime(start);
  const calls = [];
  await page.route('https://api.github.com/**', route => {
    const path = new URL(route.request().url()).pathname;
    calls.push(path);
    return route.fulfill({ json: path.endsWith('/a/b') ? { full_name: 'a/b', private: false, default_branch: 'main' } : [] });
  });
  const watch = await openWatch(page, info, ['a/b']);
  await watch.getByRole('checkbox', { name: 'a/b' }).check();
  await watch.locator('#watch-preview').click();
  const note = watch.locator('#watch-note');
  await expect(note).toHaveText('Summary ready.');
  const original = await watch.locator('#watch-message').inputValue();
  const before = await page.evaluate(saved);
  const week = 7 * 86400000;
  await page.clock.setFixedTime(start + week);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(note).toHaveText('Summary ready.');
  await page.clock.setFixedTime(start + week + 1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(note).toContainText('over 7 days old');
  await expect(watch.locator('#watch-message')).toHaveValue(original);
  expect(await page.evaluate(saved)).toBe(before);
  expect(calls).toHaveLength(3);
  await watch.locator('#watch-language').selectOption('ko');
  await expect(note).toContainText('over 7 days old');
  await watch.locator('#watch-preview').click();
  await expect(note).toHaveText('Summary ready.');
  expect(calls).toHaveLength(6);
});
