import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Tests of the real desktop app (`pnpm test:app`), not run in CI or by the pre-push hook: they
 * start `tauri dev` and drive its WebView2 over the DevTools protocol.
 *
 * The app runs in a throwaway folder (CLAUDE.md): its projects folder and its WebView2
 * profile are new temp folders, so the author's projects and settings are never touched. The
 * author's own Haoua can stay open: the one-copy lock belongs to the profile (ADR 0064).
 * Playwright stops the app it started, by process ID, when the tests end.
 */
export const APP_DEBUG_PORT = 9223;

// Read by the tests too: workers inherit the environment the config sets here.
process.env.HAOUA_APP_TEMP ??= mkdtempSync(join(tmpdir(), 'haoua-app-test-'));
const temp = process.env.HAOUA_APP_TEMP;
process.env.HAOUA_AI_DIR ??= join(temp, 'ai');
process.env.HAOUA_AI_PIPE ??= `haoua-app-test-${process.pid}`;

export default defineConfig({
  testDir: 'e2e/app',
  workers: 1,
  timeout: 120_000,
  // A failed test's log is kept for 14 days (scripts/keep-failures.mjs). The window is driven
  // over CDP, not Playwright's own page, so there is no trace or screenshot to keep.
  // On a full run every test file here must have tests in it (scripts/test-files.mjs).
  reporter: [
    ['list'],
    ['./scripts/keep-failures.mjs'],
    ['./scripts/test-files-playwright.mjs', { runner: 'app' }],
  ],
  webServer: {
    command: 'pnpm editor',
    env: {
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${APP_DEBUG_PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: join(temp, 'webview2'),
      HAOUA_PROJECTS_DIR: join(temp, 'projects'),
      // Stage P: the AI assistant settings and the pipe are the test's own, never the author's
      // or an installed Haoua's. `--mcp` started by the tests reads the same variables.
      HAOUA_AI_DIR: process.env.HAOUA_AI_DIR,
      HAOUA_AI_PIPE: process.env.HAOUA_AI_PIPE,
    },
    url: `http://127.0.0.1:${APP_DEBUG_PORT}/json/version`,
    // The first run compiles the app.
    timeout: 900_000,
    reuseExistingServer: false,
  },
});
