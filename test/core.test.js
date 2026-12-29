import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRepo, parseToken, summarize, inWindow, compareSnapshots, safeLink, DAY } from '../src/core.js';
import { fetchReport } from '../src/github.js';
import { parseImport } from '../src/import.js';
const now = Date.parse('2026-11-11T12:00:00Z');
test('repository normalization', () => { for(const v of ['OpenAI/Codex','https://github.com/OpenAI/Codex/','https://github.com/OpenAI/Codex.git','HTTPS://GitHub.com/OpenAI/Codex']) assert.equal(parseRepo(v),'openai/codex'); });
test('reject paths, credentials, deceptive hosts and script injection', () => { for(const v of ['https://github.com.evil/a/b','http://github.com/a/b','https://x@github.com/a/b','a/b/tree/main','a/..','a/<script>','https://github.com/a/b?q=x','https://github.com/a/b#x','a/%2e']) assert.throws(()=>parseRepo(v)); });
test('repository URLs reject subpaths and separators that the browser would normalize', () => {
  for (const input of ['https://github.com/other/../a/b', 'https://github.com/other/%2e%2e/a/b',
    'https://github.com/a\\b', 'https://github.com/a/\tb', 'https://github.com/a/b?',
    'https://github.com/a/b#', 'https://@github.com/a/b', 'https://github.com:443/a/b']) {
    assert.throws(() => parseRepo(input));
  }
});
test('base58 validates decoded length',()=>{ assert.equal(parseToken(''), ''); assert.equal(parseToken('11111111111111111111111111111111'),'11111111111111111111111111111111'); assert.throws(()=>parseToken('1'.repeat(33))); assert.throws(()=>parseToken('0'.repeat(32))); });
test('rolling windows include boundary, exclude future and invalid dates',()=>{ assert.ok(inWindow(new Date(now-7*DAY).toISOString(),now,7)); assert.ok(!inWindow(new Date(now-7*DAY-1).toISOString(),now,7)); assert.ok(!inWindow(new Date(now+1).toISOString(),now,30)); assert.ok(!inWindow('bad',now,30)); });
test('metrics deduplicate authors but retain unattributed count',()=>{ const c=[{date:new Date(now).toISOString(),author:'a'},{date:new Date(now).toISOString(),author:'a'},{date:new Date(now-8*DAY).toISOString(),author:null}]; const m=summarize(c,[],now); assert.deepEqual(m[7],{commits:2,releases:0,contributors:1,unattributed:0}); assert.equal(m[30].unattributed,1); });
function snapshot(overrides={}) { return {schema:1,source:'github-live',repo:'a/b',token:'',branch:'main',fetchedAt:new Date(now).toISOString(),commits:[],metrics:{30:{commits:0}},coverage:{commits:true},...overrides}; }
test('comparison isolates token, source, repo and branch',()=>{ for(const overrides of [{repo:'x/y'},{token:'x'},{branch:'dev'},{source:'demo'},{schema:2}]) assert.equal(compareSnapshots(snapshot(overrides),snapshot()),null); });
test('comparison distinguishes new observations and aged-out commits',()=>{ const old=snapshot({commits:[{sha:'old',date:new Date(now-31*DAY).toISOString()},{sha:'missing',date:new Date(now-DAY).toISOString()}]}); const current=snapshot({commits:[{sha:'new',date:new Date(now).toISOString()}]}); const d=compareSnapshots(old,current); assert.deepEqual(d.observed,['new']); assert.deepEqual(d.missing,['missing']); });
test('comparison marks incomplete collection',()=>assert.equal(compareSnapshots(snapshot({coverage:{commits:false}}),snapshot()).partial,true));
test('evidence links reject unsafe schemes and hosts',()=>{ for(const s of ['javascript:alert(1)','https://github.com.evil/a','https://user@github.com/a','data:text/html,x']) assert.equal(safeLink(s),null); assert.equal(safeLink('https://github.com/a/b'),'https://github.com/a/b'); });
const response=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers});
const info={full_name:'A/B',default_branch:'main',private:false};
const commit={sha:'a'.repeat(40),commit:{committer:{date:new Date(now).toISOString()},author:{email:'private@example.com'},message:'<img src=x onerror=alert(1)>\nbody'},author:{login:'dev'}};
test('real API adapter paginates, removes private email and preserves scope in an importable report', async () => {
  let calls = 0;
  const r = await fetchReport('a/b', '', { now, fetcher: async url => {
    calls++;
    if (!url.includes('?')) return response(info);
    if (url.includes('/releases')) return response([]);
    return new URL(url).searchParams.get('page') === '1'
      ? response([commit], 200, { link: '<https://api.github.com/next>; rel="next"' })
      : response([]);
  } });
  assert.equal(calls, 4);
  assert.equal(r.metrics[30].commits, 1);
  assert.ok(r.coverage.commits);
  assert.equal(r.evidence.length, 4);
  const saved = JSON.stringify(r);
  assert.doesNotMatch(saved, /private@example\.com/);
  assert.match(r.methodology, /Collected 2 commit pages\. The last collected commit page had no observed next-page link/);
  assert.match(r.methodology, /Collected 1 release page\./);
  assert.equal(parseImport(saved, r).methodology, r.methodology);
});
test('404 fails without fabricating a report',async()=>{await assert.rejects(fetchReport('a/b','',{fetcher:async()=>response({},404)}),/404/);});
test('renamed repositories collect from the canonical path without changing schema 1 exports', async () => {
  const paths = [];
  const result = await fetchReport('a/old-name', '', { now, fetcher: async url => {
    const path = new URL(url).pathname;
    paths.push(path);
    return response(path === '/repos/a/old-name' ? { ...info, id: 123 } : []);
  }});
  assert.equal(result.repo, 'a/b');
  assert.equal(result.repositoryId, 123);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify({ ...result })), 'repositoryId'), false);
  assert.deepEqual(paths, ['/repos/a/old-name', '/repos/a/b/commits', '/repos/a/b/releases']);
});
test('rate limit includes recovery information',async()=>{await assert.rejects(fetchReport('a/b','',{fetcher:async()=>response({},429,{'retry-after':'60'})}),/60/);});
test('partial failure is explicitly incomplete rather than zero activity',async()=>{const r=await fetchReport('a/b','',{now,fetcher:async url=>url.endsWith('/a/b')?response(info):response({},500)}); assert.equal(r.coverage.commits,false); assert.equal(r.coverage.releases,false); assert.ok(r.warnings.length);});
test('pagination cap never claims full collection', async () => {
  const r = await fetchReport('a/b', '', { now, fetcher: async url =>
    url.endsWith('/a/b') ? response(info) : url.includes('/releases') ? response([]) :
      response([commit], 200, { link: '<https://api.github.com/next>; rel="next"' })
  });
  assert.equal(r.coverage.commits, false);
  assert.equal(r.commits.length, 1);
  assert.match(r.methodology, /Collected 10 commit pages\. The last collected commit page included a next-page link/);
});
test('empty repository 409 is valid empty activity without a collected page', async () => {
  const r = await fetchReport('a/b', '', { now, fetcher: async url =>
    url.endsWith('/a/b') ? response(info) : url.includes('/commits') ? response({ message: 'Git Repository is empty.' }, 409) : response([])
  });
  assert.equal(r.metrics[30].commits, 0);
  assert.ok(r.coverage.commits);
  assert.match(r.methodology, /Collected 0 commit pages\. Next-page link unknown/);
});
test('a paused collection reports pagination from the last successfully collected page', async () => {
  const requests = [];
  const r = await fetchReport('a/b', '', { now, fetcher: async input => {
    const url = new URL(input);
    const page = url.searchParams.get('page');
    requests.push(url.pathname);
    if (url.pathname === '/repos/a/b') return response(info);
    assert.equal(url.pathname, '/repos/a/b/commits');
    return page === '1' ? response([commit], 200, { link: '<https://api.github.com/next>; rel="next"' }) : response({}, 429);
  } });
  assert.equal(r.coverage.commits, false);
  assert.equal(r.coverage.releases, false);
  assert.deepEqual(requests, ['/repos/a/b', '/repos/a/b/commits', '/repos/a/b/commits']);
  assert.match(r.methodology, /Collected 1 commit page\. The last collected commit page included a next-page link/);
  assert.match(r.methodology, /Collected 0 release pages\. Next-page link unknown/);
});
test('release window filters drafts, future and old releases',async()=>{const releases=[{id:1,published_at:new Date(now).toISOString(),name:'v1',html_url:'https://github.com/a/b/releases/tag/v1'},{id:2,draft:true,published_at:new Date(now).toISOString()},{id:3,published_at:new Date(now+DAY).toISOString()},{id:4,published_at:new Date(now-31*DAY).toISOString()}]; const r=await fetchReport('a/b','',{now,fetcher:async url=>url.endsWith('/a/b')?response(info):response(url.includes('releases')?releases:[])}); assert.equal(r.releases.length,1);});
test('abort is not converted to a partial successful report',async()=>{const controller=new AbortController();controller.abort(); await assert.rejects(fetchReport('a/b','',{signal:controller.signal,fetcher:async()=>{throw new Error('abort')}}),/45/);});

test('release duplicates across pages count once and sort by publication', async () => {
  const old = { id: 1, name: 'older', published_at: new Date(now - DAY).toISOString(), html_url: 'https://github.com/a/b/releases/tag/v1' };
  const latest = { id: 2, name: 'latest', published_at: new Date(now).toISOString(), html_url: 'https://github.com/a/b/releases/tag/v2' };
  const r = await fetchReport('a/b', '', { now, fetcher: async url => {
    if (url.endsWith('/a/b')) return response(info);
    if (url.includes('/commits')) return response([]);
    return new URL(url).searchParams.get('page') === '1'
      ? response([old], 200, { link: '<https://api.github.com/next>; rel="next"' })
      : response([old, latest]);
  }});
  assert.equal(r.metrics[30].releases, 2);
  assert.deepEqual(r.releases.map(x => x.id), [2, 1]);
});

test('partially malformed API pages retain valid observations and downgrade coverage', async () => {
  const validRelease = { id: 1, name: 'v1', html_url: 'https://github.com/A/B/releases/tag/v1',
    published_at: new Date(now).toISOString(), prerelease: false };
  const r = await fetchReport('a/b', '', { now, fetcher: async url => {
    if (url.endsWith('/a/b')) return response(info);
    if (url.includes('/commits')) return response([null, { ...commit, sha: null }, commit]);
    return response([null, { ...validRelease, id: 2, html_url: 'https://github.com/other/repo/releases/tag/v2' }, validRelease]);
  } });
  assert.deepEqual(r.commits.map(c => c.sha), [commit.sha]);
  assert.deepEqual(r.releases.map(row => row.id), [1]);
  assert.equal(r.coverage.commits, false);
  assert.equal(r.coverage.releases, false);
  assert.equal(r.metrics[30].contributors, 1);
});

test('a GitHub page exceeding the requested size preserves the limit and marks coverage incomplete', async () => {
  const commits = Array.from({ length: 101 }, (_, index) => ({
    ...commit, sha: index.toString(16).padStart(40, '0')
  }));
  const r = await fetchReport('a/b', '', { now, fetcher: async url => {
    if (url.endsWith('/a/b')) return response(info);
    return response(url.includes('/commits') ? commits : []);
  } });
  assert.equal(r.coverage.commits, false);
  assert.deepEqual(r.commits.map(row => row.sha), commits.slice(0, 100).map(row => row.sha));
});

test('release conflict is not interpreted as complete empty data', async () => {
  const r = await fetchReport('a/b', '', { now, fetcher: async url =>
    url.endsWith('/a/b') ? response(info) : url.includes('/commits') ? response([]) : response({}, 409)
  });
  assert.equal(r.coverage.releases, false);
  assert.ok(r.warnings.some(x => x.includes('409')));
});

test('commit queries encode a valid branch and use whole seconds without changing exact report bounds', async () => {
  const observed = now + 350;
  const snapshot = await fetchReport('a/b', '', { now: observed, fetcher: async raw => {
    const url = new URL(raw);
    if (url.pathname.endsWith('/commits')) {
      assert.equal(url.searchParams.get('sha'), 'topic/a+b');
      assert.equal(url.searchParams.get('since'), '2026-10-12T12:00:00Z');
      assert.equal(url.searchParams.get('until'), '2026-11-11T12:00:01Z');
      const dated = (sha, date) => ({ ...commit, sha: sha.repeat(40), commit: { committer: { date: new Date(date).toISOString() } } });
      return response([dated('b', now - 30 * DAY), dated('c', observed - 30 * DAY), dated('d', observed), dated('e', now + 1000)]);
    }
    return response(url.pathname.endsWith('/releases') ? [] : { ...info, default_branch: 'topic/a+b' });
  }});
  assert.equal(snapshot.fetchedAt, '2026-11-11T12:00:00.350Z');
  assert.equal(snapshot.since, '2026-10-12T12:00:00.350Z');
  assert.deepEqual(snapshot.commits.map(c => c.sha[0]), ['c', 'd']);
  await assert.rejects(fetchReport('a/b', '', { now: 0, fetcher: () => assert.fail('no request expected') }), /dates/);
  await assert.rejects(fetchReport('a/b', '', { now, fetcher: async url => {
    assert.match(url, /\/repos\/a\/b$/);
    return response({ ...info, default_branch: 'bad..branch' });
  }}), /default branch/);
});

for (const [name, message, status, expectedCalls, complete, headers, recover] of [
  ['recovers from the recorded upstream 422', 'The request is taking too long to process.', 422, 2, true, {}, true],
  ['keeps a repeated upstream 422 incomplete', 'The request is taking too long to process.', 422, 2, false, {}, false],
  ['never retries a validation 422', 'Validation Failed', 422, 1, false, {}, false],
  ['respects a retry delay on a 422', 'The request is taking too long to process.', 422, 1, false, {'retry-after':'60'}, false],
  ['does not retry a rate limit', 'API rate limit exceeded', 429, 1, false, {}, false],
  ['does not treat an arbitrary commit conflict as empty', 'Conflict', 409, 1, false, {}, false]
]) {
  test(name, async () => {
    const urls = [];
    const snapshot = await fetchReport('a/b', '', { now, fetcher: async url => {
      if (url.endsWith('/a/b')) return response(info);
      if (url.includes('/releases')) return response([]);
      urls.push(url);
      return recover && urls.length > 1 ? response([commit]) : response({ message }, status, headers);
    }});
    assert.equal(urls.length, expectedCalls);
    assert.equal(snapshot.coverage.commits, complete);
    assert.equal(snapshot.commits.length, complete ? 1 : 0);
    assert.equal(snapshot.evidence.filter(url => url.includes('/commits')).length, 1);
    assert.ok(snapshot.warnings.some(w => w.includes(String(status))));
    assert.match(snapshot.methodology, recover ? /Collected 1 commit page\./ : /Collected 0 commit pages\./);
  });
}

test('clone suffix normalization is case insensitive and stable when parsed again', () => {
  for (const suffix of ['.git', '.GIT', '.GiT']) {
    for (const prefix of ['Owner/Name', 'https://github.com/Owner/Name']) {
      const normalized = parseRepo(prefix + suffix);
      assert.equal(normalized, 'owner/name');
      assert.equal(parseRepo(normalized), normalized);
      assert.throws(() => parseRepo(prefix + suffix + '.git'));
    }
  }
  assert.equal(parseRepo('owner/name.git-tools'), 'owner/name.git-tools');
  assert.throws(() => parseRepo('https://github.com/Owner/.GIT'));
});

test('empty repository 409 after a collected commit page preserves observations and marks coverage incomplete', async () => {
  const requests = [];
  const r = await fetchReport('a/b', '', { now, fetcher: async input => {
    const url = new URL(input);
    const page = url.searchParams.get('page');
    requests.push([url.pathname, page]);
    if (url.pathname === '/repos/a/b') return response(info);
    if (url.pathname === '/repos/a/b/releases') return response([]);
    if (page === '1') return response([commit], 200, { link: '</next>; rel="next"' });
    return response({ message: 'Git Repository is empty.' }, 409);
  } });
  assert.deepEqual(requests, [
    ['/repos/a/b', null],
    ['/repos/a/b/commits', '1'],
    ['/repos/a/b/commits', '2'],
    ['/repos/a/b/releases', '1']
  ]);
  assert.deepEqual(r.commits.map(row => row.sha), [commit.sha]);
  assert.equal(r.metrics[30].commits, 1);
  assert.equal(r.coverage.commits, false);
  assert.equal(r.coverage.releases, true);
  assert.deepEqual(r.releases, []);
  assert.ok(r.warnings.some(warning => warning.includes('Commit collection is incomplete.')));
  assert.match(r.methodology, /Collected 1 commit page\. The last collected commit page included a next-page link/);
  assert.match(r.methodology, /Collected 1 release page\. The last collected release page had no observed next-page link/);
});

test('cancellation while reading the final release response rejects the report without further requests', async () => {
  const controller = new AbortController();
  const requests = [];
  const fetcher = async input => {
    const path = new URL(input).pathname;
    requests.push(path);
    if (path === '/repos/a/b') return response(info);
    if (path === '/repos/a/b/commits') return response([commit]);
    const releases = response([]);
    releases.json = async () => {
      controller.abort();
      return [];
    };
    return releases;
  };
  await assert.rejects(
    fetchReport('a/b', '', { now, signal: controller.signal, fetcher }),
    { message: 'The query was canceled or exceeded the 45-second timeout.' }
  );
  assert.equal(controller.signal.aborted, true);
  assert.deepEqual(requests, ['/repos/a/b', '/repos/a/b/commits', '/repos/a/b/releases']);
});

test('a rejected release body distinguishes cancellation from unreadable JSON without extra requests', async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const requests = [];
    const fetcher = async input => {
      const path = new URL(input).pathname;
      requests.push(path);
      if (path === '/repos/a/b') return response(info);
      if (path === '/repos/a/b/commits') return response([commit]);
      const releases = response([]);
      releases.json = async () => {
        if (cancel) {
          controller.abort();
          throw controller.signal.reason;
        }
        throw new SyntaxError('Invalid JSON');
      };
      return releases;
    };
    const report = fetchReport('a/b', '', { now, signal: controller.signal, fetcher });
    if (cancel) {
      await assert.rejects(report, {
        message: 'The query was canceled or exceeded the 45-second timeout.'
      });
    } else {
      const result = await report;
      assert.equal(result.coverage.commits, true);
      assert.equal(result.coverage.releases, false);
      assert.deepEqual(result.commits.map(row => row.sha), [commit.sha]);
      assert.ok(result.warnings.includes('GitHub returned an unreadable response.'));
    }
    assert.deepEqual(requests, ['/repos/a/b', '/repos/a/b/commits', '/repos/a/b/releases']);
  }
});

for (const [status, body] of [
  [403, { message: 'API rate limit exceeded.' }],
  [409, { message: 'Git Repository is empty.' }],
  [422, { message: 'The request is taking too long to process.' }],
  [200, null]
]) {
  test(`canceling a ${status} commit body stops the report before retry, fallback or release lookup`, async () => {
    const controller = new AbortController();
    const paths = [], pauses = [];
    const fetcher = async url => {
      const path = new URL(url).pathname;
      paths.push(path);
      if (path === '/repos/a/b') return response(info);
      const reply = response(body, status, status === 409 ? { 'x-ratelimit-remaining': '0' } : {});
      reply.json = async () => {
        controller.abort();
        if (!body) throw controller.signal.reason;
        return body;
      };
      return reply;
    };
    await assert.rejects(fetchReport('a/b', '', {
      now, fetcher, signal: controller.signal, onRateLimit: (_, reason) => pauses.push(reason)
    }), /canceled or exceeded/);
    assert.deepEqual(paths, ['/repos/a/b', '/repos/a/b/commits']);
    if (status === 403 || status === 409) {
      assert.deepEqual(pauses, ['rate-limit']);
      await assert.rejects(fetchReport('a/b', '', { now, fetcher }), /quota exhausted|rate limit/);
      assert.equal(paths.length, 2);
    }
  });
}
