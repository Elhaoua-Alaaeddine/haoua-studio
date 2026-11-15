import { test as base } from '@playwright/test';

// The Playwright test for the course specs (e2e/player, e2e/lms), which run in three browsers.
//
// A freshly launched Firefox takes 20 s or more to make its first page on the Windows CI
// runner. That page used to be the first test's own, inside its 30 s limit, and the first
// Firefox test on a worker failed (CI, 4 Nov: newPage took 24 s). Each worker now makes and
// closes one page as soon as it has its browser, under a limit of its own, so no test pays
// for a cold browser.
//
// A fresh Firefox can also hold a page's timers and animations back for seconds: the first
// test in a new Firefox process waited over 5 s for an object due after 0.8 s, on a runner
// that was otherwise quick (CI, 14 Nov: both failures were the first test of a new Firefox).
// So the page the worker makes also runs a timer, a frame and a short animation to their ends
// before any test starts.

export * from '@playwright/test';

export const test = base.extend<object, { warmBrowser: undefined }>({
  warmBrowser: [
    async ({ browser }, use) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            const box = document.body.appendChild(document.createElement('div'));
            box.textContent = 'warm';
            const fade = box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
            fade.onfinish = () => requestAnimationFrame(() => setTimeout(resolve, 100));
          }),
      );
      // Firefox has thrown an error of its own while closing a context ("_maybeDontRestoreTabs",
      // 15 Nov). The warm-up has done its work by then, so a failed close fails no test.
      await context.close().catch(() => {});
      await use(undefined);
    },
    { scope: 'worker', auto: true, timeout: 120_000 },
  ],
});
