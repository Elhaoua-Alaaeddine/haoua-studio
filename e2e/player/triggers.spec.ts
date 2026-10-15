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

test('the sender hotspot works from the keyboard in Arabic', async ({ page }) => {
  await page.goto('/dev/index.html?slide=3&lang=ar');
  const hotspot = page.getByRole('button', { name: 'عنوان المرسل' });
  await hotspot.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.haoua-stage')).toContainText('دقّق جيداً');
});
