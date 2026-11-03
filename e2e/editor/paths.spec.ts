import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Stage R: motion paths drawn and edited on the stage, started by a trigger and shown on the
// timeline; more entrance effects; a slide's fade transition.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

async function rectangleOnSlide3(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await page.getByRole('button', { name: 'Shape' }).click();
  await page.getByRole('menuitem', { name: 'Rectangle' }).click();
  await expect(page.getByText('Selected: Rectangle 1')).toBeAttached();
}

test('a line path is added, dragged on the stage, started by a trigger, shown on the timeline', async ({
  page,
}) => {
  await rectangleOnSlide3(page);
  const paths = side(page).getByRole('group', { name: 'Motion paths' });
  await paths.getByRole('button', { name: 'Add a line' }).click();
  const across = paths.getByLabel('Across (to the right in English)');
  await expect(across).toHaveValue('300');

  // Drag its end 100 screen pixels down: the path now goes down too.
  const end = page.locator('[data-path-end]');
  const box = await end.boundingBox();
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box || !stage) throw new Error('not visible');
  const scale = stage.width / 1280;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 100, { steps: 5 });
  await page.mouse.up();
  await expect(paths.getByRole('textbox', { name: 'Down', exact: true })).toHaveValue(
    String(Math.round(100 / scale)),
  );
  await expect(across).toHaveValue('300');
  // The object stays selected: the drag didn't pick or move anything on the stage.
  await expect(page.getByText('Selected: Rectangle 1')).toBeAttached();

  // An arc gets a curve handle too.
  await paths.getByRole('button', { name: 'Add an arc' }).click();
  await expect(page.locator('[data-path-bend]')).toHaveCount(1);
  await expect(page.locator('[data-path-end]')).toHaveCount(2);

  // Started when the timeline starts, as Storyline does, and shown under the object's bar.
  await expect(page.locator('[data-path-mark]')).toHaveCount(2);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await expect(
    side(page).getByText('When the slide starts, move Rectangle 1 along Line 1.'),
  ).toBeVisible();

  // Deleting the path takes its trigger with it.
  await side(page).getByRole('tab', { name: 'Properties' }).click();
  await paths.getByRole('button', { name: 'Delete Line 1' }).click();
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await expect(side(page).getByText(/along Line 1/)).toHaveCount(0);
  await expect(side(page).getByText(/along Arc 1/)).toBeVisible();
});

test('a trigger can move an object along a path on a click', async ({ page }) => {
  await rectangleOnSlide3(page);
  await side(page)
    .getByRole('group', { name: 'Motion paths' })
    .getByRole('button', { name: 'Add an arc' })
    .click();
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side(page).getByLabel('Action 1', { exact: true }).selectOption('movePath');
  await expect(side(page).getByLabel('Path for action 1')).toHaveValue(/.+/);
  await expect(side(page).locator('button[aria-expanded="true"]')).toHaveText(
    'When the learner clicks Rectangle 1, move Rectangle 1 along Arc 1.',
  );
});

test('more entrance effects, with directions only where they have one', async ({ page }) => {
  await rectangleOnSlide3(page);
  const entrance = side(page).getByRole('group', { name: 'Entrance' });
  const effect = entrance.getByRole('combobox', { name: 'Effect', exact: true });
  await effect.selectOption('wipe');
  await expect(entrance.getByRole('combobox', { name: 'From', exact: true })).toHaveValue('start');
  await effect.selectOption('split');
  await expect(entrance.getByRole('combobox', { name: 'From', exact: true })).toHaveCount(0);
  await expect(entrance.getByRole('combobox', { name: 'Opens', exact: true })).toHaveValue('start');
  await effect.selectOption('zoom');
  await expect(entrance.getByRole('combobox', { name: 'Opens', exact: true })).toHaveCount(0);
  await expect(entrance.getByRole('combobox', { name: 'From', exact: true })).toHaveCount(0);
  await effect.selectOption('bounce');
  await expect(entrance.getByRole('combobox', { name: 'From', exact: true })).toHaveValue('top');
});

test('a slide can fade in', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  const transition = side(page).getByLabel('Transition into this slide');
  await expect(transition).toHaveValue('none');
  await transition.selectOption('fade');
  await expect(side(page).getByLabel('How long the fade takes')).toHaveValue('0.5');
  await transition.selectOption('none');
  await expect(side(page).getByLabel('How long the fade takes')).toHaveCount(0);
});
