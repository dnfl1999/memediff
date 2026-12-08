import { dailyCommitRate } from '../src/activity-rate.js';
import { DAY, observationWindows, safeLink, utcMillis } from '../src/core.js';
import { validateImport } from '../src/import.js';
import { periodBounds } from '../src/period-comparison.js';
import { githubLogin, iso, releaseSource } from '../src/period-evidence.js';

const observedCount = (count, complete) => count > 0 || complete ? count : null;

function readObservation(value) {
  const { snapshot, source, sha256 } = value ?? {};
  if (typeof source !== 'string' || !source.trim() || source.length > 255 || /[\\/\x00-\x1f\x7f]/.test(source)) {
    throw new Error('Use a source filename without directory or control characters.');
  }
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(sha256)) {
    throw new Error('A SHA-256 digest is required for each source file.');
  }
  try {
    if (snapshot?.token !== '') {
      throw new Error('Choose a repository-only MemeDiff JSON observation with an empty token field.');
    }
    // The existing import validator checks every record and recomputes the archived totals.
    const validated = validateImport(snapshot, snapshot);
    const { start, end } = periodBounds(validated);
    return { snapshot: validated, source, sha256: sha256.toLowerCase(), start, end };
  } catch (error) {
    throw new Error(`${source}: ${error.message}`);
  }
}

function windowBoundary(value, time) {
  return utcMillis(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T${time}Z` : value);
}

function sharedWindow(observations, start, end) {
  const commonStart = Math.max(...observations.map(observation => observation.start));
  const commonEnd = Math.min(...observations.map(observation => observation.end));
  if (commonEnd <= commonStart) throw new Error('The selected repositories need a shared observation window of positive duration.');
  if (start === undefined && end === undefined) return { start: commonStart, end: commonEnd };
  const from = windowBoundary(start, '00:00:00.000');
  const through = windowBoundary(end, '23:59:59.999');
  if (!Number.isFinite(from) || !Number.isFinite(through) || through <= from) {
    throw new Error('Provide both boundaries as UTC dates (YYYY-MM-DD) or UTC ISO timestamps, with the resolved end later than the start.');
  }
  if (from < commonStart || through > commonEnd) {
    throw new Error(`The selected UTC window must fit within ${iso(commonStart)} through ${iso(commonEnd)}.`);
  }
  return { start: from, end: through };
}

function inRange(rows, start, end) {
  return rows.filter(row => {
    const time = utcMillis(row.date);
    return time >= start && time <= end;
  });
}

function collectionRequests({ snapshot, start, end }) {
  const root = `/repos/${snapshot.repo}`;
  return [...new Set(snapshot.evidence)].filter(value => {
    const safe = safeLink(value);
    if (safe !== value || safe.length > 2048 || value.includes('#')) return false;
    const url = new URL(safe);
    if (url.hostname !== 'api.github.com') return false;
    if (url.pathname === root) return !value.includes('?');
    const commitRequest = url.pathname === `${root}/commits`;
    if (!commitRequest && url.pathname !== `${root}/releases`) return false;
    const params = [...url.searchParams];
    if (new Set(url.searchParams.keys()).size !== params.length) return false;
    const fields = {
      per_page: item => item === '100',
      page: item => /^(?:[1-9]|10)$/.test(item) && Number(item) <= (commitRequest ? 10 : 5)
    };
    if (commitRequest && snapshot.branch) {
      fields.sha = item => item === snapshot.branch;
      fields.since = item => [start, Math.floor(start / 1000) * 1000].includes(utcMillis(item));
      fields.until = item => [end, Math.ceil(end / 1000) * 1000].includes(utcMillis(item));
    }
    return params.every(([key, item]) => Object.hasOwn(fields, key) && fields[key](item));
  });
}

function previousChanges(previous, current) {
  if (previous.snapshot.repo !== current.snapshot.repo || previous.snapshot.branch !== current.snapshot.branch) {
    throw new Error('A previous observation must match the current repository and branch.');
  }
  if (previous.end >= current.end) throw new Error('The previous observation cutoff must precede the current cutoff.');
  const { overlap } = observationWindows(previous.snapshot, current.snapshot);
  const overlappingRange = overlap && { start: utcMillis(overlap.start), end: utcMillis(overlap.end) };
  const followsPrevious = current.start <= previous.end + 1;
  function changes(kind, key) {
    const before = previous.snapshot[kind], after = current.snapshot[kind];
    const previousComplete = previous.snapshot.coverage[kind], currentComplete = current.snapshot.coverage[kind];
    const postCutoff = inRange(after, Math.max(previous.end + 1, current.start), current.end);
    const postCutoffComplete = followsPrevious && currentComplete;
    let sharedInOverlap = null, previousOnlyInOverlap = null, currentOnlyInOverlap = null;
    if (overlappingRange) {
      const keys = rows => new Set(inRange(rows, overlappingRange.start, overlappingRange.end).map(row => row[key]));
      const prior = keys(before), latest = keys(after);
      sharedInOverlap = [...prior].filter(id => latest.has(id)).length;
      previousOnlyInOverlap = prior.size - sharedInOverlap;
      currentOnlyInOverlap = latest.size - sharedInOverlap;
    }
    return {
      previousCount: observedCount(before.length, previousComplete),
      currentCount: observedCount(after.length, currentComplete),
      previousComplete, currentComplete, sharedInOverlap, previousOnlyInOverlap, currentOnlyInOverlap,
      postCutoff: observedCount(postCutoff.length, postCutoffComplete), postCutoffComplete
    };
  }
  return {
    observedAt: iso(previous.end), collectionStart: iso(previous.start), source: previous.source, sha256: previous.sha256,
    overlap: overlap && { start: overlap.start, end: overlap.end },
    commits: changes('commits', 'sha'), releases: changes('releases', 'id')
  };
}

function summarizeRow(observation, { start, end }, fullEvidence) {
  const { snapshot, source, sha256, previous } = observation;
  const commitRows = inRange(snapshot.commits, start, end);
  const releaseRows = inRange(snapshot.releases, start, end);
  const { commits: commitsComplete, releases: releasesComplete, maxCommits, maxReleases } = snapshot.coverage;
  const commits = observedCount(commitRows.length, commitsComplete);
  const accounts = new Set(commitRows.map(row => githubLogin(row.author)?.toLowerCase()).filter(Boolean));
  function evidenceRows(rows) {
    rows.sort((a, b) => utcMillis(b.date) - utcMillis(a.date));
    return fullEvidence ? rows : rows.slice(0, 3);
  }
  return {
    repo: snapshot.repo,
    branch: snapshot.branch,
    repositoryUrl: `https://github.com/${snapshot.repo}`,
    observedAt: iso(observation.end), collectionStart: iso(observation.start), source, sha256,
    commits,
    releases: observedCount(releaseRows.length, releasesComplete),
    prereleases: observedCount(releaseRows.filter(row => row.prerelease).length, releasesComplete),
    authors: observedCount(accounts.size, commitsComplete),
    commitsPerDay: dailyCommitRate(commits, end - start, commitsComplete),
    commitCoverage: { complete: commitsComplete, limit: maxCommits },
    releaseCoverage: { complete: releasesComplete, limit: maxReleases },
    evidence: {
      commits: evidenceRows(commitRows).map(({ sha, date, url }) => ({ sha, date, url })),
      releases: evidenceRows(releaseRows).map(({ id, date, name, prerelease, url }) => ({ id, date, name, prerelease, url: releaseSource(snapshot.repo, url) })),
      requests: collectionRequests(observation)
    },
    previous: previous && previousChanges(previous, observation)
  };
}

export function summarizeDevelopmentReport({ title = 'MemeDiff Development Intelligence Report', start, end, observations, fullEvidence = false } = {}) {
  if (typeof title !== 'string' || !title.trim() || title.length > 200 || /[\x00-\x1f\x7f]/.test(title)) {
    throw new Error('Use a non-empty report title of up to 200 characters.');
  }
  if (!Array.isArray(observations) || observations.length === 0) {
    throw new Error('Choose at least one archived GitHub observation.');
  }
  const current = observations.map(value => ({
    ...readObservation(value), previous: value.previous == null ? null : readObservation(value.previous)
  }));
  if (new Set(current.map(observation => observation.snapshot.repo)).size !== current.length) {
    throw new Error('Use one current observation per GitHub repository.');
  }
  const window = sharedWindow(current, start, end);
  return {
    title: title.trim(), start: iso(window.start), end: iso(window.end), days: (window.end - window.start) / DAY,
    evidenceScope: fullEvidence ? 'all-current-archive-records-in-window' : undefined,
    rows: current.map(observation => summarizeRow(observation, window, fullEvidence))
  };
}

export function renderDevelopmentEvidenceJson({ start, end, days, rows, evidenceScope }) {
  return `${JSON.stringify({
    format: 'memediff-development-evidence',
    schema: 1,
    source: 'archived-memediff-exports',
    window: { start, end, days },
    evidenceScope,
    rows: rows.map(row => ({
      repo: row.repo,
      repositoryUrl: row.repositoryUrl,
      branch: row.branch,
      archive: { start: row.collectionStart, observedAt: row.observedAt, sha256: row.sha256 },
      counts: {
        commits: row.commits, commitsPerDay: row.commitsPerDay, releases: row.releases,
        prereleases: row.prereleases, authors: row.authors
      },
      coverage: { commits: row.commitCoverage, releases: row.releaseCoverage },
      evidence: {
        commits: row.evidence.commits.map(({ sha, date, url }) => ({ sha, date, url })),
        releases: row.evidence.releases.map(({ id, date, prerelease, url }) => ({ id, date, prerelease, url }))
      },
      previous: row.previous && {
        archive: { start: row.previous.collectionStart, observedAt: row.previous.observedAt, sha256: row.previous.sha256 },
        overlap: row.previous.overlap,
        commits: row.previous.commits,
        releases: row.previous.releases
      }
    }))
  }, null, 2)}\n`;
}
