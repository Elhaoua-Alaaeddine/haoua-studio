import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/*',
      'apps/editor',
      // The release scripts (rollout preparation).
      { test: { name: 'scripts', include: ['scripts/**/*.test.mjs'], environment: 'node' } },
    ],
    // On a full run (HAOUA_ALL_TEST_FILES=1), every test file of the repository's must have run
    // (scripts/test-files.mjs). GitHub's annotations as Vitest adds them by default in CI.
    reporters: [
      'default',
      ...(process.env.GITHUB_ACTIONS ? ['github-actions'] : []),
      './scripts/test-files-vitest.mjs',
    ],
  },
});
