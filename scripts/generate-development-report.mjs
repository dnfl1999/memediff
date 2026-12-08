import { createHash } from 'node:crypto';
import { open, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { MAX_IMPORT_BYTES } from '../src/import.js';
import { parseUntrustedJSON } from '../src/local-json.js';
import { renderDevelopmentEvidenceJson, summarizeDevelopmentReport } from './development-report-data.mjs';
import { renderDevelopmentReport } from './development-report-html.mjs';

const usage = `Usage: node scripts/generate-development-report.mjs [options] CURRENT.json [...]

Build an English HTML report or machine-readable evidence from public-repository MemeDiff exports.

  --title TITLE        HTML report heading
  --start UTC          Start date (YYYY-MM-DD) or precise UTC timestamp. Use with --end.
  --end UTC            End date or UTC timestamp, inclusive. Default is the shared window.
  --previous FILE      Earlier export for a selected repository. Repeat as needed.
  --format html|json   Output format. Defaults to HTML.
  --full-evidence      With JSON, include every archived record in the selected window.
  --output FILE        Create a new file. Without this option, write to stdout.
  --help               Show this usage guide.
`;

async function readObservation(path) {
  const source = basename(path);
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_IMPORT_BYTES) {
      throw new Error('Choose a non-empty regular MemeDiff JSON export up to 2 MiB.');
    }
    const buffer = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length !== stat.size) throw new Error('The archive changed while it was being read.');
    const bytes = buffer.subarray(0, length);
    const snapshot = parseUntrustedJSON(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { snapshot, source, sha256 };
  } catch (error) {
    throw new Error(`${source}: ${error.message}`);
  } finally {
    await file.close();
  }
}

function repositoryKey(observation) {
  const repository = observation.snapshot?.repo;
  if (typeof repository !== 'string' || !repository) throw new Error(`${observation.source}: missing repository name.`);
  return repository.toLowerCase();
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      start: { type: 'string' },
      end: { type: 'string' },
      previous: { type: 'string', multiple: true, default: [] },
      format: { type: 'string', default: 'html' },
      'full-evidence': { type: 'boolean', default: false },
      output: { type: 'string' },
      help: { type: 'boolean', short: 'h' }
    }
  });
  if (values.help) {
    process.stdout.write(usage);
    return;
  }
  if (!positionals.length) throw new Error('Supply at least one current archive. See --help.');
  if (values.format !== 'html' && values.format !== 'json') throw new Error('Choose --format html or --format json.');
  const fullEvidence = values['full-evidence'];
  if (fullEvidence && values.format !== 'json') throw new Error('Use --full-evidence with --format json.');
  const observations = [];
  const currentByRepo = new Map();
  for (const path of positionals) {
    const observation = await readObservation(path);
    const key = repositoryKey(observation);
    if (currentByRepo.has(key)) throw new Error(`Choose one current archive for ${key}. Use --previous for the older archive.`);
    currentByRepo.set(key, observation);
    observations.push(observation);
  }
  for (const path of values.previous) {
    const previous = await readObservation(path);
    const current = currentByRepo.get(repositoryKey(previous));
    if (!current || current.previous) throw new Error(`${previous.source}: choose one earlier archive for a selected repository.`);
    current.previous = previous;
  }

  const report = summarizeDevelopmentReport({
    title: values.title ?? 'MemeDiff Development Intelligence Report',
    start: values.start,
    end: values.end,
    observations,
    fullEvidence
  });
  const output = values.format === 'json' ? renderDevelopmentEvidenceJson(report) : renderDevelopmentReport(report);
  if (values.output === undefined) {
    process.stdout.write(output);
  } else {
    await writeFile(values.output, output, { encoding: 'utf8', flag: 'wx' });
  }
}

try {
  await main();
} catch (error) {
  console.error(`Development report: ${error.message}`);
  process.exitCode = 1;
}
