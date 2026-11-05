import { expect, test } from '../test';
import { PANEL, withPanel } from './panel-course';

// Where a scrolling panel's scroll bar sits (stage S): on the right in English, on the left in
// Arabic, in all three engines. Headless browsers draw scroll bars over the content, which
// takes no room and can't be measured, so these run with real ones: Chromium without its
// hidden scroll bars, Firefox in a window with overlay scroll bars off, and WebKit with a
// styled scroll bar (the side follows the direction whatever the style). The test reads
// where the content starts: a bar on the left moves it in by the bar's width.

test.use({
  headless: [async ({ browserName }, use) => use(browserName !== 'firefox'), { scope: 'worker' }],
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    firefoxUserPrefs: {
      'ui.useOverlayScrollbars': 0,
      'widget.windows.overlay-scrollbars.enabled': false,
    },
  },
});

test('the scroll bar is on the right in English and on the left in Arabic', async ({
  page,
  browserName,
}) => {
  await withPanel(page);
  if (browserName === 'webkit') {
    // Before the page draws anything: WebKit styles a scroll bar when its scroll area is made.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.haoua-panel::-webkit-scrollbar { width: 12px; }';
        document.head.append(style);
      });
    });
  }
  const measure = async (language: 'en' | 'ar') => {
    await page.goto(`/dev/index.html?slide=2&lang=${language}`);
    // The panel has something to scroll once its text shows, a timer tick after the slide. A
    // headed Firefox of its own draws its first page slowly in CI (over 5 s, 4 Nov).
    await expect(page.locator(`[data-object-id="${PANEL}"] .haoua-text`)).toBeVisible({
      timeout: 15_000,
    });
    return page.locator(`[data-object-id="${PANEL}"]`).evaluate((node) => {
      const element = node as HTMLElement;
      const style = getComputedStyle(element);
      const left = Number.parseFloat(style.borderLeftWidth);
      const right = Number.parseFloat(style.borderRightWidth);
      const bar = element.offsetWidth - element.clientWidth - left - right;
      const marker = document.createElement('div');
      marker.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px';
      element.append(marker);
      // The content's left edge, inside the border, scaled back to the slide's pixels.
      const scale = element.getBoundingClientRect().width / element.offsetWidth;
      const start =
        (marker.getBoundingClientRect().left - element.getBoundingClientRect().left) / scale - left;
      marker.remove();
      return { bar, start };
    });
  };
  const english = await measure('en');
  expect(english.bar).toBeGreaterThan(0);
  expect(english.start).toBeCloseTo(0, 0);
  const arabic = await measure('ar');
  expect(arabic.bar).toBeGreaterThan(0);
  expect(arabic.start).toBeCloseTo(arabic.bar, 0);
});
