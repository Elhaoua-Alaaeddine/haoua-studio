import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Stage Q: object states in Properties and triggers, layer settings, and the course
// background. Slide 2 of the sample has the "Why button", which opens the layer "Why it
// matters".

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });
const stage = (page: Page) => page.locator('[role="application"]').locator('..');

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
}

async function clickStage(page: Page, x: number, y: number) {
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

async function selectWhyButton(page: Page) {
  await clickStage(page, 150, 460);
  await expect(page.getByText('Selected: Why button')).toBeAttached();
  const id = await page.locator('[data-selected]').getAttribute('data-selected');
  return stage(page).locator(`.haoua-object[data-object-id="${id}"]`);
}

test('a button has automatic states; a state can have its own look, shown on the stage', async ({
  page,
}) => {
  await openSlide2(page);
  const button = await selectWhyButton(page);
  const states = side(page).getByRole('group', { name: 'States' });
  const state = states.getByRole('combobox', { name: 'State', exact: true });
  const look = states.getByRole('combobox', { name: 'Look', exact: true });

  // The picker starts on Normal: selecting a button doesn't change how it looks.
  await expect(state).toHaveValue('normal');
  await expect(look).toHaveCount(0);
  // Hover is automatic and shows on the stage while it is picked.
  await state.selectOption('hover');
  await expect(look).toHaveValue('automatic');
  const automatic = await button.evaluate((element) => element.style.backgroundColor);
  // The button opens a layer: visited is automatic too, with its tick.
  await state.selectOption('visited');
  await expect(look).toHaveValue('automatic');
  await expect(button.locator('.haoua-tick')).toBeVisible();

  await state.selectOption('hover');
  await look.selectOption('own');
  await expect(states.getByRole('group', { name: 'Fill' })).toBeVisible();
  await expect
    .poll(() => button.evaluate((element) => element.style.backgroundColor))
    .not.toBe(automatic);

  await look.selectOption('off');
  const normal = await button.evaluate((element) => element.style.backgroundColor);
  await state.selectOption('pressed');
  await expect(look).toHaveValue('automatic');
  await state.selectOption('hover');
  await expect(look).toHaveValue('off');
  // Leaving the object shows it as it normally looks.
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await expect.poll(() => button.evaluate((element) => element.style.backgroundColor)).toBe(normal);
});

test('a trigger can change an object’s state', async ({ page }) => {
  await openSlide2(page);
  await selectWhyButton(page);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side(page).getByLabel('Action 1', { exact: true }).selectOption('changeState');
  await side(page).getByLabel('Object for action 1').selectOption({ label: 'Why button' });
  await side(page).getByLabel('State for action 1').selectOption('disabled');
  await expect(side(page).locator('button[aria-expanded="true"]')).toHaveText(
    'When the learner clicks Why button, change Why button to Disabled.',
  );
});

test('a layer’s settings: hide the others, only this layer, pause the slide', async ({ page }) => {
  await openSlide2(page);
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option', { name: /^Why it matters/ })
    .click();
  const settings = side(page).getByRole('group', { name: 'Layer settings' });
  const hideOthers = settings.getByLabel('Hide the other layers when this one shows');
  const modal = settings.getByLabel('Learners can use only this layer while it shows');
  await expect(hideOthers).toBeChecked();
  await expect(modal).not.toBeChecked();
  await modal.check();
  await settings.getByLabel('Pause the slide’s timeline while it shows').check();

  // Kept: back on the base layer and on the layer again.
  await page.getByRole('option', { name: /^Base layer/ }).click();
  await expect(side(page).getByRole('group', { name: 'Layer settings' })).toHaveCount(0);
  await page.getByRole('option', { name: /^Why it matters/ }).click();
  await expect(modal).toBeChecked();
});

test('the course background shows behind every slide, unless a slide hides it', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: 'Course background' }).click();
  await expect(
    page.getByText('Editing the course background: changes appear on every slide'),
  ).toBeVisible();
  // Only its properties: no triggers, timeline or layers.
  await expect(side(page).getByRole('tab', { name: 'Triggers' })).toHaveCount(0);
  await expect(page.getByText('The course background has no timeline or layers')).toBeVisible();

  await page.getByRole('button', { name: 'Shape' }).click();
  await page.getByRole('menuitem', { name: 'Rectangle' }).click();
  await expect(page.getByText('Selected: Rectangle 1')).toBeAttached();

  // On a slide, it is drawn behind the slide's own objects and can't be picked there.
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  const behind = stage(page).locator('.haoua-background .haoua-object');
  await expect(behind).toHaveCount(1);
  await expect(
    page.getByRole('option', { name: /^Slide 1:/ }).locator('.haoua-background .haoua-object'),
  ).toHaveCount(1);

  await side(page).getByLabel('Hide the course background on this slide').check();
  await expect(behind).toHaveCount(0);
  await expect(
    page.getByRole('option', { name: /^Slide 1:/ }).locator('.haoua-background'),
  ).toHaveCount(1);

  // Undo shows it again.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(behind).toHaveCount(1);
});
