import { defineConfig, devices } from '@playwright/test';

const PLAYER_DEV = 'http://localhost:5174';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Three browsers at once need memory; more workers made Firefox time out on a 16 GB laptop.
  workers: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: PLAYER_DEV },
  webServer: {
    // The player's dev page plays the golden sample course (packages/player/dev).
    command: 'pnpm --filter @haoua/player exec vite --port 5174 --strictPort',
    url: `${PLAYER_DEV}/dev/index.html`,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
