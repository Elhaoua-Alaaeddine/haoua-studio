// Added languages (ADR 0053): writes which letters each course font can show, read from the
// fonts' own character maps, so the check before publishing can list letters a language's text
// uses that its font would show as empty boxes. Each family is the union of its files, each
// limited to its unicode-range in fonts.css, as browsers use them.
//
//   node scripts/font-coverage.mjs           writes packages/schema/src/font-coverage.json
//   node scripts/font-coverage.mjs --check   fails if that file isn't current
//
// The file is generated, so Biome leaves it alone: one line per family, ranges as [from, to].
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import {
  cmapTable,
  coverageOf,
  intersect,
  merge,
  unicodeRange,
} from '../packages/schema/src/font-coverage.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontsDir = join(root, 'packages/player/fonts');
const output = join(root, 'packages/schema/src/font-coverage.json');

const unpack = {
  inflate: (bytes) => new Uint8Array(inflateSync(bytes)),
  brotli: (bytes) => new Uint8Array(brotliDecompressSync(bytes)),
};

/** Each family's coverage, as sorted inclusive ranges. */
export async function familyCoverage() {
  const css = readFileSync(join(fontsDir, 'fonts.css'), 'utf8');
  const families = new Map();
  for (const [, block] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const family = /font-family:\s*"([^"]+)"/.exec(block)?.[1];
    const src = /src:\s*url\("([^"]+)"\)/.exec(block)?.[1];
    const range = /unicode-range:([^;]+);/.exec(block)?.[1];
    if (!family || !src) continue;
    const table = await cmapTable(new Uint8Array(readFileSync(join(fontsDir, src))), unpack);
    if (!table) throw new Error(`${src} has no character map.`);
    let coverage = coverageOf(table);
    if (range) coverage = intersect(coverage, unicodeRange(range));
    families.set(family, merge([...(families.get(family) ?? []), ...coverage]));
  }
  return new Map([...families].sort(([a], [b]) => a.localeCompare(b)));
}

/** The generated file's text. */
export async function generated() {
  const lines = [];
  for (const [family, coverage] of await familyCoverage()) {
    lines.push(`  ${JSON.stringify(family)}: ${JSON.stringify(coverage)}`);
  }
  return `{\n${lines.join(',\n')}\n}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = await generated();
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== text) {
      console.error('font-coverage.json is out of date: run node scripts/font-coverage.mjs');
      process.exit(1);
    }
  } else {
    writeFileSync(output, text);
    console.log(`Wrote ${output}`);
  }
}
