// Fails when an editor component hard-codes text users can see or hear in an attribute.
// JSX text itself is caught by Biome's noJsxLiterals rule (see biome.json).
// This runs as a script, not a Vitest test: Vitest caches import.meta.glob results on disk,
// so a glob-based test misses newly added files on developer machines.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const SOURCE_DIR = join(ROOT, 'apps', 'editor', 'src');
const VISIBLE_ATTRIBUTE = /\b(aria-label|title|placeholder|alt)="([^"]*\p{L}[^"]*)"/gu;

function componentFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return componentFiles(path);
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

const offenders = componentFiles(SOURCE_DIR).flatMap((file) =>
  readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      [...line.matchAll(VISIBLE_ATTRIBUTE)].map(
        (match) => `${relative(ROOT, file)}:${index + 1}  ${match[0]}`,
      ),
    ),
);

if (offenders.length > 0) {
  console.error('Hard-coded text in editor components. Move it to apps/editor/src/i18n/en.json:');
  for (const offender of offenders) console.error(`  ${offender}`);
  process.exit(1);
}
