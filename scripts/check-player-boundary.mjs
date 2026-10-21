// Guards the player boundary (ADR 0001): everything the player ships in a course must be
// MIT, Apache, BSD, ISC or OFL, and Yjs must never reach it. The editor and Rust lists are
// wider (CLAUDE.md); this list stays as it is.
//
//   node scripts/check-player-boundary.mjs           the player's runtime dependencies, and the
//                                                    bundle if it has been built
//   node scripts/check-player-boundary.mjs --bundle  the same, and the bundle must exist (CI,
//                                                    after the Playwright run has built it)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allowedBy, PLAYER_LICENCES } from './licences.mjs';

const ROOT = join(import.meta.dirname, '..');
const BUNDLE = join(ROOT, 'packages', 'player', 'dist', 'haoua-player.js');
const FORBIDDEN = ['yjs', 'y-prosemirror', 'y-protocols', '@haoua/schema'];
// Yjs warns with this when it is loaded twice; minifying keeps the string.
const YJS_MARKER = 'Yjs was already imported';

const problems = [];
const listing = JSON.parse(
  execFileSync('pnpm', ['licenses', 'list', '--prod', '--json', '--filter', '@haoua/player'], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: true,
  }) || '{}',
);
for (const [licence, packages] of Object.entries(listing)) {
  for (const { name } of packages) {
    if (FORBIDDEN.includes(name)) problems.push(`${name} is a runtime dependency of the player`);
    if (!allowedBy(licence, (l) => PLAYER_LICENCES.has(l))) problems.push(`${name} is ${licence}`);
  }
}

if (existsSync(BUNDLE)) {
  if (readFileSync(BUNDLE, 'utf8').includes(YJS_MARKER)) problems.push('the bundle contains Yjs');
} else if (process.argv.includes('--bundle')) {
  problems.push('the player bundle has not been built (pnpm --filter @haoua/player build)');
}

if (problems.length > 0) {
  console.error('The player boundary is broken (ADR 0001):');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
