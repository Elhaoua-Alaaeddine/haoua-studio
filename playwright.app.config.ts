import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Tests of the real desktop app (`pnpm test:app`), not run in CI or by the pre-push hook: they
 * start `tauri dev` and drive its WebView2 over the DevTools protocol.
 *
 * The app runs in a throwaway folder (CLAUDE.md): its projects folder and its WebView2
 * profile are new temp folders, so the author's projects and settings are never touched.
 * Playwright stops the app it started, by process ID, when the tests end.
 */
export const APP_DEBUG_PORT = 9223;

// Read by the tests too: workers inherit the environment the config sets here.
process.env.HAOUA_APP_TEMP ??= mkdtempSync(join(tmpdir(), 'haoua-app-test-'));
const temp = process.env.HAOUA_APP_TEMP;

export default defineConfig({
  testDir: 'e2e/app',
  workers: 1,
  timeout: 120_000,
  reporter: 'list',
  webServer: {
    command: 'pnpm editor',
    env: {
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${APP_DEBUG_PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: join(temp, 'webview2'),
      HAOUA_PROJECTS_DIR: join(temp, 'projects'),
    },
    url: `http://127.0.0.1:${APP_DEBUG_PORT}/json/version`,
    // The first run compiles the app.
    timeout: 900_000,
    reuseExistingServer: false,
  },
});
