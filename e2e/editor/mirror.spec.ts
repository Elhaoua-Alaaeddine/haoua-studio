import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Mirror layout for Arabic (stage F10, decision 26). Slide 1 of the sample has no Arabic
// layout of its own: English button at x 380, Arabic button at x 660.

const drawn = (page: Page, text: string) =>
  page
    .locator('[role="application"]')
    .locator('..')
    .locator('.haoua-object', { hasText: text })
    .first();

async function mirror(page: Page, which: 'This slide' | 'Every slide') {
  await page.getByRole('button', { name: 'Mirror for Arabic' }).click();
  await page.getByRole('menuitem', { name: which }).click();
}

test('mirrors the slide into the Arabic layout only, as one undo step', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await mirror(page, 'This slide');
  await expect(page.getByRole('status').filter({ hasText: 'Mirrored' })).toContainText(
    'Mirrored this slide’s layout for Arabic. Press F8 to see it.',
  );
  // English is untouched.
  await expect(drawn(page, 'English')).toHaveCSS('left', '380px');

  await page.keyboard.press('F8');
  await expect(drawn(page, 'English')).toHaveCSS('left', '660px');
  await expect(drawn(page, 'العربية')).toHaveCSS('left', '380px');

  await page.keyboard.press('Control+z');
  await expect(drawn(page, 'English')).toHaveCSS('left', '380px');
});

test('a hotspot keeps its place on the picture under it', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await mirror(page, 'Every slide');
  await page.keyboard.press('F8');
  const hotspot = page.locator('[role="application"]').locator('..').locator('.haoua-hotspot');
  const picture = page.locator('[role="application"]').locator('..').locator('.haoua-image');
  await expect(picture).toHaveCSS('left', '80px');
  await expect(hotspot).toHaveCSS('left', '100px');
});
