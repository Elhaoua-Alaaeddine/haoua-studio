import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * Generates docs/verification/arabic-labels.html (30 Nov follow-up): every player label and
 * message in English and Arabic, each with a screenshot of it in place, for the native speaker's
 * one sitting. `pnpm labels:arabic`. Not a test of the player: e2e covers that.
 */
export default defineConfig({
  ...base,
  testDir: 'e2e/labels',
  workers: 1,
  timeout: 120_000,
  outputDir: 'test-results/labels',
  reporter: [
    ['list'],
    ['./scripts/keep-failures.mjs'],
    ['./scripts/test-files-playwright.mjs', { runner: 'labels' }],
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
