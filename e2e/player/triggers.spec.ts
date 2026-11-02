import { expect, test } from '@playwright/test';

// Triggers of the golden sample course (samples/sample-course.md), played on the dev page.

test('the language choice switches to Arabic and moves on', async ({ page }) => {
  await page.goto('/dev/index.html');
  // The slide's own button, not the language switch in the bar.
  await page.locator('.haoua-stage').getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('.haoua-player')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('.haoua-stage')).toContainText('اكتشف رسالة التصيّد الاحتيالي');
});

test('"Why it matters" opens and closes its layer', async ({ page }) => {
  await page.goto('/dev/index.html?slide=2');
  const layer = page.locator('.haoua-layer').nth(1);
  await expect(layer).toBeHidden();
  await page.getByRole('button', { name: 'Why it matters' }).click();
  await expect(layer).toBeVisible();
  await expect(layer).toContainText('One click on a phishing link');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(layer).toBeHidden();
});

test('a button that opened its layer shows a tick and says so; hover changes its colour', async ({
  page,
}) => {
  await page.goto('/dev/index.html?slide=2');
  const button = page.getByRole('button', { name: 'Why it matters' });
  const normal = await button.evaluate((element) => element.style.backgroundColor);
  await button.hover();
  await expect
    .poll(() => button.evaluate((element) => element.style.backgroundColor))
    .not.toBe(normal);
  await expect(button.locator('.haoua-tick')).toHaveCount(0);
  await button.click();
  await page.getByRole('button', { name: 'Close' }).click();
  // Not colour alone: a tick, and words for screen readers.
  await expect(button.locator('.haoua-tick')).toBeVisible();
  await expect(button).toHaveAccessibleName(/Visited$/);
});

test('in Arabic the visited tick mirrors to the button’s left', async ({ page }) => {
  await page.goto('/dev/index.html?slide=2&lang=ar');
  const button = page.locator('.haoua-stage .haoua-button').filter({ hasText: 'لماذا' });
  await button.click();
  await page.locator('.haoua-stage').getByRole('button', { name: 'إغلاق' }).click();
  const tick = await button.locator('.haoua-tick').boundingBox();
  const box = await button.boundingBox();
  if (!tick || !box) throw new Error('not visible');
  // Inline end in Arabic is the left.
  expect(tick.x - box.x).toBeLessThan(box.width / 2);
});

test('the sender hotspot works from the keyboard in Arabic', async ({ page }) => {
  await page.goto('/dev/index.html?slide=3&lang=ar');
  const hotspot = page.getByRole('button', { name: 'عنوان المرسل' });
  await hotspot.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.haoua-stage')).toContainText('دقّق جيداً');
});
