import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Text direction (stage F5): the course default per language, a box's own direction, and a
// paragraph's direction, on slide 2 of the sample (the Body text box).

async function openBody(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  return { x: box.x + 300 * scale, y: box.y + 250 * scale };
}

/** The Body box as drawn on the stage (not in the slide's thumbnail). */
const body = (page: Page) =>
  page
    .locator('[role="application"]')
    .locator('..')
    .locator('.haoua-object', { hasText: 'Phishing emails try' })
    .locator('.haoua-text-content');

test('a box can have its own direction, or follow the course', async ({ page }) => {
  const at = await openBody(page);
  await page.mouse.dblclick(at.x, at.y);
  const boxDirection = page.getByRole('combobox', { name: 'Box direction' });
  await expect(boxDirection).toHaveValue('');
  await expect(boxDirection.locator('option').first()).toHaveText('Course default (Left to right)');
  await boxDirection.selectOption('rtl');
  await expect(page.locator('[data-text-editor] .ProseMirror')).toHaveAttribute('dir', 'rtl');
  await page.keyboard.press('Escape');
  await expect(body(page)).toHaveAttribute('dir', 'rtl');

  await page.mouse.dblclick(at.x, at.y);
  await boxDirection.selectOption('');
  await page.keyboard.press('Escape');
  await expect(body(page)).toHaveAttribute('dir', 'ltr');
});

test('the course default per language applies to boxes without their own', async ({ page }) => {
  await openBody(page);
  await page.getByRole('button', { name: 'Course settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Course settings' });
  await dialog.getByRole('tab', { name: 'Text' }).click();
  await dialog
    .getByRole('region', { name: 'Text direction' })
    .getByLabel('English', { exact: true })
    .selectOption('rtl');
  await page.keyboard.press('Escape');
  await expect(body(page)).toHaveAttribute('dir', 'rtl');
  await page.keyboard.press('Control+z');
  await expect(body(page)).toHaveAttribute('dir', 'ltr');
});

test('a paragraph can follow its first letter', async ({ page }) => {
  const at = await openBody(page);
  await page.mouse.dblclick(at.x, at.y);
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await page.getByRole('button', { name: 'Auto' }).click();
  await page.keyboard.press('Escape');
  await expect(body(page).locator('p')).toHaveAttribute('dir', 'auto');
});
