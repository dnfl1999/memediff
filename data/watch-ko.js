// Opt-in Watch output only. Never translate repository names, branch names or author text.
const labels = {
  Release: '새 릴리스', Prerelease: '사전 릴리스', 'New feature': '기능 추가', 'Bug fix': '버그 수정',
  Performance: '성능', Revert: '되돌리기', Documentation: '문서', Tests: '테스트', Automation: '자동화',
  Build: '빌드', Maintenance: '유지보수', Refactoring: '리팩터링', Commit: '커밋',
  Complete: '수집 완료', 'No commits or public releases': '커밋과 공개 릴리스 없음',
  'Collection failed': '수집 실패', 'Incomplete collection': '일부만 수집', 'API rate limit': 'API 한도 소진',
  'GitHub requests paused': 'GitHub 조회 중단', Unavailable: '조회 불가', Skipped: '조회 생략',
  'Query canceled or timed out': '조회 취소 또는 시간 초과',
  'Repository identity differs from the saved observation.': '저장된 관측과 저장소 식별자가 다름',
  'Private repository. Only public repositories are supported.': '비공개 저장소',
  'Public repository not found (404). Check the address and whether the repository is public.': '404 · 주소 또는 공개 여부 확인 필요',
  'The query was canceled or exceeded the 45-second timeout.': '조회 취소 또는 시간 초과',
  'Could not connect to GitHub. Check your network connection.': 'GitHub 연결 실패'
};
const count = value => value === 'Unknown' ? '미확인' : value.endsWith('+') ? value.slice(0, -1) + '건 이상' : value + '건';

export const korean = {
  moreReleases: '추가로 확인한 릴리스',
  days: '7일 요약', alias: '같은 저장소', branch: '기본 브랜치', previous: '이전 결과',
  coverage: '미확인 수치는 0건을 뜻하지 않습니다.',
  pause({ reason, message, until }) {
    const code = message.match(/\(\d{3}\)/)?.[0] || '';
    const title = reason === 'rate-limit' ? 'GitHub API 한도 제한' : 'GitHub 조회 중단';
    const retry = Number.isFinite(until) ? new Date(until).toISOString().replace('T', ' ').slice(0, 19) + ' UTC 이후 확인' : '접근 권한 확인 필요';
    return [title, code, retry].filter(Boolean).join(' · ');
  },
  project(p) {
    const status = p.status.split(' · ').map(part => labels[part] ?? part).join(' · ');
    const totals = p.totals && '커밋 ' + count(p.commitCount) + ' · 공개 릴리스 ' + count(p.releaseCount);
    const note = p.routine?.length ? '확인된 커밋 유형은 ' + p.routine.map(key => labels[key]).join(', ') + '뿐입니다.' : '';
    const translate = item => ({ ...item, label: labels[item.label], title: item.original || item.title });
    const highlights = p.highlights?.map(translate);
    const additionalReleases = p.additionalReleases?.map(translate);
    const branch = p.branch === 'No default branch' ? '기본 브랜치 없음' : p.branch;
    return { ...p, status, totals, note, highlights, additionalReleases, branch };
  }
};
