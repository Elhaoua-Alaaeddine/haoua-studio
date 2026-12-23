// Every test file in the repository and the runner that runs it, and the check that a full run
// found them all (user, 23 Dec 2026). A runner that can't find a file doesn't fail on it: it
// just runs the others, as when a short temp path (ADMINI~1) kept 42 of Vitest's files from
// loading. So on a full run, set by `pnpm verify`, CI and the pre-push hook with
// HAOUA_ALL_TEST_FILES=1, each runner's reporter compares the files it ran with this list and
// fails the run, naming each one it didn't find.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');

/** A test file, as Vitest and Playwright name them by default. */
export const TEST_FILE = /\.(test|spec)\.(c|m)?[jt]sx?$/;

/** Which runner runs a test file, by where it is: the first that matches. */
export const RUNNERS = [
  // The last release's own Vitest runs it, in a clone (`pnpm test:older-code`).
  ['older-code', /^e2e\/older\/code\//],
  ['older', /^e2e\/older\//],
  ['app', /^e2e\/app\//],
  ['moodle', /^e2e\/moodle\//],
  ['cmi5', /^e2e\/cmi5\//],
  ['labels', /^e2e\/labels\//],
  ['e2e', /^e2e\//],
  ['vitest', /^(packages\/[^/]+|apps\/editor|scripts)\//],
];

/** The runner of a file, by its path from the repository's root; undefined for none. */
export function runnerOf(file) {
  return RUNNERS.find(([, where]) => where.test(file))?.[0];
}

/** The repository's test files, committed or new, from its root with forward slashes. */
export function repositoryTestFiles(root = ROOT) {
  const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return listed
    .split('\n')
    .filter((file) => TEST_FILE.test(file) && existsSync(resolve(root, file)));
}

/** A path a runner gives, from the repository's root, in the repository's own spelling. */
export function fromRoot(path, root = ROOT) {
  const real = (each) => (existsSync(each) ? realpathSync.native(each) : each);
  return relative(real(root), real(resolve(root, path))).replaceAll('\\', '/');
}

/** The test files of `runner` that aren't among `found`, the paths the run gave. */
export function missingFiles(runner, found, files = repositoryTestFiles(), root = ROOT) {
  const ran = new Set(found.map((path) => fromRoot(path, root)));
  return files.filter((file) => runnerOf(file) === runner && !ran.has(file));
}

/** Whether this run must find every file: `pnpm verify`, CI and the pre-push hook say so. */
export const checkingAll = () => process.env.HAOUA_ALL_TEST_FILES === '1';

/** The message for files a run didn't find. */
export function missingMessage(runner, missing) {
  return [
    `${runner} didn't find ${missing.length} of the repository's test files, so they didn't run:`,
    ...missing.map((file) => `  ${file}`),
  ].join('\n');
}
