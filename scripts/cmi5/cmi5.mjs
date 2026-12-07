// The cmi5 test harness (stage 4D, ADR 0039; docs/verification/cmi5.md): ADL's cmi5 Content
// Test Suite and player, the SQL LRS and MySQL in Docker (scripts/cmi5/compose.cmi5.yml).
//
//   node scripts/cmi5/cmi5.mjs up      build and start the suite (http://localhost:63390)
//   node scripts/cmi5/cmi5.mjs test    start it fresh, run e2e/cmi5 against it, remove it
//   node scripts/cmi5/cmi5.mjs down    stop and remove it, with its data
//   node scripts/cmi5/cmi5.mjs lock    write the lockfiles CATAPULT's images install from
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

/**
 * Waits until the suite answers. Each try has its own time limit: while the suite starts,
 * Docker's port proxy can take the connection and never answer, and a fetch left waiting on it
 * let Node exit with the wait unsettled (7 Dec 2026, three runs of pnpm verify). A timer keeps
 * Node running until the wait ends.
 */
async function waitForSuite() {
  const keepAlive = setInterval(() => {}, 1000);
  try {
    for (let i = 0; i < 90; i++) {
      try {
        const response = await fetch('http://127.0.0.1:63399/', {
          signal: AbortSignal.timeout(5000),
        });
        if (response.status < 500) return;
      } catch {
        // Not up yet.
      }
      await new Promise((done) => setTimeout(done, 2000));
    }
    throw new Error('The cmi5 Content Test Suite did not start.');
  } finally {
    clearInterval(keepAlive);
  }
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

/**
 * CATAPULT's player and test suite services, at the pinned commit, with the node image each is
 * built on (compose.cmi5.yml). ADL's player lockfile is behind its package.json (the tar update
 * of v1.0.8), and ADL deletes the suite's lockfile, which doesn't match the code; so each gets
 * a lockfile made once here, committed in scripts/cmi5/catapult, that the images install from
 * with npm ci. Run again only to move to another CATAPULT commit.
 */
const CATAPULT = 'https://github.com/adlnet/CATAPULT.git#806c0baaa0fa99c9cb4f398ad7eb21fc5461c6e4';
const LOCKS = [
  {
    name: 'player',
    context: `${CATAPULT}:player`,
    image: 'node@sha256:f9ab18e354e6855ae56ef2b290dd225c1e51a564f87584b9bd21dd651838830e',
    // ADL's lockfile is the starting point, so everything it pins stays as it was.
    copy: 'COPY service/package.json service/package-lock.json ./',
  },
  {
    name: 'cts',
    context: `${CATAPULT}:cts`,
    image: 'node@sha256:fb6cb918cc72869bd625940f42a7d8ae035c4e786d08187b94e8b91c6a534dfd',
    copy: 'COPY service/package.json ./',
  },
];

function lock() {
  if (!dockerRunning()) throw new Error('Docker Desktop is not running. Start it, then try again.');
  for (const { name, context, image, copy } of LOCKS) {
    const dockerfile = [
      `FROM ${image} AS lock`,
      'WORKDIR /lock',
      copy,
      'RUN npm install --package-lock-only --ignore-scripts --no-audit --no-fund',
      'FROM scratch',
      'COPY --from=lock /lock/package-lock.json /package-lock.json',
      '',
    ].join('\n');
    const out = join(SCRIPTS, 'catapult', name);
    const result = spawnSync(
      'docker',
      ['buildx', 'build', '--no-cache', '-f', '-', '--output', `type=local,dest=${out}`, context],
      { cwd: ROOT, input: dockerfile, stdio: ['pipe', 'inherit', 'inherit'] },
    );
    if (result.status !== 0) throw new Error(`Making the ${name} lockfile failed.`);
    console.log(`Wrote ${join(out, 'package-lock.json')}.`);
  }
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

const commands = { up, down, test, lock };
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
