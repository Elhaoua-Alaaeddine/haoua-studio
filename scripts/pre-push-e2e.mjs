// Part of the pre-push hook (.githooks/pre-push; docs/ci.md, ADR 0038): when a push changes
// player or app code, the Playwright suite runs in Chromium before it goes.
// Reads what git gives the hook on stdin, one line per ref:
//   <local ref> <local sha> <remote ref> <remote sha>
// The other two browsers, the real app and Moodle stay with `pnpm verify --fresh`.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runWatched, watchPorts } from './port-watch.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const ZERO = /^0+$/;

/**
 * Paths whose change can change what the browser runs: the packages, the editor, the Rust crates
 * (the packager builds the e2e packages), the tests themselves, Playwright's set-up, and the
 * dependencies.
 */
const APP_CODE = [
  /^packages\//,
  /^apps\//,
  /^crates\//,
  /^e2e\//,
  /^playwright\.config\.ts$/,
  /^scripts\/e2e-global-setup\.mjs$/,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^Cargo\.(toml|lock)$/,
];

/** The changed files that are player or app code. */
export function appCode(files) {
  return files.filter((file) => APP_CODE.some((pattern) => pattern.test(file)));
}

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return { ok: result.status === 0, out: result.stdout.trim() };
}

/**
 * The files a push changes, from the hook's stdin; null when that can't be worked out (a new
 * branch with no common history), so the suite runs to be safe.
 */
export function pushedFiles(stdin, run = git) {
  const files = new Set();
  for (const line of stdin.split('\n')) {
    const [, localSha, , remoteSha] = line.trim().split(/\s+/);
    if (!localSha || ZERO.test(localSha)) continue; // A deleted ref sends nothing.
    let base = remoteSha && !ZERO.test(remoteSha) ? remoteSha : '';
    if (base && !run(['cat-file', '-e', `${base}^{commit}`]).ok) base = '';
    if (!base) {
      const fork = run(['merge-base', localSha, 'origin/main']);
      if (!fork.ok || !fork.out) return null;
      base = fork.out;
    }
    const diff = run(['diff', '--name-only', base, localSha]);
    if (!diff.ok) return null;
    for (const file of diff.out.split('\n')) if (file) files.add(file);
  }
  return [...files];
}

async function main() {
  const files = pushedFiles(readFileSync(0, 'utf8'));
  const changed = files === null ? null : appCode(files);
  if (changed !== null && changed.length === 0) {
    console.log('pre-push: no player or app code in this push, so no Playwright run');
    return 0;
  }
  console.log(
    changed === null
      ? 'pre-push: Playwright in Chromium (what this push changes could not be worked out)'
      : `pre-push: Playwright in Chromium (${changed.length} changed files are player or app code)`,
  );
  // Watched for ports running out, as `pnpm verify` is (scripts/port-watch.mjs).
  const ports = watchPorts();
  const passed = await runWatched(ports, 'pnpm', ['-s', 'e2e', '--project=chromium'], {
    cwd: ROOT,
    shell: process.platform === 'win32',
    // The run fails if it didn't find one of the repository's test files (scripts/test-files.mjs).
    env: { ...process.env, HAOUA_ALL_TEST_FILES: '1' },
  });
  await ports.stop();
  return passed ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(await main());
