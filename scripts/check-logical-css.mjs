// Fails when player CSS uses a physical direction (margin-left, right:, text-align: left, …).
// Chrome must use logical properties so it mirrors in Arabic by itself (decision 27).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const STYLES = join(ROOT, 'packages', 'player', 'src', 'styles');
const PHYSICAL = [
  /(^|[\s;{])(margin|padding|border|inset|scroll-margin|scroll-padding)-(left|right|top|bottom)\b/,
  /(^|[\s;{])(left|right|top|bottom)\s*:/,
  /(^|[\s;{])border-(top|bottom)-(left|right)-radius\b/,
  /(^|[\s;{])(text-align|float|clear)\s*:\s*(left|right)\b/,
  /(^|[\s;{])(width|height|min-width|min-height|max-width|max-height)\s*:/,
];

const problems = readdirSync(STYLES)
  .filter((name) => name.endsWith('.css'))
  .flatMap((name) => {
    const file = join(STYLES, name);
    return readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
      .split('\n')
      .flatMap((line, index) =>
        PHYSICAL.some((pattern) => pattern.test(line))
          ? [`${relative(ROOT, file)}:${index + 1}  ${line.trim()}`]
          : [],
      );
  });

if (problems.length > 0) {
  console.error('Physical CSS in the player. Use logical properties (inline/block) instead:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
