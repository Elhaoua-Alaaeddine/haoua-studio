import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The trigger panel (stage F12): triggers as sentences, built from dropdowns, switched on and
// off, reordered and deleted. Slide 2 of the sample has three triggers.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

/** The sentence of the trigger being edited. */
const opened = (page: Page) => side(page).locator('button[aria-expanded="true"]');

async function openTriggers(page: Page, slide: RegExp) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: slide }).click();
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
}

const sentences = (page: Page) =>
  side(page)
    .locator('button[aria-expanded]')
    .evaluateAll((buttons) => buttons.map((b) => b.textContent));

test('lists the slide’s triggers as sentences, by layer, in the order they run', async ({
  page,
}) => {
  await openTriggers(page, /^Slide 2:/);
  expect(await sentences(page)).toEqual([
    'When the learner clicks Next, go to the next slide.',
    'When the learner clicks Why button, show the layer Why it matters.',
    'When the learner clicks Close button, hide the layer Why it matters.',
  ]);
  await expect(side(page).getByRole('region', { name: 'Layer: Why it matters' })).toBeVisible();
});

test('a trigger is built from dropdowns, starting from the selected object', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.click(box.x + 150 * scale, box.y + 460 * scale);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await expect(opened(page)).toHaveText(
    'When the learner clicks Why button, show the layer Why it matters.',
  );

  await side(page).getByLabel('Action 1', { exact: true }).selectOption('jumpToSlide');
  await side(page)
    .getByLabel('Slide for action 1', { exact: true })
    .selectOption({ label: 'slide 5, Your result' });
  await side(page).getByRole('button', { name: 'Add condition' }).click();
  await expect(opened(page)).toHaveText(
    'When the learner clicks Why button, go to slide 5, Your result, only if Score is at least 80.',
  );
  await side(page).getByRole('button', { name: 'Add action' }).click();
  await side(page).getByLabel('Action 2', { exact: true }).selectOption('submitAnswer');
  await expect(opened(page)).toContainText('go to slide 5, Your result, then submit the answer');
});

test('switching a trigger off keeps it, struck through; undo and delete work', async ({ page }) => {
  await openTriggers(page, /^Slide 2:/);
  const first = side(page).getByRole('switch', { name: 'Trigger 1 is on' }).first();
  await first.uncheck();
  const sentence = side(page).locator('button[aria-expanded]').first();
  await expect(sentence).toHaveCSS('text-decoration-line', 'line-through');

  await side(page).getByRole('button', { name: 'Delete trigger 1' }).first().click();
  expect(await sentences(page)).toHaveLength(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await sentences(page)).toHaveLength(3);
});

test('triggers can run earlier or later', async ({ page }) => {
  await openTriggers(page, /^Slide 2:/);
  await side(page).getByRole('button', { name: 'Run trigger 2 earlier' }).click();
  expect((await sentences(page)).slice(0, 2)).toEqual([
    'When the learner clicks Why button, show the layer Why it matters.',
    'When the learner clicks Next, go to the next slide.',
  ]);
});
