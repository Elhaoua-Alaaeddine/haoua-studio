// Every dependency's licence, the whole tree (CLAUDE.md): the editor app, build tools and
// test tools may use the editor list plus the named exceptions in licences.mjs. The player
// runtime has its own, stricter check (check-player-boundary.mjs).
//
//   node scripts/check-licences.mjs          JavaScript packages, dev and test tools included
//                                            (pnpm lint)
//   node scripts/check-licences.mjs --rust   every crate in Cargo.lock (CI, Linux job)
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { editorAllows } from './licences.mjs';

const ROOT = join(import.meta.dirname, '..');
const problems = [];

const run = (command, args) =>
  execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    shell: true,
    maxBuffer: 64 * 1024 * 1024,
  });

const rust = process.argv.includes('--rust');

// JavaScript: every installed package of every workspace project, test tools included.
const listing = rust ? {} : JSON.parse(run('pnpm', ['licenses', 'list', '--json', '-r']) || '{}');
for (const [licence, packages] of Object.entries(listing)) {
  for (const { name } of packages) {
    if (!editorAllows(name, licence, { tests: true })) {
      problems.push(`npm package ${name} is ${licence}`);
    }
  }
}

// What the editor and the player ship: their run-time dependencies, where the test-only
// exceptions (axe-core) don't apply (user, 10 Nov 2026).
const shipped = rust
  ? {}
  : JSON.parse(
      run('pnpm', [
        'licenses',
        'list',
        '--json',
        '--prod',
        '--filter',
        '@haoua/editor...',
        '--filter',
        '@haoua/player...',
      ]) || '{}',
    );
for (const [licence, packages] of Object.entries(shipped)) {
  for (const { name } of packages) {
    if (!editorAllows(name, licence)) {
      problems.push(`npm package ${name} is ${licence}, and the editor or the player ships it`);
    }
  }
}

// Rust: every crate the lockfile resolves, for every platform.
if (rust) {
  const metadata = JSON.parse(run('cargo', ['metadata', '--format-version', '1', '--locked']));
  for (const crate of metadata.packages) {
    if (crate.source === null) continue; // our own crates
    const licence = crate.license ?? '';
    if (!licence) problems.push(`crate ${crate.name} ${crate.version} states no licence`);
    else if (!editorAllows(crate.name, licence)) {
      problems.push(`crate ${crate.name} ${crate.version} is ${licence}`);
    }
  }
}

if (problems.length > 0) {
  console.error('Dependencies with a licence outside the approved list (CLAUDE.md):');
  for (const problem of [...new Set(problems)].sort()) console.error(`  ${problem}`);
  console.error('Ask before adding one; the approved table is in docs/PLAN.md.');
  process.exit(1);
}
