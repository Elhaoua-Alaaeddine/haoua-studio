import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Filtered runs are how we debug, and VS Code's terminal starts in `c:\…`. Vitest run from there
// must find and run the tests a filter names, in the scripts project and in a package's
// (vitest.config.ts, scripts/vitest.config.mjs).
const repository = realpathSync.native(process.cwd());
const lowercase = repository.replace(/^[A-Z]:/, (drive) => drive.toLowerCase());

const vitest = (...filter) => {
  // A filtered run, so not a full one: the test-file check stays out of it.
  const env = { ...process.env, HAOUA_ALL_TEST_FILES: '' };
  const run = spawnSync(`pnpm -s vitest run ${filter.join(' ')}`, {
    cwd: lowercase,
    env,
    shell: true,
    encoding: 'utf8',
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
};

describe.runIf(process.platform === 'win32')('Vitest started from a lowercase drive letter', () => {
  it('runs the scripts project on its own', { timeout: 120_000 }, () => {
    const { status, output } = vitest('--project scripts', 'verify-summary');
    expect(output).toMatch(/Test Files {2}1 passed \(1\)/);
    expect(output).not.toContain("reading 'config'");
    expect(status).toBe(0);
  });

  it('runs the files a path filter names', { timeout: 120_000 }, () => {
    const { status, output } = vitest('packages/lms/src/index');
    expect(output).toMatch(/Test Files {2}1 passed \(1\)/);
    expect(status).toBe(0);
  });
});
