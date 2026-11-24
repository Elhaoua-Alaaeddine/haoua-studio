// The cmi5 test harness (stage 4D, ADR 0039; docs/verification/cmi5.md): ADL's cmi5 Content
// Test Suite and player, the SQL LRS and MySQL in Docker (scripts/cmi5/compose.cmi5.yml).
//
//   node scripts/cmi5/cmi5.mjs up      build and start the suite (http://localhost:63390)
//   node scripts/cmi5/cmi5.mjs test    start it fresh, run e2e/cmi5 against it, remove it
//   node scripts/cmi5/cmi5.mjs down    stop and remove it, with its data
//
// Test-only tools, never shipped; images pinned by digest. The Moodle harness starts the same
// player and LRS next to Moodle (scripts/moodle/moodle.mjs).
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const SCRIPTS = join(ROOT, 'scripts', 'cmi5');
const PROJECT = 'haoua-cmi5';
export const PROXY_PORT = 63390;

/** The environment the compose file reads: the player behind the proxy, with the suite. */
export function cmi5Env(extra = {}) {
  return {
    ...process.env,
    HAOUA_CMI5_SCRIPTS: SCRIPTS,
    HAOUA_PLAYER_ROOT: '/cmi5/player',
    HAOUA_PLAYER_PUBLIC: `http://cmi5.localhost:${PROXY_PORT}/cmi5/player`,
    ...extra,
  };
}

function compose(args, env = cmi5Env()) {
  const result = spawnSync(
    'docker',
    [
      'compose',
      '-p',
      PROJECT,
      '-f',
      join(SCRIPTS, 'compose.cmi5.yml'),
      '--profile',
      'cts',
      ...args,
    ],
    { cwd: ROOT, env, stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error(`docker compose ${args.join(' ')} failed`);
}

function dockerRunning() {
  return spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
}

/** Waits until the suite answers. */
async function waitForSuite() {
  for (let i = 0; i < 90; i++) {
    try {
      const response = await fetch('http://127.0.0.1:63399/');
      if (response.status < 500) return;
    } catch {
      // Not up yet.
    }
    await new Promise((done) => setTimeout(done, 2000));
  }
  throw new Error('The cmi5 Content Test Suite did not start.');
}

async function up() {
  if (!dockerRunning()) throw new Error('Docker Desktop is not running. Start it, then try again.');
  compose(['up', '-d', '--build']);
  await waitForSuite();
  console.log(`The cmi5 Content Test Suite is up at http://cmi5.localhost:${PROXY_PORT}/.`);
}

function down() {
  compose(['down', '--volumes']);
}

async function test() {
  down();
  await up();
  const result = spawnSync(
    'pnpm',
    ['exec', 'playwright', 'test', '--config', 'playwright.cmi5.config.ts'],
    { cwd: ROOT, stdio: 'inherit', shell: true },
  );
  down();
  if (result.status !== 0) process.exit(1);
}

const commands = { up, down, test };
const command = commands[process.argv[2]];
if (!command) {
  console.error('Usage: node scripts/cmi5/cmi5.mjs up|test|down');
  process.exit(1);
}
try {
  await command();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
