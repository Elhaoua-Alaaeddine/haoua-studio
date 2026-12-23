import { defineConfig, devices } from '@playwright/test';

/**
 * ADL's cmi5 Content Test Suite against our packages (stage 4D, ADR 0039;
 * docs/verification/cmi5.md). `node scripts/cmi5/cmi5.mjs test` starts the harness in Docker,
 * runs this, and stops it. Not in the pre-push hook; in `pnpm verify` and CI on version tags.
 */
export default defineConfig({
  testDir: 'e2e/cmi5',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // On a full run every test file here must have tests in it (scripts/test-files.mjs).
  reporter: [
    ['list'],
    ['./scripts/keep-failures.mjs'],
    ['./scripts/test-files-playwright.mjs', { runner: 'cmi5' }],
  ],
  outputDir: 'test-results/cmi5',
  // Builds the player and packages the sample as cmi5 (e2e/.output/sample-cmi5.zip).
  globalSetup: './scripts/e2e-global-setup.mjs',
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
