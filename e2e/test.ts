import { test as base } from '@playwright/test';

// The Playwright test for the course specs (e2e/player, e2e/lms), which run in three browsers.
//
// A freshly launched Firefox takes 20 s or more to make its first page on the Windows CI
// runner. That page used to be the first test's own, inside its 30 s limit, and the first
// Firefox test on a worker failed (CI, 4 Nov: newPage took 24 s). Each worker now makes and
// closes one page as soon as it has its browser, under a limit of its own, so no test pays
// for a cold browser.

export * from '@playwright/test';

export const test = base.extend<object, { warmBrowser: undefined }>({
  warmBrowser: [
    async ({ browser }, use) => {
      const context = await browser.newContext();
      await context.newPage();
      await context.close();
      await use(undefined);
    },
    { scope: 'worker', auto: true, timeout: 120_000 },
  ],
});
