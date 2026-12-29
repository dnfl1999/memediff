import { parseRepo } from './core.js';
import { searchRepositories } from './discovery.js';
import { el as node, link } from './report-dom.js';
const $=id=>document.getElementById(id);
let activeSearch;
let showingSelection = false;
function message(text, error = false) {
  showingSelection = false;
  $('discovery-status').textContent = text;
  $('discovery-status').classList.toggle('error', error);
}
$('repo').addEventListener('input', () => {
  if (showingSelection) message('');
});
const repositorySearch = $('repository-search');
const searchName = $('search-name');
const searchSubmit = $('search-submit');
const searchResults = $('discovery-results');
function cancelSearch() {
  activeSearch?.abort();
  activeSearch = undefined;
  searchSubmit.disabled = false;
}
searchName.addEventListener('input', () => {
  cancelSearch();
  searchSubmit.textContent = searchName.value.includes('/') ? 'Use repository' : 'Search GitHub';
  searchResults.replaceChildren();
  message('');
});
repositorySearch.addEventListener('toggle', () => {
  if (repositorySearch.open) {
    searchName.focus();
  } else if (activeSearch) {
    cancelSearch();
    message('');
  }
});
function select(repo,token){
  if($('analyze').disabled){message('Wait for the current analysis or cancel it before selecting another repository.',true);return;}
  cancelSearch();
  const input = $('repo');
  const tokenInput = $('token');
  tokenInput.value = token || '';
  tokenInput.setAttribute('aria-invalid', 'false');
  input.value = repo;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  message(`Selected ${repo}. Review the repository, then select Analyze GitHub.`);
  showingSelection = true;
}
const documented = $('documented-repositories');
function watchButton(repo) {
  const button = node('button', '+ Watch');
  button.type = 'button';
  button.className = 'watch-hit';
  button.dataset.watchRepo = repo;
  button.setAttribute('aria-label', 'Watch ' + repo);
  return button;
}
function bindDocumentedRepositories({ documentedRepositories }) {
  const results = documented.querySelector('ul');
  function renderDocumentedRepositories() {
    const matches = documentedRepositories(searchName.value);
    documented.hidden = matches.length === 0;
    results.replaceChildren(...matches.map(({ name, repo, scope, source, checked, caseStudy }) => {
      const item = node('li', '');
      const use = node('button', `Use ${repo}`);
      use.type = 'button';
      use.addEventListener('click', () => select(repo, ''));
      const documentation = node('a', 'Project documentation');
      documentation.href = source;
      documentation.target = '_blank';
      documentation.rel = 'noopener noreferrer';
      item.append(node('p', `${name} · ${scope}`), use, watchButton(repo), link('View on GitHub', `https://github.com/${repo}`), documentation);
      if (caseStudy) {
        const recorded = node('a', `Read the recorded ${name} case study`);
        recorded.href = caseStudy;
        item.append(recorded);
      }
      item.append(node('small', `Project documentation link verified ${checked}`));
      return item;
    }));
  }
  searchName.addEventListener('input', renderDocumentedRepositories);
  renderDocumentedRepositories();
}
// A cached search module can outlive the catalog during a Pages rollback.
if (documented) {
  import('./project-repositories.js').then(bindDocumentedRepositories, () => {
    documented.hidden = true;
    const help = $('search-help');
    if (help) help.textContent = 'Project documentation links are unavailable. Search GitHub by name or paste a repository URL.';
  });
}
$('repo-search').addEventListener('submit', async event => {
  event.preventDefault();
  if (activeSearch) return;
  if (searchName.value.includes('/')) {
    let repo;
    try { repo = parseRepo(searchName.value); }
    catch (error) { message(error.message, true); return; }
    select(repo, '');
    return;
  }
  const controller = new AbortController();
  activeSearch = controller;
  searchSubmit.disabled = true;
  searchResults.replaceChildren();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    message('Searching public GitHub repository names…');
    const result = await searchRepositories(searchName.value, { signal: controller.signal });
    if (activeSearch !== controller) return;
    message(`${result.items.length ? 'Choose a repository below, checking its owner and name.' : 'No public repository matches found. Try another name or enter a URL directly.'}${result.incomplete ? ' GitHub returned incomplete search results.' : ''}`);
    for(const item of result.items){
      const li=node('li',''), button=node('button',`Select ${item.repo}`);button.type='button';
      button.addEventListener('click',()=>select(item.repo,''));
      const a=link('View on GitHub ↗',`https://github.com/${item.repo}`);
      li.append(button,watchButton(item.repo),a,node('p',item.description),node('small',`${item.fork?'Fork · ':''}${item.archived?'Archived · ':''}Public repository`));searchResults.append(li);
    }
  } catch (error) {
    if (activeSearch === controller) message(error.message, true);
  } finally {
    clearTimeout(timer);
    if (activeSearch === controller) {
      activeSearch = undefined;
      searchSubmit.disabled = false;
    }
  }
});
