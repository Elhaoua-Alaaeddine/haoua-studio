// `pnpm verify`: everything CI runs that can run on this PC, and the checks CI can't run, in one
// command (docs/ci.md). Run it at the end of each stage and before any release; the pre-push hook
// keeps running the quick checks on every push.
//
//   pnpm verify            in this checkout, as it is
//   pnpm verify --fresh    in a fresh clone of this repository's HEAD, in a temp folder, so a file
//                          missing from git fails there (the way to run it at the end of a stage)
//
// The steps: lint, typecheck and unit tests; Rust formatting, clippy, tests with Haoua's FFmpeg
// and crate licences; Playwright in Chromium, Firefox, WebKit, Chrome and Edge, and the player
// bundle's boundary; the real desktop app (`pnpm test:app`); ADL's cmi5 Content Test Suite;
// Moodle 4.5 and 5.3, SCORM and cmi5. Every step runs
// even when an earlier one fails, so one run shows everything that needs fixing.
//
// Without Docker (not installed on this PC, user 23 Dec 2026), the cmi5 and Moodle steps are
// skipped and marked "skipped, needs Docker", never "passed": run CI's on-demand jobs on the
// same commit instead (gh workflow run ci.yml --ref main).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describeSample, runWatched, watchPorts } from './port-watch.mjs';
import { verifySummary } from './verify-summary.mjs';

const HERE = resolve(import.meta.dirname, '..');
const fresh = process.argv.includes('--fresh');
/** The clone and its Rust build folder. The build folder is kept between runs to save time. */
// The long form of the temp folder: under its short form (C:\Users\ADMINI~1), Vitest can't find
// some test files by path ("Cannot find module '/src/…'"; 23 Dec 2026).
const VERIFY = join(realpathSync.native(tmpdir()), 'haoua-verify');
const ROOT = fresh ? join(VERIFY, 'repo') : HERE;
const GH = existsSync('C:\\Program Files\\GitHub CLI\\gh.exe')
  ? 'C:\\Program Files\\GitHub CLI\\gh.exe'
  : 'gh';

const env = {
  ...process.env,
  // As on CI: Playwright starts its own servers (never one left running from another
  // checkout), refuses test.only and keeps traces of failures.
  CI: 'true',
  // Haoua's FFmpeg must be there, so the media tests run rather than skip.
  HAOUA_REQUIRE_FFMPEG: '1',
  // Every test file in the repository must run: Vitest and each Playwright config fail a run
  // that didn't find one of theirs (scripts/test-files.mjs, user, 23 Dec 2026).
  HAOUA_ALL_TEST_FILES: '1',
  // Failed tests' details are kept in this checkout, not the clone the next run replaces
  // (scripts/keep-failures.mjs).
  HAOUA_FAILURES_DIR: join(HERE, 'e2e', '.output', 'failures'),
  ...(fresh ? { CARGO_TARGET_DIR: join(VERIFY, 'target') } : {}),
};

const run = (command, args, options = {}) =>
  spawnSync(command, args, { cwd: ROOT, env, stdio: 'inherit', shell: true, ...options }).status ===
  0;

/**
 * Ports the test servers, the app and the Moodle sites need. All below 49152, Windows' dynamic
 * range: Hyper-V and Docker reserve blocks of that range, which move with restarts, and on
 * 13 Dec one covered the cmi5 harness's ports, 63380 to 63399 then.
 */
const PORTS = {
  1420: 'the editor',
  5174: 'the player',
  5175: 'the test LMS',
  5176: 'the editor page',
  9223: "the app's WebView2",
  8045: 'Moodle 4.5',
  8053: 'Moodle 5.3',
  43380: 'the cmi5 LRS',
  43390: "the cmi5 test suite's address",
  43398: 'the cmi5 player',
  43399: 'the cmi5 test suite',
};

const free = (port) =>
  new Promise((done) => {
    const server = createServer();
    server.once('error', () => done(false));
    server.listen(port, '127.0.0.1', () => server.close(() => done(true)));
  });

/** Docker runs the cmi5 test suite and Moodle; without it, those steps are skipped. */
const docker = spawnSync('docker', ['info'], { stdio: 'ignore', shell: true }).status === 0;

async function prerequisites() {
  const problems = [];
  for (const [port, what] of Object.entries(PORTS)) {
    if (!(await free(Number(port))))
      problems.push(`Port ${port} (${what}) is in use. Close what holds it.`);
  }
  if (spawnSync('cargo', ['--version'], { stdio: 'ignore', shell: true }).status !== 0)
    problems.push('cargo is not on PATH (add %USERPROFILE%\\.cargo\\bin).');
  if (spawnSync(GH, ['auth', 'status'], { stdio: 'ignore' }).status !== 0)
    problems.push(
      "The GitHub CLI isn't signed in. It fetches Haoua's FFmpeg build (gh auth login).",
    );
  return problems;
}

function cloneFresh() {
  const dirty = execFileSync('git', ['status', '--porcelain'], {
    cwd: HERE,
    encoding: 'utf8',
  }).trim();
  if (dirty) console.log('Uncommitted changes are not in the fresh clone: it checks HEAD.\n');
  rmSync(ROOT, { recursive: true, force: true });
  mkdirSync(VERIFY, { recursive: true });
  execFileSync('git', ['clone', '--quiet', '--no-hardlinks', HERE, ROOT], { stdio: 'inherit' });
  // The clone's origin is this folder; GitHub's own address lets the GitHub CLI find the repo's
  // releases (Haoua's FFmpeg build).
  const origin = execFileSync('git', ['remote', 'get-url', 'origin'], {
    cwd: HERE,
    encoding: 'utf8',
  }).trim();
  execFileSync('git', ['remote', 'set-url', 'origin', origin], { cwd: ROOT });
  const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  console.log(`Fresh clone of ${head.trim()} in ${ROOT}`);
  return run('pnpm', ['install', '--frozen-lockfile']);
}

const STEPS = [
  ['Lint', [['pnpm', ['lint']]]],
  ['Typecheck', [['pnpm', ['typecheck']]]],
  ['Unit tests', [['pnpm', ['test']]]],
  [
    'Rust',
    [
      ['cargo', ['fmt', '--all', '--check']],
      ['cargo', ['clippy', '--workspace', '--all-targets', '--', '-D', 'warnings']],
      ['node', ['scripts/fetch-ffmpeg.mjs']],
      ['cargo', ['test', '--workspace']],
      ['node', ['scripts/check-licences.mjs', '--rust']],
    ],
  ],
  [
    'Playwright, all browsers',
    [
      ['pnpm', ['exec', 'playwright', 'install', 'chromium', 'firefox', 'webkit']],
      ['pnpm', ['e2e']],
      // The e2e setup built the player: its bundle must not contain Yjs (ADR 0001).
      ['node', ['scripts/check-player-boundary.mjs', '--bundle']],
    ],
  ],
  ['Real app', [['pnpm', ['test:app']]]],
  // ADL's cmi5 Content Test Suite against our packages (stage 4D).
  ['cmi5 conformance', [['node', ['scripts/cmi5/cmi5.mjs', 'test']]], 'Docker'],
  // SCORM and, with ADL's cmi5 plugin, player and an LRS, cmi5 (stage 4D).
  ['Moodle 4.5 and 5.3', [['node', ['scripts/moodle/moodle.mjs', 'test', 'all']]], 'Docker'],
];

const problems = await prerequisites();
if (problems.length) {
  console.error(`pnpm verify can't start:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (!docker)
  console.log(
    "Docker isn't running or isn't installed: the cmi5 and Moodle steps will be skipped, marked 'skipped, needs Docker'.\n",
  );
if (fresh && !cloneFresh()) {
  console.error('pnpm install failed in the fresh clone.');
  process.exit(1);
}

// Which processes hold the most ports, all through the run: when ports run out, the step that
// suffered says so and names them (user, 12 Dec 2026; scripts/port-watch.mjs).
const ports = watchPorts();
const results = [];
for (const [name, commands, needs] of STEPS) {
  console.log(`\n=== ${name} ===`);
  if (needs === 'Docker' && !docker) {
    console.log('skipped, needs Docker');
    results.push({ name, status: 'skipped', needs, time: 0 });
    continue;
  }
  const started = Date.now();
  // Within a step, a failed command stops that step; the next step still runs.
  let passed = true;
  for (const [command, args] of commands) {
    passed = await runWatched(ports, command, args, { cwd: ROOT, env, shell: true });
    if (!passed) break;
  }
  results.push({ name, status: passed ? 'passed' : 'failed', time: Date.now() - started });
}
await ports.stop();

const summary = verifySummary(results);
console.log(`\n${summary.lines.join('\n')}`);
const peak = ports.peak();
if (peak) console.log(`\nPorts: the fullest moment was ${describeSample(peak)}`);
if (fresh) console.log(`\nThe clone stays in ${ROOT} until the next run.`);
if (summary.failed) process.exit(1);
