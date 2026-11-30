import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

const branch = 'dev/github-analysis-growth';
const base = 'f696a5729222a59aa0bef34309fd9a862f5e1bd1';
const accountPolicyHeading = '## 최우선 규정 — GitHub 계정 보호';
const minimumTestMemory = 2 * 1024 ** 3;
const browserShards = 4;
const deadline = Date.now() + 23 * 60_000;
const browserCleanupTime = 30_000;
const windowsMemoryQuery = String.raw`
$ErrorActionPreference = 'Stop'
$values = @{}
$samples = (Get-Counter -Counter '\Memory\Available Bytes','\Memory\Committed Bytes','\Memory\Commit Limit').CounterSamples
foreach ($sample in $samples) {
  if ($sample.Status -eq 0 -or $sample.Status -eq 1) {
    $values[$sample.Path.Split('\')[-1]] = [long]$sample.CookedValue
  }
}
$values | ConvertTo-Json -Compress
`;
const [mode] = process.argv.slice(2);
if (!['release', 'weekly'].includes(mode)) throw new Error('Choose release or weekly maintenance.');

const workspace = await realpath(process.cwd());
const policy = await readFile(join(workspace, 'AGENTS.md'), 'utf8').catch(() => '');
const local = await realpath(join(workspace, '.local'));
if (dirname(local) !== workspace) throw new Error('The maintenance workspace must be inside MemeDiff.');
const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
const reportRoot = join(workspace, 'qa-results');
await mkdir(reportRoot, { recursive: true });
if (dirname(await realpath(reportRoot)) !== workspace) throw new Error('The maintenance reports must stay inside MemeDiff.');
const output = join(reportRoot, 'development-resume', mode + '-' + stamp);
await mkdir(output, { recursive: true });
const qaRun = 'scheduled-' + mode;
const runtimeVariables = /^(?:PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR|LANG|LANGUAGE|LC_[A-Z_]+|PROGRAMFILES(?:\(X86\))?|PROGRAMW6432|PROGRAMDATA|XDG_RUNTIME_DIR)$/i;
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => runtimeVariables.test(key)));
Object.assign(environment, {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'Never',
  QA_RUN: qaRun,
  PLAYWRIGHT_BROWSERS_PATH: join(local, 'pw-browsers')
});
const execute = promisify(execFile);

async function run(label, command, args, cwd = workspace, timeout = 30_000) {
  const allowedTime = Math.min(timeout, deadline - Date.now());
  if (allowedTime <= 0) throw new Error('the local QA time limit.');
  let result;
  try {
    result = await execute(command, args, {
      cwd, env: environment, timeout: allowedTime, maxBuffer: 4 * 1024 * 1024, windowsHide: true
    });
  } catch (error) {
    await writeFile(join(output, label + '.log'), (error.stdout ?? '') + (error.stderr ?? ''));
    throw new Error(label + ' failed (' + (error.killed ? 'time limit reached' : error.code ?? 'unavailable') + ').');
  }
  await writeFile(join(output, label + '.log'), result.stdout + result.stderr);
  return result.stdout.trim();
}

async function checkMemory(label) {
  if (process.platform !== 'win32') return;
  const sample = JSON.parse(await run('memory-' + label, 'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', windowsMemoryQuery]));
  const { 'available bytes': available, 'committed bytes': committed, 'commit limit': limit } = sample;
  if (![available, committed, limit].every(Number.isSafeInteger) || available < 0 || committed <= 0 || limit < committed) {
    throw new Error('Windows did not report valid physical and commit memory counters for ' + label + '.');
  }
  const headroom = limit - committed;
  const gib = bytes => (bytes / 1024 ** 3).toFixed(3) + ' GiB';
  records.push('- Memory at ' + label + ' · available ' + gib(available) + ' · committed ' + gib(committed) +
    ' of ' + gib(limit) + ' · commit headroom ' + gib(headroom) + '.');
  if (available < minimumTestMemory || headroom < minimumTestMemory) {
    throw new Error('the memory check for ' + label + '. Both available physical memory and commit headroom require 2 GiB.');
  }
}

const records = ['# MemeDiff development check', '', 'Run ' + mode + ' at ' + new Date().toISOString(), ''];
const listener = createServer(socket => socket.destroy());
const socket = process.platform === 'win32' ? '\\\\.\\pipe\\memediff-development-resume' : join(local, 'development-resume.sock');
let locked = false;
let snapshot = null;
try {
  if (/^## .+$/m.exec(policy)?.[0].trimEnd() !== accountPolicyHeading) {
    throw new Error('the account protection check. The first section of the root AGENTS.md must be the GitHub account protection policy.');
  }
  records.push('- Loaded the GitHub account protection policy from AGENTS.md. This run uses local sources and mocked browser QA.');
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(socket, resolve);
  });
  locked = true;
  await run('worktree', 'git', ['-c', 'core.fsmonitor=false', 'status', '--short', '--branch']);
  await checkMemory('startup');
  const head = await run('revision', 'git', ['rev-parse', '--verify', 'refs/heads/' + branch]);
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error('The development commit could not be verified.');
  records.push('- Reviewed branch ' + branch + ' at ' + head);
  await run('change-review', 'git', ['diff', '--check', base, head]);
  await run('recent-changes', 'git', ['log', '-8', '--format=%h %s', head]);
  records.push('- Scoped diff check passed. See recent-changes.log for the reviewed commits.');

  snapshot = await mkdtemp(join(local, 'memediff-resume-snapshot-'));
  const source = join(snapshot, 'source');
  const archive = join(snapshot, 'source.tar');
  await mkdir(source);
  await run('archive', 'git', ['archive', '--format=tar', '--output=' + archive, head], workspace, 90_000);
  await run('unpack', 'tar', ['-xf', archive, '-C', source], workspace, 90_000);
  await checkMemory('unit-tests');
  await run('unit-tests', process.execPath, ['--test', '--test-concurrency=1', 'test/*.test.js'], source, 120_000);
  records.push('- Unit tests passed.');
  await run('build', process.execPath, ['scripts/build.mjs'], source, 120_000);
  records.push('- Static build passed.');
  const playwright = join(workspace, 'node_modules', '@playwright', 'test', 'cli.js');
  for (let shard = 1; shard <= browserShards; shard++) {
    const label = 'browser-tests-' + shard;
    await checkMemory(label);
    const browserTime = Math.min(600_000, deadline - Date.now() - browserCleanupTime);
    if (browserTime <= 0) throw new Error('the local QA time limit before ' + label + '.');
    environment.QA_RUN = qaRun + '-' + shard;
    const results = join(source, 'qa-results', environment.QA_RUN, 'results.json');
    const savedResults = join(output, label + '.json');
    try {
      await run(label, process.execPath, [playwright, 'test', '--project=desktop', '--project=mobile',
        '--workers=1', '--shard=' + shard + '/' + browserShards, '--global-timeout=' + browserTime],
      source, browserTime + browserCleanupTime);
    } catch (error) {
      await copyFile(results, savedResults).catch(() => {});
      throw error;
    }
    await copyFile(results, savedResults);
    records.push('- Chromium test group ' + shard + ' of ' + browserShards + ' passed.');
  }
  records.push('', '## Next work', '', 'Review this local QA report under the GitHub account protection policy before any further action.');
} catch (error) {
  const message = error.code === 'EADDRINUSE' ? 'An overlapping maintenance run already holds the execution lock.' : error.message;
  records.push('- Stopped at ' + message, '', '## Next work', '', 'Review the failed step log before another attempt.');
  process.exitCode = 1;
} finally {
  if (snapshot) {
    try {
      const target = await realpath(snapshot);
      if (dirname(target) === local && basename(target).startsWith('memediff-resume-snapshot-')) {
        await rm(target, { recursive: true, force: true });
      }
    } catch {
      records.push('- Temporary snapshot cleanup needs review.');
      process.exitCode = 1;
    }
  }
  if (locked) await new Promise(resolve => listener.close(resolve));
  await writeFile(join(output, 'status.md'), records.join('\n') + '\n');
  console.log(output);
}
