import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Short text in the editor (ADR 0063): what a label doesn't say is behind an ⓘ beside it,
// reached with the keyboard, read by screen readers, and out of the way otherwise.

const settings = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });

test('an ⓘ opens from the keyboard, and Escape closes it, not the dialog', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  const field = settings(page).getByRole('combobox', { name: 'Main languages' });
  const tip = settings(page).getByRole('button', { name: 'About Main languages' });
  const shown = page.getByRole('tooltip');
  await expect(shown).toHaveCount(0);

  // The Tab stop just before its field.
  await field.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(tip).toBeFocused();
  await expect(shown).toContainText('A course in one language never offers the other');
  await page.keyboard.press('Escape');
  await expect(shown).toHaveCount(0);
  await expect(settings(page)).toBeVisible();
  await expect(tip).toBeFocused();
  // Enter opens it again; leaving closes it.
  await page.keyboard.press('Enter');
  await expect(shown).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await expect(shown).toHaveCount(0);
});

test('screen readers hear an ⓘ’s text whether it is open or not, and the field keeps its own name', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  const tip = settings(page).getByRole('button', { name: 'About Main languages' });
  const says = /never offers the other/;
  await expect(tip).toHaveAccessibleDescription(says);
  await tip.click();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await expect(tip).toHaveAccessibleDescription(says);
  await expect(
    settings(page).getByRole('combobox', { name: 'Main languages', exact: true }),
  ).toHaveCount(1);
});

test('a dialog opens on its first field, with no ⓘ popped open', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  for (const name of ['Course settings', 'Translations', 'Variables']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('[data-info-tip]:focus')).toHaveCount(0);
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});
