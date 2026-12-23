import { defineProject } from 'vitest/config';

// The release scripts' tests (rollout preparation, verify, the test-file check), a project with a
// config file of its own like the packages'. Written inline in vitest.config.ts, from a terminal in
// `c:\…` (VS Code's) its test files imported Vitest from `C:\…` while the worker ran it from
// `c:\…`: Node keeps one module per URL, so they got a second copy with no runner, and every
// `describe` failed with "Cannot read properties of undefined (reading 'config')"
// (vitest-drive-letter.test.mjs).
export default defineProject({
  test: { name: 'scripts', include: ['**/*.test.mjs'], environment: 'node' },
});
