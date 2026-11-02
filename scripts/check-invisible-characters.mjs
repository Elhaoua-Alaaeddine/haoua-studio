// Fails on raw bidi controls and other invisible characters in source and test files (user,
// 2 Nov 2026). They can make code read differently from what it does ("Trojan Source"), and
// a stray one changes what a string matches without anyone seeing it. Write them as escapes,
// such as \u2066, or build them from code points. Files named as fixtures (`*.fixture.*`, or
// in a `fixtures` folder) may hold them on purpose.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const FOLDERS = ['packages', 'apps', 'crates', 'e2e', 'scripts'];
const SKIP = new Set([
  'node_modules',
  'dist',
  'target',
  'gen',
  'test-results',
  '.output',
  '.tsbuild',
]);
const EXTENSIONS = /\.(ts|tsx|js|mjs|cjs|rs|css|html|json|svg|toml)$/;

// Built from code points, so this file has none of them itself.
const ranges = [
  [0x00ad, 0x00ad], // soft hyphen
  [0x061c, 0x061c], // Arabic letter mark
  [0x180e, 0x180e], // Mongolian vowel separator
  [0x200b, 0x200f], // zero-width space, joiners, LRM, RLM
  [0x202a, 0x202e], // bidi embeddings and overrides
  [0x2060, 0x2069], // word joiner, invisible operators, bidi isolates
  [0xfeff, 0xfeff], // zero-width no-break space (BOM)
];
const INVISIBLE = new RegExp(
  `[${ranges.map(([from, to]) => `\\u{${from.toString(16)}}-\\u{${to.toString(16)}}`).join('')}]`,
  'u',
);

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return EXTENSIONS.test(entry.name) ? [path] : [];
  });
}

const isFixture = (path) =>
  /\.fixture\./.test(path) ||
  path.split(sep).some((part) => part === 'fixtures' || part === '__fixtures__');

const offenders = [];
for (const folder of FOLDERS) {
  for (const file of files(join(ROOT, folder))) {
    if (isFixture(file)) continue;
    const text = readFileSync(file, 'utf8');
    // A byte-order mark at the very start of a file is harmless; anywhere else it is not.
    const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split('\n');
    lines.forEach((line, index) => {
      const match = INVISIBLE.exec(line);
      if (match) {
        const code = match[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
        offenders.push(`${relative(ROOT, file)}:${index + 1}:${match.index + 1}  U+${code}`);
      }
    });
  }
}

if (offenders.length > 0) {
  console.error(
    'Invisible or bidi control characters in source files. Write them as escapes (such as \\u2066):',
  );
  for (const offender of offenders) console.error(`  ${offender}`);
  process.exit(1);
}
