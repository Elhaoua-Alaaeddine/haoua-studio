// The older-version test's own file access (pnpm test:older), loaded through Vite in Node so the
// e2e folder's TypeScript keeps Node's types out: a file a newer version wrote into a project.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes `bytes` into the project's assets as 0.8.9 stores them, `<sha256>.<ext>`; its key. */
export function writeAsset(root, ext, bytes) {
  const key = `${createHash('sha256').update(bytes).digest('hex')}.${ext}`;
  writeFileSync(join(root, 'assets', key), bytes);
  return key;
}

/** The bytes of a project's asset, or null when it is gone. */
export function readAsset(root, key) {
  const path = join(root, 'assets', key);
  return existsSync(path) ? [...readFileSync(path)] : null;
}
