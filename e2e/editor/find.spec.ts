import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Find and replace (Phase 5, ADR 0041) on the sample course: both languages, Arabic matched
// leniently, results that go to their place, Replace all as one undo step, the script found but
// never replaced, and the translation table's own find box.

const panel = (page: Page) => page.getByRole('region', { name: 'Find and replace' });
const results = (page: Page) =>
  panel(page).getByRole('list', { name: 'Found' }).getByRole('listitem');

test('Ctrl+F finds in both languages, a result goes to its slide, and Replace all is one undo', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.keyboard.press('Control+f');
  const find = panel(page).getByLabel('Find (Ctrl+F)');
  await expect(find).toBeFocused();
  await find.fill('phishing');
  await expect(panel(page).getByRole('status')).toContainText('found');
  const count = await results(page).count();
  expect(count).toBeGreaterThan(1);

  // Arabic, without its diacritics: the sample writes التصيّد with a shadda.
  await find.fill('التصيد');
  await expect(results(page).first()).toContainText('Arabic');
  await results(page).first().getByRole('button').first().click();
  // The editor shows the Arabic side.
  await expect(page.getByRole('button', { name: /edit in Arabic/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Replace all: every English "phishing" goes, in one undo step.
  await page.keyboard.press('Control+h');
  const replace = panel(page).getByLabel('Replace with (Ctrl+H)');
  await expect(replace).toBeFocused();
  await find.fill('phishing');
  await replace.fill('scam');
  const replaceable = await panel(page)
    .getByRole('status')
    .textContent()
    .then((text) => Number(/(\d+) can be replaced/.exec(text ?? '')?.[1] ?? 0));
  expect(replaceable).toBeGreaterThan(0);
  await panel(page).getByRole('button', { name: 'Replace all' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `Replaced ${replaceable}` }),
  ).toBeVisible();
  await expect(panel(page).getByRole('status')).toContainText('0 can be replaced');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect(panel(page).getByRole('status')).toContainText(`${replaceable} can be replaced`);
});

test('the translation table finds, and replaces only in the rows it shows', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: /Translations/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Find in the table').fill('التصيد');
  const rows = dialog.getByRole('row');
  // A header row and the rows that have the word.
  const shown = await rows.count();
  expect(shown).toBeGreaterThan(1);
  await expect(dialog.getByRole('status')).toContainText(`${shown - 1}`);
  await dialog.getByLabel('Replace with').fill('الاحتيال');
  await dialog.getByRole('button', { name: 'Replace in the rows shown' }).click();
  await expect(dialog).toContainText('No text in the table has these words.');
  await dialog.getByLabel('Find in the table').fill('الاحتيال');
  await expect(rows).toHaveCount(shown);
});
