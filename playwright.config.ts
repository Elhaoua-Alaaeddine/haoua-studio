import { defineConfig, devices } from '@playwright/test';

// Every test server listens on 127.0.0.1 only, as the test LMS always has: "localhost" can
// mean IPv6 or IPv4 on Windows, and one page load was refused in CI (3 Nov).
const PLAYER_DEV = 'http://127.0.0.1:5174';
export const TEST_LMS = 'http://127.0.0.1:5175';
/** The editor in a plain browser, on its in-memory platform (apps/editor/src/main.tsx). */
export const EDITOR = 'http://127.0.0.1:5176';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  // No retries, in CI either: a test that passes on a second try hides a flaky test, and
  // flaky tests teach everyone to ignore red runs (user, 3 Nov).
  retries: 0,
  // Three browsers at once need memory; more workers made Firefox time out on a 16 GB laptop.
  workers: 2,
  // Every failed test's trace, screenshot and log are kept for 14 days in
  // e2e/.output/failures/<day>/, so the next run doesn't clear them (scripts/keep-failures.mjs).
  reporter: [
    ['list'],
    ...(process.env.CI ? [['html', { open: 'never' }] as const] : []),
    ['./scripts/keep-failures.mjs'],
    // On a full run every test file here must have tests in it (scripts/test-files.mjs).
    ['./scripts/test-files-playwright.mjs', { runner: 'e2e' }],
  ],
  // Builds the player bundle and packages the sample course for the LMS tests.
  globalSetup: './scripts/e2e-global-setup.mjs',
  // A failing test keeps its trace and a screenshot, here as in CI, so a failure that doesn't
  // happen again can still be explained (a blank editor page in CI, 4 Nov; a groups test in a
  // full run here, 18 Dec).
  use: { baseURL: PLAYER_DEV, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // Both pages are built first and served as files, not from Vite's dev server (12 Nov). The
  // dev server sends one request per source module: on the CI runner one failed with
  // ERR_NO_BUFFER_SPACE and the player never loaded. And the editor's development build is
  // about three times slower per key typed than the build people install (66 ms against
  // 24 ms here), which took a test that types a sentence past its 30 s in CI. Built, the tests
  // exercise the code as it ships.
  webServer: [
    {
      // The player's dev page plays the golden sample course (packages/player/dev).
      command: [
        'pnpm --filter @haoua/player exec vite build -c vite.dev-page.config.ts',
        'pnpm --filter @haoua/player exec vite preview -c vite.dev-page.config.ts --host 127.0.0.1 --port 5174 --strictPort',
      ].join(' && '),
      url: `${PLAYER_DEV}/dev/index.html`,
      timeout: 180_000,
      // In the log, so a server that stops or restarts mid-run shows why.
      stdout: 'pipe',
      reuseExistingServer: !process.env.CI,
    },
    {
      // A test LMS (scorm-again) hosting the packaged sample course, as a real LMS would.
      command: [
        'node scripts/serve-static.mjs 5175',
        'harness=e2e/lms',
        'scorm-again=node_modules/scorm-again/dist',
        'package=e2e/.output/sample-scorm2004',
        'package12=e2e/.output/sample-scorm12',
        'package-cmi5=e2e/.output/sample-cmi5',
        // The editor's preview page, on an origin other than the editor's (ADR 0010).
        'preview=e2e/.output/preview',
      ].join(' '),
      url: `${TEST_LMS}/harness/harness.html`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: [
        'pnpm --filter @haoua/editor exec vite build --outDir ../../e2e/.output/editor --emptyOutDir',
        'pnpm --filter @haoua/editor exec vite preview --outDir ../../e2e/.output/editor --host 127.0.0.1 --port 5176 --strictPort',
      ].join(' && '),
      env: { VITE_HAOUA_PREVIEW_URL: `${TEST_LMS}/preview/index.html` },
      url: EDITOR,
      timeout: 180_000,
      stdout: 'pipe',
      reuseExistingServer: !process.env.CI,
    },
  ],
  // Courses play in every browser; the editor only ever runs in WebView2, which is Chromium.
  // e2e/app drives the real desktop app (pnpm test:app) and e2e/moodle a local Moodle
  // (pnpm test:moodle), each with its own config.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /e2e[\\/](app|older|moodle|cmi5|labels)[\\/]/,
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      testIgnore: /e2e[\\/](editor|app|older|moodle|cmi5|labels)[\\/]/,
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testIgnore: /e2e[\\/](editor|app|older|moodle|cmi5|labels)[\\/]/,
    },
    // On Windows (the team's machines and CI), the font check also runs in the real Chrome
    // and Edge learners use, not only Playwright's Chromium.
    ...(process.platform === 'win32'
      ? (['chrome', 'msedge'] as const).map((channel) => ({
          name: channel,
          use: { ...devices['Desktop Chrome'], channel },
          testMatch: /e2e[\\/]player[\\/]fonts\.spec\.ts/,
        }))
      : []),
  ],
});
