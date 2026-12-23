import { realpathSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// The repository as Windows spells it. A terminal can start in `c:\…` (VS Code's does), and Vitest
// then matched no file to a filter such as `packages/lms`. The scripts project's own config file
// (scripts/vitest.config.mjs) is the other half: see there.
process.chdir(realpathSync.native(process.cwd()));

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/editor', 'scripts/vitest.config.mjs'],
    // On a full run (HAOUA_ALL_TEST_FILES=1), every test file of the repository's must have run
    // (scripts/test-files.mjs). GitHub's annotations as Vitest adds them by default in CI.
    reporters: [
      'default',
      ...(process.env.GITHUB_ACTIONS ? ['github-actions'] : []),
      './scripts/test-files-vitest.mjs',
    ],
  },
});
