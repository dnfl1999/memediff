import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { previewWatch, watchSelection, watchMessages, watchWindow } from '../src/watch.js';

const local = fileURLToPath(new URL('../.local/memediff-watch/', import.meta.url));

async function readOptional(path) {
  try { return await readFile(path, 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

// The simulator supplies a local archive reader here. It never uses the live CLI's fetcher or files.
export async function prepareWatch(repos, { now, weekly, fetcher, language }) {
  if (typeof fetcher !== 'function') throw new Error('Missing Watch data source.');
  if (!['en', 'ko'].includes(language)) throw new Error('Choose en or ko.');
  const data = await previewWatch(repos, { window: watchWindow(now, weekly), fetcher });
  const parts = watchMessages(data, language);
  return { complete: data.complete, period: data.period, pause: data.pause, parts, text: parts.join('\n\n') };
}

export async function runWatch(args, { directory = local, now = Date.now(), fetcher = fetch } = {}) {
  const language = args.find(arg => arg.startsWith('--lang='))?.slice(7) ?? 'en';
  if (!['en', 'ko'].includes(language)) throw new Error('Choose en or ko.');
  args = args.filter(arg => !arg.startsWith('--lang='));
  const weekly = args[0] === '--weekly';
  const repos = watchSelection(weekly ? args.slice(1) : args);
  const window = watchWindow(now, weekly);
  const cooldown = join(directory, 'pause.json');
  async function preview() {
    const pause = JSON.parse(await readOptional(cooldown));
    if (pause && (pause.until === null || now < pause.until)) return { complete: false, text: pause.message };
    const data = await prepareWatch(repos, { now, weekly, fetcher, language });
    if (data.pause) {
      await mkdir(directory, { recursive: true });
      // Infinity (authentication block) serializes as null and requires manual review.
      await writeFile(cooldown, JSON.stringify(data.pause));
    }
    return data;
  }
  if (!weekly) return preview();

  const key = createHash('sha256').update([...repos].sort().join('\n')).digest('hex').slice(0, 24);
  const suffix = language === 'en' ? '.txt' : '.ko.txt';
  const file = join(directory, new Date(window.start).toISOString().slice(0, 10) + '-' + key + suffix);
  const pending = file + '.pending';
  await mkdir(directory, { recursive: true });
  const lock = await open(pending, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('Weekly preview already running or interrupted. Check ' + pending);
    throw error;
  });
  let published = false;
  try {
    if (await readOptional(file) !== null) return { complete: true, skipped: true, text: 'Already prepared · ' + file };
    const result = await preview();
    if (!result.complete) return result;
    await lock.writeFile(result.text + '\n');
    await lock.close();
    await rename(pending, file);
    published = true;
    return { ...result, file };
  } finally {
    if (!published) {
      await lock.close();
      await unlink(pending);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runWatch(process.argv.slice(2));
    if (result.period) console.error('UTC evidence · ' + result.period);
    console.log(result.text);
    if (!result.complete) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
