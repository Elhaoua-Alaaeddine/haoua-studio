import { expect, test } from '@playwright/test';

// The dev page plays the golden sample course; see packages/player/dev/main.ts.

test('renders the intro slide in English', async ({ page }) => {
  await page.goto('/dev/index.html?slide=2');
  const player = page.locator('.haoua-player');
  await expect(player).toHaveAttribute('dir', 'ltr');
  await expect(page.locator('.haoua-stage')).toContainText('Spot the phishing email');
});

test('renders the intro slide in Arabic, right to left, with the mirrored layout', async ({
  page,
}) => {
  await page.goto('/dev/index.html?slide=2&lang=ar');
  await expect(page.locator('.haoua-player')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.haoua-player')).toHaveAttribute('lang', 'ar');
  const body = page.locator('.haoua-text', { hasText: 'تحاول رسائل التصيّد' });
  await expect(body).toBeVisible();
  await expect(body).toHaveCSS('left', '480px');
  await expect(body.locator('.haoua-text-content')).toHaveAttribute('dir', 'rtl');
});

test('scales the stage to fit the area above the bar, letterboxed, keeping 16:9', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/dev/index.html?slide=2');
  const area = await page.locator('.haoua-viewport').boundingBox();
  if (!area) throw new Error('player not drawn');
  const scale = Math.min(area.width / 1280, area.height / 720);
  // Fitting follows a ResizeObserver callback: wait for it rather than measure too early.
  await expect
    .poll(async () => (await page.locator('.haoua-stage').boundingBox())?.width ?? 0)
    .toBeCloseTo(1280 * scale, 0);
  const stage = await page.locator('.haoua-stage').boundingBox();
  if (!stage) throw new Error('player not drawn');
  expect(stage.width).toBeCloseTo(1280 * scale, 0);
  expect(stage.height).toBeCloseTo(720 * scale, 0);
  expect(stage.y - area.y).toBeCloseTo((area.height - 720 * scale) / 2, 0);
  const bar = await page.locator('.haoua-bar').boundingBox();
  expect(stage.y + stage.height).toBeLessThanOrEqual((bar?.y ?? 0) + 0.5);
});

test('loads the sample image and keeps it out of the way of the hotspot in Arabic', async ({
  page,
}) => {
  await page.goto('/dev/index.html?slide=3&lang=ar');
  const image = page.locator('.haoua-image img');
  await expect(image).toHaveAttribute('alt', /it-support@examp1e-mail\.com/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBe(520);
  await expect(page.locator('.haoua-hotspot')).toHaveCSS('left', '100px');
});

test('keeps an email address in Arabic text on one line', async ({ page }) => {
  await page.goto('/dev/index.html?slide=3&lang=ar');
  const address = page.locator('.haoua-text .haoua-token', { hasText: 'it-support@' });
  await expect(address).toHaveText('it-support@examp1e-mail.com');
  const lines = await address.evaluate((element) => {
    const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
    return element.getBoundingClientRect().height / lineHeight;
  });
  expect(lines).toBeLessThan(1.5);
});
