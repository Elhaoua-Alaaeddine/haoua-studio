// Fails when a file in samples/assets no longer matches the hash and size recorded for it in
// packages/schema/src/sample.ts, so the sample course never points at a stale asset key.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const ASSETS_DIR = join(ROOT, 'samples', 'assets');
const builder = readFileSync(join(ROOT, 'packages', 'schema', 'src', 'sample.ts'), 'utf8');

const problems = readdirSync(ASSETS_DIR).flatMap((name) => {
  const bytes = readFileSync(join(ASSETS_DIR, name));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const missing = [];
  if (!builder.includes(`sha256: '${sha256}'`)) missing.push(`sha256 ${sha256}`);
  if (!builder.includes(`bytes: ${bytes.length},`)) missing.push(`bytes ${bytes.length}`);
  return missing.length > 0 ? [`${name}: sample.ts does not record ${missing.join(' and ')}`] : [];
});

if (problems.length > 0) {
  console.error(
    'Sample assets changed. Update the asset entries in packages/schema/src/sample.ts:',
  );
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
