import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * A course made by this version, opened in the last release (`pnpm test:older`; before 0.8.8).
 * Not run in CI or by the pre-push hook. The release's own exe, kept by `pnpm release` in
 * `out/builds/<version>`, runs in a throwaway folder as `pnpm test:app` does (CLAUDE.md): its
 * projects folder, WebView2 profile and AI settings are new temp folders, and Playwright stops
 * the app it started, by process ID, when the tests end.
 */
export const OLDER_DEBUG_PORT = 9224;

process.env.HAOUA_OLDER_VERSION ??= '0.8.11';
const exe = resolve('out', 'builds', process.env.HAOUA_OLDER_VERSION, 'haoua-editor.exe');
if (!existsSync(exe)) throw new Error(`No kept build at ${exe}: pnpm release keeps each one.`);

// Read by the tests too: workers inherit the environment the config sets here.
process.env.HAOUA_OLDER_TEMP ??= mkdtempSync(join(tmpdir(), 'haoua-older-test-'));
const temp = process.env.HAOUA_OLDER_TEMP;

export default defineConfig({
  testDir: 'e2e/older',
  // The release's own code, run in a clone of its tag by pnpm test:older-code, not here.
  testIgnore: /older[\\/]code[\\/]/,
  workers: 1,
  timeout: 180_000,
  // A failed test's log is kept for 14 days (scripts/keep-failures.mjs). The window is driven
  // over CDP, not Playwright's own page, so there is no trace or screenshot to keep.
  // On a full run every test file here must have tests in it (scripts/test-files.mjs).
  reporter: [
    ['list'],
    ['./scripts/keep-failures.mjs'],
    ['./scripts/test-files-playwright.mjs', { runner: 'older' }],
  ],
  webServer: {
    command: `"${exe}"`,
    env: {
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${OLDER_DEBUG_PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: join(temp, 'webview2'),
      HAOUA_PROJECTS_DIR: join(temp, 'projects'),
      HAOUA_AI_DIR: join(temp, 'ai'),
      HAOUA_AI_PIPE: `haoua-older-test-${process.pid}`,
    },
    url: `http://127.0.0.1:${OLDER_DEBUG_PORT}/json/version`,
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
