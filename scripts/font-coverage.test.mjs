import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { generated } from './font-coverage.mjs';

// Added languages (ADR 0053): the check before publishing reads which letters each course font
// shows from a generated file, which must match the fonts that ship.
it('the course fonts’ coverage file matches the fonts', async () => {
  const file = readFileSync(new URL('../packages/schema/src/font-coverage.json', import.meta.url));
  expect(file.toString('utf8')).toBe(await generated());
});
