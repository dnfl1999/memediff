import { searchRepositories } from './discovery.js';
import { documentedRepositories } from './project-repositories.js';
import { el as node, link } from './report-dom.js';
const $=id=>document.getElementById(id);
let busy=false;
function message(text,error=false){$('discovery-status').textContent=text;$('discovery-status').classList.toggle('error',error);}
const repositorySearch = $('repository-search');
const searchName = $('search-name');
repositorySearch.addEventListener('toggle', () => {
  if (repositorySearch.open) searchName.focus();
});
function select(repo,token){
  if($('analyze').disabled){message('Wait for the current analysis or cancel it before selecting another repository.',true);return;}
  const input = $('repo');
  const tokenInput = $('token');
  tokenInput.value = token || '';
  tokenInput.setAttribute('aria-invalid', 'false');
  input.value = repo;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  message(`Selected ${repo}. Review the repository, then select Analyze GitHub.`);
}
const documented = $('documented-repositories');
if (documented) {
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
      item.append(node('p', `${name} · ${scope}`), use, link('View on GitHub', `https://github.com/${repo}`), documentation);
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
async function run(action){
  if(busy)return;
  busy=true; $('search-submit').disabled=true;
  $('discovery-results').replaceChildren();
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
  try{await action(controller.signal);}catch(e){message(e.message,true);}
  finally{clearTimeout(timer);busy=false;$('search-submit').disabled=false;}
}
$('repo-search').addEventListener('submit',event=>{
  event.preventDefault(); run(async signal=>{
    message('Searching public GitHub repository names…');
    const result=await searchRepositories(searchName.value,{signal});
    message(`${result.items.length ? 'Choose a repository below, checking its owner and name.' : 'No public repository matches found. Try another name or enter a URL directly.'}${result.incomplete ? ' GitHub returned incomplete search results.' : ''}`);
    for(const item of result.items){
      const li=node('li',''), button=node('button',`Select ${item.repo}`);button.type='button';
      button.addEventListener('click',()=>select(item.repo,''));
      const a=link('View on GitHub ↗',`https://github.com/${item.repo}`);
      li.append(button,a,node('p',item.description),node('small',`${item.fork?'Fork · ':''}${item.archived?'Archived · ':''}Public repository`));$('discovery-results').append(li);
    }
  });
});
