// Reads what Moodle recorded, through scripts/moodle/moodle.mjs (plain JS: the e2e sources
// have no Node types; moodle-cli.d.mts gives the types).
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

export const MOODLE_VERSION = process.env.HAOUA_MOODLE ?? '4.5';
export const MOODLE_URL = `http://localhost:${MOODLE_VERSION === '5.3' ? 8053 : 8045}`;

export function moodleReport(activity) {
  const out = execFileSync(
    process.execPath,
    [join(ROOT, 'scripts', 'moodle', 'moodle.mjs'), 'report', MOODLE_VERSION, activity],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  // Docker prints its own lines first; the report is the JSON object at the end.
  return JSON.parse(out.slice(out.indexOf('{')));
}

/** Where a screenshot for the user goes: out/moodle/<version>/<name> (out/ is not committed). */
export function screenshotPath(name) {
  const dir = join(ROOT, 'out', 'moodle', MOODLE_VERSION);
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}
