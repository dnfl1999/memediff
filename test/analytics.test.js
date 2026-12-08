import assert from 'node:assert/strict';
import test from 'node:test';

async function analytics(t, { url = 'https://dnfl1999.github.io/memediff/', referrer = '', navigator = {}, optOut = false } = {}) {
  const captured = [];
  const listeners = new Map();
  const storage = new Map(optOut ? [['umami.disabled', '1']] : []);
  class ClickedLink {
    constructor(href) { this.href = href; }
    closest(selector) { return selector === 'a' ? this : null; }
    getAttribute() { return this.href; }
  }
  const globals = {
    window: {},
    location: new URL(url),
    navigator,
    Element: ClickedLink,
    document: { referrer, getElementById: () => null, addEventListener: (name, handler) => listeners.set(name, handler) },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    fetch: async (endpoint, options) => { captured.push({ endpoint, ...options, body: JSON.parse(options.body) }); }
  };
  const before = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [name, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { configurable: true, value });
  const module = new URL('../src/analytics.js', import.meta.url);
  module.search = t.name;
  const api = await import(module);
  return { ...api, captured, storage, click: (href, isTrusted = true) =>
    listeners.get('click')?.({ target: new ClickedLink(href), isTrusted }) };
}

test('home analytics sends only fixed fields and counts known evidence links as sample opens', async t => {
  const client = await analytics(t, {
    url: 'https://dnfl1999.github.io/memediff/?repo=private%2Fvalue&ca=private-token#query',
    referrer: 'https://www.producthunt.com/posts/private-path?visitor=private-id'
  });
  client.click('./cases/vite.html');
  client.click('./reports/index.html');
  client.click('./reports/index.html?contact=private');
  client.click('./cases/memediff.html?repo=private');
  client.click('#samples', false);
  client.recordAnalysis('analysis_start', 'github');
  client.recordReportDownload('png');
  await Promise.resolve();
  assert.deepEqual(client.captured.map(row => row.body.payload.name ?? 'pageview'),
    ['pageview', 'sample_open', 'sample_open', 'analysis_start', 'report_download_requested']);
  assert.ok(client.captured.every(row => row.body.payload.url === '/memediff/' &&
    row.body.payload.referrer === 'https://producthunt.com' && row.credentials === 'omit' && row.referrerPolicy === 'no-referrer'));
  assert.doesNotMatch(JSON.stringify(client.captured), /private/);
});

test('direct analysis outcomes and report requests use the existing production event contract', async t => {
  const client = await analytics(t);
  client.recordAnalysis('analysis_start', 'github');
  client.recordAnalysis('analysis_success', 'github');
  client.recordAnalysis('analysis_start', 'solana');
  client.recordAnalysis('analysis_failure', 'solana');
  client.recordReportDownload('png');
  client.recordReportDownload('json');
  client.recordAnalysis('analysis_success', 'private-value');
  client.recordAnalysis('qa_delivery_check', 'github');
  client.recordReportDownload('private-format');
  await Promise.resolve();
  const events = client.captured.slice(1);
  assert.deepEqual(events.map(({ body: { payload } }) => [payload.name, payload.data]), [
    ['analysis_start', { flow: 'github' }],
    ['analysis_success', { flow: 'github' }],
    ['analysis_start', { flow: 'solana' }],
    ['analysis_failure', { flow: 'solana' }],
    ['report_download_requested', { format: 'png' }],
    ['report_download_requested', { format: 'json' }]
  ]);
  assert.ok(events.every(({ endpoint, method, body }) => endpoint === 'https://gateway.umami.is/api/send' &&
    method === 'POST' && body.type === 'event' && body.payload.tag === 'production' && body.payload.url === '/memediff/'));
});

test('DevHunt referral records only the exact HTTPS host and omits both URLs’ private details', async t => {
  const client = await analytics(t, {
    url: 'https://dnfl1999.github.io/memediff/?ref=devhunt&repo=private%2Finput#query',
    referrer: 'https://devhunt.org/tool/private-path?visitor=private-value#private-fragment'
  });
  await Promise.resolve();
  const [{ body: { payload } }] = client.captured;
  assert.equal(payload.referrer, 'https://devhunt.org');
  assert.equal(payload.url, '/memediff/');
  assert.equal(payload.tag, 'production');
  assert.doesNotMatch(JSON.stringify(payload), /private|\?ref=/);
});

for (const referrer of ['', 'http://devhunt.org/', 'https://www.devhunt.org/', 'https://tools.devhunt.org/',
  'https://devhunt.org.example.test/', 'https://devhunt.org:8443/', 'https://hashnode.com/']) {
  test(`leaves the DevHunt campaign query unattributed for referrer ${referrer || '(missing)'}`, async t => {
    const client = await analytics(t, { url: 'https://dnfl1999.github.io/memediff/?ref=devhunt', referrer });
    await Promise.resolve();
    assert.equal(client.captured[0].body.payload.referrer, '');
  });
}

for (const [name, options] of [
  ['automation', { navigator: { webdriver: true } }],
  ['global privacy control', { navigator: { globalPrivacyControl: true } }],
  ['Do Not Track', { navigator: { doNotTrack: '1' } }],
  ['stored opt-out', { optOut: true }],
  ['opt-out link', { url: 'https://dnfl1999.github.io/memediff/?analytics=off' }],
  ['preview origin', { url: 'http://127.0.0.1:4173/' }],
  ['case URL outside current scope', { url: 'https://dnfl1999.github.io/memediff/cases/vite.html' }]
]) {
  test(`analytics excludes ${name}`, async t => {
    const client = await analytics(t, { referrer: 'https://devhunt.org/tool/memediff', ...options });
    client.click('./cases/vite.html');
    client.recordAnalysis('analysis_start', 'github');
    client.recordAnalysis('analysis_success', 'github');
    client.recordAnalysis('analysis_failure', 'github');
    client.recordReportDownload('png');
    client.recordReportDownload('json');
    await Promise.resolve();
    assert.deepEqual(client.captured, []);
    if (name === 'opt-out link') assert.equal(client.storage.get('umami.disabled'), '1');
  });
}
