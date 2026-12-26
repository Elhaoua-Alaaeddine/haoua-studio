import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Variables (stage F13): the variable manager and inserting a variable into text. The sample
// has one variable, SawSenderTip (true or false, starting false), set by slide 3's hotspot.

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Variables' });

async function openVariables(page: Page) {
  await page.getByRole('button', { name: 'Variables' }).click();
  await expect(dialog(page)).toBeVisible();
}

test('add, name, type and give a starting value; a clash is explained', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openVariables(page);
  await expect(dialog(page).getByLabel('Name of SawSenderTip', { exact: true })).toHaveValue(
    'SawSenderTip',
  );
  await dialog(page).getByRole('button', { name: 'Add variable' }).click();
  const name = dialog(page).getByLabel('Name of Variable 2', { exact: true });
  await expect(name).toBeFocused();
  await name.fill('sawsendertip');
  await name.press('Enter');
  await expect(dialog(page).getByRole('alert')).toContainText(
    'A variable named "sawsendertip" already exists',
  );
  await name.fill('Attempts');
  await name.press('Enter');
  await dialog(page).getByLabel('Type of Attempts', { exact: true }).selectOption('number');
  const start = dialog(page).getByLabel('Starting value of Attempts', { exact: true });
  await start.fill('3');
  await start.press('Enter');
  await expect(start).toHaveValue('3');
});

test('a variable inserted into text shows its value on the stage', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openVariables(page);
  await dialog(page).getByRole('button', { name: 'Add variable' }).click();
  await dialog(page).getByLabel('Name of Variable 2', { exact: true }).fill('Attempts');
  await dialog(page).getByLabel('Name of Variable 2', { exact: true }).press('Enter');
  await dialog(page).getByLabel('Type of Attempts', { exact: true }).selectOption('number');
  await dialog(page).getByLabel('Starting value of Attempts', { exact: true }).fill('3');
  await dialog(page).getByLabel('Starting value of Attempts', { exact: true }).press('Enter');
  await page.keyboard.press('Escape');

  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.dblclick(box.x + 300 * scale, box.y + 250 * scale);
  const editor = page.locator('[data-text-editor] .ProseMirror');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Control+End');
  await page.getByRole('button', { name: 'Variable', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Attempts' }).click();
  await expect(editor.locator('[data-variable]')).toHaveText('{Attempts}');
  // The menu closes with a short animation; until then it, not the text box, takes Escape.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  // innerText: the value must be visible, not merely present.
  const shown = page.locator('[role="application"]').locator('..').locator('bdi.haoua-var');
  await expect(shown).toHaveText('3', { useInnerText: true });
});

test('triggers follow a rename, and show a deleted variable as such', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openVariables(page);
  const name = dialog(page).getByLabel('Name of SawSenderTip', { exact: true });
  await name.fill('OpenedTip');
  await name.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await page.getByRole('tab', { name: 'Triggers' }).click();
  await expect(page.getByRole('button', { name: /set OpenedTip to true/ })).toBeVisible();

  await openVariables(page);
  await dialog(page).getByRole('button', { name: 'Delete OpenedTip' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /set Deleted variable to true/ })).toBeVisible();
});
