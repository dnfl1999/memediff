import test from 'node:test';
import assert from 'node:assert/strict';
import {analysisLink, projectComparisonLink, repositoryLink, sharedProjectComparison, sharedRepository, sharedToken, ANALYSIS_HOME} from '../src/share.js';
import {OFFICIAL_CA} from '../src/token-data.js';
const other='11111111111111111111111111111111';
test('analysis links use the fixed official Pages path and one exact CA only',()=>{
  for(const ca of [OFFICIAL_CA,other]){const u=new URL(analysisLink(ca));assert.equal(u.origin+u.pathname,ANALYSIS_HOME);assert.deepEqual([...u.searchParams],[['ca',ca]]);assert.equal(u.hash,'');assert.equal(sharedToken(u.search),ca);}
});
test('encoded CA and encoded parameter names decode exactly once',()=>{
  assert.equal(sharedToken('?%63%61=%44'+OFFICIAL_CA.slice(1)),OFFICIAL_CA);
  assert.throws(()=>sharedToken('?ca=%2544'+OFFICIAL_CA.slice(1)));
});
test('ordinary visits and unrelated parameters do not prefill anything',()=>{
  for(const search of ['', '?utm_source=example','?redirect=https%3A%2F%2Fevil.invalid','?CA='+OFFICIAL_CA])assert.equal(sharedToken(search),null);
});
test('unrelated query values cannot change the CA or generated destination',()=>{
  const ca=sharedToken('?ca='+OFFICIAL_CA+'&repo=attacker/repo&redirect=https://evil.invalid&baseline=secret');
  assert.equal(analysisLink(ca),ANALYSIS_HOME+'?ca='+OFFICIAL_CA);
});
test('duplicate, empty, spaced and oversized shared CA queries are rejected',()=>{
  for(const q of ['?ca=','?ca','?ca='+OFFICIAL_CA+'&ca='+other,'?ca='+OFFICIAL_CA+'&%63a='+OFFICIAL_CA,'?ca=%20'+OFFICIAL_CA,'?ca='+OFFICIAL_CA+'+','?ca='+ '1'.repeat(33),'?ca='+'1'.repeat(8193)])assert.throws(()=>sharedToken(q));
});
test('malicious CA values and URLs never become links or script content',()=>{
  for(const value of ['javascript:alert(1)','https://evil.invalid/','//evil.invalid','<img src=x onerror=alert(1)>',OFFICIAL_CA+'&redirect=evil','0'.repeat(44),'\u0000'+OFFICIAL_CA,'%44'+OFFICIAL_CA.slice(1)]){assert.throws(()=>analysisLink(value));assert.throws(()=>sharedToken('?ca='+encodeURIComponent(value)));}
});
test('malformed percent encoding, wrong types and full URLs fail safely',()=>{
  for(const q of ['?ca=%','?ca=%FF',null,{},'https://evil.invalid/?ca='+OFFICIAL_CA])assert.throws(()=>sharedToken(q));
  for(const value of ['',null,{},42,undefined])assert.throws(()=>analysisLink(value));
});
test('manually pasted surrounding whitespace is normalized without changing CA case',()=>{
  assert.equal(analysisLink(' '+OFFICIAL_CA+'\n'),ANALYSIS_HOME+'?ca='+OFFICIAL_CA);
  assert.equal(new URL(analysisLink(OFFICIAL_CA)).searchParams.get('ca'),OFFICIAL_CA);
});

test('GitHub links contain one normalized repository at the official Pages path', () => {
  for (const input of [' Fixture/Project ', 'https://github.com/Fixture/Project.git']) {
    const url = new URL(repositoryLink(input));
    assert.equal(url.href, `${ANALYSIS_HOME}?repo=fixture%2Fproject`);
    assert.equal(sharedRepository(url.search), 'fixture/project');
  }
  assert.equal(sharedRepository('?%72epo=Fixture%2FProject&utm_source=example'), 'fixture/project');
  assert.equal(sharedRepository('?utm_source=example'), null);
  assert.equal(sharedRepository(`?ca=${OFFICIAL_CA}&repo=fixture%2Fproject`), null);
});

test('invalid, duplicate and non-repository shared inputs are rejected', () => {
  for (const input of [null, '', 'https://other.invalid/owner/repo', 'https://github.com/owner/repo/tree/main', 'https://github.com/owner/repo?private=1']) {
    assert.throws(() => repositoryLink(input));
  }
  for (const query of ['?repo=', '?repo=owner%252Frepo', '?repo=owner%2Frepo&%72epo=another%2Frepo', '?repo=owner%2Frepo+', '?repo=%FF']) {
    assert.throws(() => sharedRepository(query));
  }
});

test('comparison links round-trip both normalized repositories and the selected UTC period', () => {
  for (const days of [7, 30]) {
    const url = new URL(projectComparisonLink(' https://github.com/Fixture/Alpha.git ', 'fixture/BETA', days));
    assert.equal(url.origin + url.pathname, ANALYSIS_HOME);
    assert.deepEqual([...url.searchParams], [['compare', 'fixture/alpha'], ['compare', 'fixture/beta'], ['days', String(days)]]);
    assert.equal(url.hash, '#compare-projects');
    assert.deepEqual(sharedProjectComparison(url.search), {repositories: ['fixture/alpha', 'fixture/beta'], days});
    assert.equal(sharedProjectComparison(`${url.search}&repo=fixture%2Fother`), null);
    assert.equal(sharedProjectComparison(`${url.search}&ca=${OFFICIAL_CA}`), null);
  }
  assert.equal(sharedProjectComparison('?utm_source=example'), null);
});

test('comparison links reject duplicate, noncanonical and incomplete selections', () => {
  const pair = '?compare=fixture%2Falpha&compare=fixture%2Fbeta';
  for (const query of [pair, `${pair}&days=1`, `${pair}&days=7&days=30`, `${pair}&days=7&compare=fixture%2Fother`,
    '?compare=fixture%2Falpha&compare=Fixture%2FAlpha&days=7', '?compare=fixture%2Falpha&compare=https%3A%2F%2Fgithub.com%2Ffixture%2Fbeta&days=7',
    '?compare=fixture%2Falpha&compare=fixture%252Fbeta&days=7']) {
    assert.throws(() => sharedProjectComparison(query));
  }
  assert.throws(() => projectComparisonLink('fixture/alpha', 'Fixture/Alpha', 7));
  assert.throws(() => projectComparisonLink('fixture/alpha', 'fixture/beta', 14));
});
