import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Layers (stage F8): pick, add, rename, reorder and delete a slide's layers. Slide 2 of the
// sample has one layer, "Why it matters", with a panel, a text and a Close button.

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
}

const layers = (page: Page) =>
  page.getByRole('listbox', { name: 'Layers of this slide, top first' });

const rowNames = (page: Page) =>
  layers(page)
    .getByRole('option')
    .evaluateAll((options) => options.map((option) => option.getAttribute('aria-label')));

async function clickStage(page: Page, x: number, y: number) {
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

test('lists the layers top first; picking one edits it, with the base layer faded', async ({
  page,
}) => {
  await openSlide2(page);
  expect(await rowNames(page)).toEqual(['Why it matters, 3 objects', 'Base layer, 3 objects']);
  await expect(layers(page).getByRole('option', { name: /^Base layer/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await layers(page)
    .getByRole('option', { name: /^Why it matters/ })
    .click();
  // The layer's panel can be selected (at a spot only the panel covers); the base layer's
  // title underneath can't.
  await clickStage(page, 830, 460);
  await expect(page.getByText('Selected: Panel')).toBeAttached();
  await clickStage(page, 300, 100);
  await expect(page.locator('[data-selected]')).toHaveCount(0);
  const base = page.locator('[role="application"]').locator('..').locator('.haoua-layer').first();
  await expect(base).toHaveCSS('opacity', '0.4');

  // Another slide starts on its base layer again.
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await expect(layers(page).getByRole('option', { name: /^Base layer/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('a new layer is named on the spot, and what is added goes onto it', async ({ page }) => {
  await openSlide2(page);
  await page.getByRole('button', { name: 'New layer' }).click();
  const field = page.getByRole('textbox', { name: 'Layer name' });
  await expect(field).toBeFocused();
  await field.fill('تلميح');
  await field.press('Enter');
  expect(await rowNames(page)).toEqual([
    'تلميح, 0 objects',
    'Why it matters, 3 objects',
    'Base layer, 3 objects',
  ]);
  await page.getByRole('button', { name: 'Hotspot' }).click();
  await expect(layers(page).getByRole('option', { name: 'تلميح, 1 object' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('the keyboard renames, reorders and deletes layers; undo brings one back', async ({
  page,
}) => {
  await openSlide2(page);
  await page.getByRole('button', { name: 'New layer' }).click();
  await page.getByRole('textbox', { name: 'Layer name' }).press('Enter');
  const added = layers(page).getByRole('option', { name: /^Layer 2/ });
  await added.focus();

  await page.keyboard.press('F2');
  await page.getByRole('textbox', { name: 'Layer name' }).fill('Hint');
  await page.keyboard.press('Enter');
  await expect(layers(page).getByRole('option', { name: /^Hint/ })).toBeFocused();

  await page.keyboard.press('Alt+ArrowDown');
  expect(await rowNames(page)).toEqual([
    'Why it matters, 3 objects',
    'Hint, 0 objects',
    'Base layer, 3 objects',
  ]);

  await page.keyboard.press('Delete');
  expect(await rowNames(page)).toEqual(['Why it matters, 3 objects', 'Base layer, 3 objects']);
  await page.keyboard.press('Control+z');
  await expect(layers(page).getByRole('option', { name: /^Hint/ })).toHaveCount(1);
});

test('the base layer can be neither renamed nor deleted', async ({ page }) => {
  await openSlide2(page);
  await expect(page.getByRole('button', { name: 'Rename layer' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Delete layer' })).toBeDisabled();
});

test('right-click on a layer offers what the buttons and keys do', async ({ page }) => {
  await openSlide2(page);
  await layers(page)
    .getByRole('option', { name: /^Why it matters,/ })
    .click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Layer' });
  await expect(menu.getByRole('menuitem', { name: /Move up/ })).toBeDisabled();
  await menu.getByRole('menuitem', { name: /Rename layer/ }).click();
  const field = page.getByRole('textbox', { name: 'Layer name' });
  await field.fill('Why');
  await field.press('Enter');
  await expect.poll(() => rowNames(page)).toEqual(['Why, 3 objects', 'Base layer, 3 objects']);

  // The base layer can't be renamed, moved or deleted.
  await layers(page)
    .getByRole('option', { name: /^Base layer,/ })
    .click({ button: 'right' });
  await expect(menu.getByRole('menuitem', { name: /Delete layer/ })).toBeDisabled();
  await page.keyboard.press('Escape');

  await layers(page).getByRole('option', { name: /^Why,/ }).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: /Delete layer/ }).click();
  // While the menu closes, the page behind it is still hidden from the accessibility tree.
  await expect.poll(() => rowNames(page)).toEqual(['Base layer, 3 objects']);
});

test('a layer copies to another slide with its objects (stage W)', async ({ page }) => {
  await openSlide2(page);
  await layers(page)
    .getByRole('option', { name: /^Why it matters/ })
    .click();
  await page.keyboard.press('Control+C');
  await page.getByRole('option', { name: /^Slide 1:/ }).click();
  await layers(page)
    .getByRole('option', { name: /^Base layer/ })
    .click();
  await page.keyboard.press('Control+V');
  await expect(
    layers(page).getByRole('option', { name: 'Why it matters, 3 objects' }),
  ).toBeVisible();
  // Its Close button's trigger came with it; nothing pointed elsewhere, so no report.
  await expect(page.locator('[data-paste-report]')).toHaveCount(0);
});
