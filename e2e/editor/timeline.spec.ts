import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The timeline (stage L, ADR 0018), as in Storyline: in the bottom panel beside the layers, a
// row per object with a bar for when it shows, a playhead that plays the slide on the stage, the
// timeline's end and cue points; animations and layouts in Properties. Slide 2 of the sample
// has a Title, a Body and a Why button on a 5-second timeline, and a Why it matters layer.

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' });
const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

async function slideTwo(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
}

test('a row per object, top first; bars move and change length with the keyboard', async ({
  page,
}) => {
  await slideTwo(page);
  await expect(timeline(page).getByRole('heading')).toHaveText('Timeline of the slide');
  const bars = timeline(page).getByRole('slider', { name: /^When “/ });
  await expect(bars).toHaveCount(3);
  await expect(bars.first()).toHaveAccessibleName('When “Why button” shows');

  const title = timeline(page).getByRole('slider', { name: 'When “Title” shows' });
  await expect(title).toHaveAttribute('aria-valuetext', 'From 0.0 s to the end of the timeline');
  await title.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(title).toHaveAttribute('aria-valuetext', 'From 1.1 s to the end of the timeline');

  const ends = timeline(page).getByRole('slider', { name: '“Title” disappears at' });
  await ends.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(title).toHaveAttribute('aria-valuetext', 'From 1.1 s to 4.0 s');
  // Past the end, the timeline grows, as in Storyline.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(title).toHaveAttribute('aria-valuetext', 'From 1.1 s to 7.0 s');
  await expect(timeline(page).getByRole('slider', { name: 'End of the timeline' })).toHaveAttribute(
    'aria-valuetext',
    '7.0 s',
  );
  await page.keyboard.press('End');
  await expect(title).toHaveAttribute('aria-valuetext', 'From 1.1 s to the end of the timeline');
});

test('the playhead plays the slide on the stage, and Back to editing shows everything again', async ({
  page,
}) => {
  await slideTwo(page);
  await timeline(page).getByRole('slider', { name: 'When “Title” shows' }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  // A 20-second timeline, so a busy machine can't reach its end, which stops playing, before
  // the test pauses it. Each press is an edit: 55 of them once used up the test's time in CI.
  await timeline(page).getByRole('slider', { name: 'End of the timeline' }).focus();
  for (let second = 0; second < 15; second++) await page.keyboard.press('Shift+ArrowRight');
  const stageTitle = page.locator('.haoua-editor-stage [data-object-id]').first();
  await timeline(page).getByRole('button', { name: 'Play the timeline on the stage' }).click();
  await expect(timeline(page).getByRole('status')).not.toHaveText(/^0\.0 s of/);
  await expect(timeline(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  await timeline(page).getByRole('button', { name: 'Pause' }).click();
  await timeline(page).getByRole('button', { name: 'Back to editing' }).click();
  await expect(timeline(page).getByRole('button', { name: 'Back to editing' })).toBeDisabled();
  await expect(stageTitle).toBeVisible();
});

test('a cue point is named, moved with the keyboard, and triggers can wait for it', async ({
  page,
}) => {
  await slideTwo(page);
  await timeline(page).getByRole('button', { name: 'Cue point' }).click();
  const name = timeline(page).getByLabel('Cue point’s name', { exact: true });
  await name.fill('Show tip');
  await name.press('Enter');
  const cue = timeline(page).getByRole('slider', { name: 'Cue point “Show tip”' });
  await expect(cue).toHaveAttribute('aria-valuetext', '0.0 s');
  await cue.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(cue).toHaveAttribute('aria-valuetext', '2.0 s');

  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side(page)
    .getByLabel('When', { exact: true })
    .selectOption({ label: 'The timeline reaches Show tip' });
  await expect(side(page).locator('button[aria-expanded="true"]')).toContainText(
    'When the timeline reaches Show tip',
  );
});

test('animation presets and layouts are in Properties', async ({ page }) => {
  await slideTwo(page);
  await timeline(page).getByRole('button', { name: 'Body', exact: true }).click();
  await side(page)
    .getByRole('combobox', { name: 'Preset', exact: true })
    .selectOption({ label: 'Points one by one' });
  const entrance = side(page).getByRole('group', { name: 'Entrance' });
  await expect(entrance.getByRole('combobox', { name: 'Effect', exact: true })).toHaveValue(
    'float',
  );
  await expect(entrance.getByLabel('One point at a time', { exact: true })).toBeChecked();
  await entrance.getByRole('combobox', { name: 'Effect', exact: true }).selectOption('fly');
  await expect(entrance.getByRole('combobox', { name: 'From', exact: true })).toHaveValue('bottom');
  await entrance.getByRole('combobox', { name: 'From', exact: true }).selectOption('start');

  // Nothing selected: the slide's own properties, with its layout.
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await side(page)
    .getByRole('combobox', { name: 'Layout', exact: true })
    .selectOption({ label: 'Title, points, illustration' });
  await expect(side(page).getByRole('combobox', { name: 'Layout', exact: true })).toHaveValue(
    'titlePointsIllustration',
  );
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(side(page).getByRole('combobox', { name: 'Layout', exact: true })).toHaveValue('');
});

test('a bar is dragged with the mouse, snapping to a cue point; a layer has its own timeline', async ({
  page,
}) => {
  await slideTwo(page);
  await timeline(page).getByRole('button', { name: 'Cue point' }).click();
  await timeline(page).getByLabel('Cue point’s name', { exact: true }).press('Enter');
  const cue = timeline(page).getByRole('slider', { name: 'Cue point “Cue 1”' });
  await cue.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight');

  const title = timeline(page).getByRole('slider', { name: 'When “Title” shows' });
  const box = await title.boundingBox();
  if (!box) throw new Error('no bar');
  // About 1.95 s to the right: it snaps to the cue point at 2 s.
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 40 + 156, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(title).toHaveAttribute('aria-valuetext', 'From 2.0 s to the end of the timeline');

  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option', { name: /Why it matters/ })
    .click();
  await expect(timeline(page).getByRole('heading')).toHaveText(
    'Timeline of the layer “Why it matters”',
  );
  await expect(timeline(page).getByRole('slider', { name: 'End of the timeline' })).toHaveAttribute(
    'aria-valuetext',
    '5.0 s',
  );
});
