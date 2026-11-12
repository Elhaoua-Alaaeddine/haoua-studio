import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';

// Browser zoom (stage X, ADR 0029; WCAG 1.4.4), in every browser. At the size the course
// opened at, the slide fits its window. Zoomed in, the window is smaller in CSS pixels and the
// pixel ratio larger by the same factor: the slide then grows past the window and scrolls, so
// its text really gets bigger.

const WINDOW = { width: 1280, height: 800 };

type Zoomable = Window & { ratio?: number };

async function open(page: Page, language: 'en' | 'ar' = 'en') {
  // The pixel ratio can't be changed from a test in every browser, so the page reads it here.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: () => (window as Zoomable).ratio ?? 1,
    });
  });
  await page.setViewportSize(WINDOW);
  await page.goto(`/dev/index.html?slide=2&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

/** What zooming the browser does to a page: fewer CSS pixels, each one larger. */
async function zoomTo(page: Page, factor: number) {
  await page.evaluate((ratio) => {
    (window as Zoomable).ratio = ratio;
  }, factor);
  await page.setViewportSize({
    width: Math.round(WINDOW.width / factor),
    height: Math.round(WINDOW.height / factor),
  });
}

/** Sizes on the screen, in device pixels. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const ratio = window.devicePixelRatio;
    const viewport = document.querySelector('.haoua-viewport') as HTMLElement;
    const stage = document.querySelector('.haoua-stage') as HTMLElement;
    const text = document.querySelector('.haoua-stage .haoua-text-content') as HTMLElement;
    return {
      stage: stage.getBoundingClientRect().width * ratio,
      text: text.getBoundingClientRect().height * ratio,
      window: viewport.clientWidth * ratio,
      scrolls: viewport.scrollWidth > viewport.clientWidth + 1,
      zoomed: viewport.classList.contains('haoua-zoomed'),
      focusable: viewport.tabIndex === 0,
    };
  });

for (const language of ['en', 'ar'] as const) {
  const name = language === 'en' ? 'English' : 'Arabic';
  test(`zoomed to 200% the slide is twice the size and scrolls, in ${name}`, async ({ page }) => {
    await open(page, language);
    const before = await measure(page);
    expect(before.stage).toBeLessThanOrEqual(before.window + 1);
    expect([before.scrolls, before.zoomed, before.focusable]).toEqual([false, false, false]);

    await zoomTo(page, 2);
    await expect.poll(async () => (await measure(page)).zoomed).toBe(true);
    const after = await measure(page);
    // Twice the size on screen, text and all.
    expect(after.stage / before.stage).toBeGreaterThan(1.95);
    expect(after.stage / before.stage).toBeLessThan(2.05);
    expect(after.text / before.text).toBeGreaterThan(1.95);
    expect([after.scrolls, after.focusable]).toEqual([true, true]);

    // Every corner can be reached, in both languages.
    const reach = await page.evaluate(() => {
      const viewport = document.querySelector('.haoua-viewport') as HTMLElement;
      const stage = document.querySelector('.haoua-stage') as HTMLElement;
      const box = viewport.getBoundingClientRect();
      viewport.scrollTo(0, 0);
      const start = stage.getBoundingClientRect();
      viewport.scrollTo(viewport.scrollWidth, viewport.scrollHeight);
      const end = stage.getBoundingClientRect();
      return {
        left: start.left - box.left,
        top: start.top - box.top,
        right: end.right - (box.left + viewport.clientWidth),
        bottom: end.bottom - (box.top + viewport.clientHeight),
      };
    });
    expect(Math.abs(reach.left)).toBeLessThan(2);
    expect(Math.abs(reach.top)).toBeLessThan(2);
    expect(reach.right).toBeLessThan(2);
    expect(reach.bottom).toBeLessThan(2);
    expect(describe(await axe(page))).toEqual([]);

    // Back at the size it opened at, it fits again.
    await zoomTo(page, 1);
    await expect.poll(async () => (await measure(page)).zoomed).toBe(false);
    const again = await measure(page);
    expect(again.scrolls).toBe(false);
    expect(Math.abs(again.stage - before.stage)).toBeLessThan(2);
  });
}

test('a focused control scrolls into view when the slide is zoomed', async ({ page }) => {
  await open(page);
  await zoomTo(page, 3);
  await expect.poll(async () => (await measure(page)).zoomed).toBe(true);
  const why = page.getByRole('button', { name: 'Why it matters' });
  await why.focus();
  await expect(why).toBeInViewport();
});

test('a smaller window, or another screen, is not zoom: the slide still fits', async ({ page }) => {
  await open(page);
  // A smaller window: the pixel ratio stays.
  await page.setViewportSize({ width: 640, height: 400 });
  await expect
    .poll(async () => {
      const now = await measure(page);
      return now.stage <= now.window + 1;
    })
    .toBe(true);
  expect((await measure(page)).zoomed).toBe(false);
  // Dragged to a screen with larger pixels: the ratio changes, the window's CSS size doesn't.
  await page.evaluate(() => {
    (window as Zoomable).ratio = 1.5;
    window.dispatchEvent(new Event('resize'));
  });
  expect((await measure(page)).zoomed).toBe(false);
});

test('zooming out below where the course opened still fits the window', async ({ page }) => {
  await open(page);
  await zoomTo(page, 0.5);
  await expect
    .poll(async () => {
      const now = await measure(page);
      return now.stage <= now.window + 1 && !now.zoomed;
    })
    .toBe(true);
  // And back in to where it opened: no larger than it was.
  await zoomTo(page, 1);
  await expect.poll(async () => (await measure(page)).scrolls).toBe(false);
  expect((await measure(page)).zoomed).toBe(false);
});

test('Chromium zoom emulation, with a real pixel ratio', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can change the real pixel ratio');
  await page.setViewportSize(WINDOW);
  await page.goto('/dev/index.html?slide=2');
  await expect(page.locator('.haoua-bar')).toBeVisible();
  const before = await measure(page);
  const session = await page.context().newCDPSession(page);
  const ratio = await page.evaluate(() => window.devicePixelRatio);
  await session.send('Emulation.setDeviceMetricsOverride', {
    width: WINDOW.width / 2,
    height: WINDOW.height / 2,
    deviceScaleFactor: ratio * 2,
    mobile: false,
  });
  await expect.poll(async () => (await measure(page)).zoomed).toBe(true);
  const after = await measure(page);
  expect(after.stage / before.stage).toBeGreaterThan(1.95);
  expect(after.scrolls).toBe(true);
});
