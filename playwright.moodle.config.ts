import { defineConfig, devices } from '@playwright/test';

/**
 * The sample package in a real Moodle, run locally with moodle-docker (`pnpm test:moodle`,
 * docs/verification/moodle.md). scripts/moodle/moodle.mjs starts the Moodle version in
 * HAOUA_MOODLE and uploads the current package before running these tests; not in CI.
 */
export default defineConfig({
  testDir: 'e2e/moodle',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // On a full run every test file here must have tests in it (scripts/test-files.mjs).
  reporter: [
    ['list'],
    ['./scripts/keep-failures.mjs'],
    ['./scripts/test-files-playwright.mjs', { runner: 'moodle' }],
  ],
  outputDir: 'test-results/moodle',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1366, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
