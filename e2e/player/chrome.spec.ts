import { expect, type Locator, type Page, test } from '../test';

// The player chrome (decision 27): one bar under the slide, a menu panel from the
// inline-start side, everything mirrored in Arabic.

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error('not visible');
  return rect;
}

async function open(page: Page, lang: 'en' | 'ar') {
  await page.setViewportSize({ width: 1280, height: 776 });
  await page.goto(`/dev/index.html?slide=2&lang=${lang}`);
  await page.evaluate(() => document.fonts.ready);
}

test('English: Previous before Next, menu from the left, progress fills from the left', async ({
  page,
}) => {
  await open(page, 'en');
  const previous = await box(page.locator('.haoua-previous'));
  const next = await box(page.locator('.haoua-next'));
  expect(previous.x).toBeLessThan(next.x);
  const track = await box(page.locator('.haoua-progress'));
  const fill = await box(page.locator('.haoua-progress-fill'));
  expect(fill.x).toBeCloseTo(track.x, 0);
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = await box(page.locator('.haoua-menu'));
  await expect.poll(async () => (await box(page.locator('.haoua-menu'))).x).toBeCloseTo(0, 0);
  expect(menu.width).toBeLessThan(400);
});

test('Arabic: everything mirrors, menu from the right, progress fills from the right', async ({
  page,
}) => {
  await open(page, 'ar');
  const previous = await box(page.locator('.haoua-previous'));
  const next = await box(page.locator('.haoua-next'));
  expect(next.x).toBeLessThan(previous.x);
  const menuButton = await box(page.locator('.haoua-menu-button'));
  expect(menuButton.x).toBeGreaterThan(previous.x);
  // Both ends read in one frame, until the bar has settled: the track is flexible, and two
  // separate reads once straddled a late layout (Firefox in CI, 21 Nov: a pixel apart).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const end = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect().right ?? Number.NaN;
        return end('.haoua-progress-fill') - end('.haoua-progress');
      }),
    )
    .toBeCloseTo(0, 0);
  await page.getByRole('button', { name: 'القائمة' }).click();
  await expect
    .poll(async () => {
      const menu = await box(page.locator('.haoua-menu'));
      return Math.round(menu.x + menu.width);
    })
    .toBe(1280);
  await expect(page.locator('.haoua-menu-title')).toHaveText(
    'أساسيات التصيّد الاحتيالي (نسخة تجريبية)',
  );
});

test('Arabic: the counter reads 2 / 5 with Western digits', async ({ page }) => {
  await open(page, 'ar');
  const order = await page.locator('.haoua-counter').evaluate((element) => {
    const text = element.firstChild as Text;
    const positions: Array<[string, number]> = [];
    for (let i = 0; i < text.length; i++) {
      const range = document.createRange();
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      positions.push([text.data[i] ?? '', range.getBoundingClientRect().left]);
    }
    return positions
      .filter(([char]) => /\d/.test(char))
      .sort((a, b) => a[1] - b[1])
      .map(([char]) => char)
      .join('');
  });
  expect(order).toBe('25');
});

test('the menu works from the keyboard and gives focus back on Escape', async ({ page }) => {
  await open(page, 'en');
  const menuButton = page.getByRole('button', { name: 'Menu' });
  await menuButton.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.haoua-menu-item[aria-current="page"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(menuButton).toBeFocused();
});

test('the language switch keeps the learner on the same slide', async ({ page }) => {
  await open(page, 'en');
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('.haoua-player')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '2');
});

for (const lang of ['en', 'ar'] as const) {
  test(`chrome bar looks right in ${lang}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Screenshot baselines are kept for Chromium only.');
    await open(page, lang);
    await expect(page.locator('.haoua-bar')).toHaveScreenshot(`bar-${lang}.png`, {
      maxDiffPixelRatio: 0.02,
    });
  });
}
