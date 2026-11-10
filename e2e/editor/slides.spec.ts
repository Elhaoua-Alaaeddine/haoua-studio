import { expect, type Page, test } from '@playwright/test';
import { closeProject, openEditor } from './helpers';

// The slide list (stage F2): add, delete, duplicate, reorder, on the sample course.

const SAMPLE = [
  'Slide 1: Choose your language',
  'Slide 2: Spot the phishing email',
  'Slide 3: Three warning signs',
  'Slide 4: Question',
  'Slide 5: Your result',
] as const;

/** The slide list only: the layers panel lists options too. */
const slideList = (page: Page) => page.getByRole('listbox', { name: 'Slides in course order' });
/** The slides, without the course background pinned above them. */
const slideOptions = (page: Page) => slideList(page).getByRole('option', { name: /^Slide \d+:/ });

async function openSample(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await expect(slideOptions(page)).toHaveCount(5);
}

const names = (page: Page) =>
  slideOptions(page).evaluateAll((options) =>
    // Their names: the content screen readers read, number and title (WCAG 2.5.3).
    options.map((option) => option.querySelector('.sr-only')?.textContent ?? null),
  );

test('shows every slide with its number, title and a picture of it', async ({ page }) => {
  await openSample(page);
  expect(await names(page)).toEqual(SAMPLE);
  await expect(page.getByRole('option', { name: SAMPLE[0] })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // The thumbnail of slide 3 is drawn by the player, picture included.
  const third = page.getByRole('option', { name: SAMPLE[2] });
  await expect(third.locator('img')).toHaveAttribute('src', /^blob:/);
  await third.click();
  await expect(page.getByRole('application', { name: 'Stage: Three warning signs' })).toBeVisible();
});

test('the keyboard selects, moves, duplicates and deletes slides; undo puts them back', async ({
  page,
}) => {
  await openSample(page);
  await page.getByRole('option', { name: SAMPLE[0] }).click();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: SAMPLE[1] })).toBeFocused();

  await page.keyboard.press('Alt+ArrowDown');
  expect(await names(page)).toEqual([
    'Slide 1: Choose your language',
    'Slide 2: Three warning signs',
    'Slide 3: Spot the phishing email',
    'Slide 4: Question',
    'Slide 5: Your result',
  ]);
  await expect(
    page.getByRole('option', { name: 'Slide 3: Spot the phishing email' }),
  ).toBeFocused();

  await page.keyboard.press('Control+d');
  await expect(slideOptions(page)).toHaveCount(6);
  await expect(
    page.getByRole('option', { name: 'Slide 4: Spot the phishing email' }),
  ).toBeFocused();

  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await expect(slideOptions(page)).toHaveCount(4);

  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  expect(await names(page)).toEqual(SAMPLE);
});

test('New slide adds a blank slide after the selected one, also with Ctrl+M', async ({ page }) => {
  await openSample(page);
  await page.getByRole('option', { name: SAMPLE[1] }).click();
  await page.getByRole('button', { name: 'New slide' }).click();
  await expect(page.getByRole('option', { name: 'Slide 3: Untitled slide' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Control+m');
  await expect(slideOptions(page)).toHaveCount(7);
  await expect(page.getByRole('option', { name: 'Slide 4: Untitled slide' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('a slide dragged with the mouse lands where it is dropped, and stays there', async ({
  page,
}) => {
  await openSample(page);
  const first = page.getByRole('option', { name: SAMPLE[0] });
  const third = page.getByRole('option', { name: SAMPLE[2] });
  const from = await first.boundingBox();
  const to = await third.boundingBox();
  if (!from || !to) throw new Error('slides not visible');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2 + 10, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(() => names(page))
    .toEqual([
      'Slide 1: Spot the phishing email',
      'Slide 2: Three warning signs',
      'Slide 3: Choose your language',
      'Slide 4: Question',
      'Slide 5: Your result',
    ]);

  // The new order is saved: close and reopen.
  await closeProject(page);
  await page.getByRole('button', { name: /^Phishing basics \(sample\)/ }).click();
  await expect.poll(() => names(page)).toContain('Slide 3: Choose your language');
});

test('deleting every slide leaves a hint on what to do next', async ({ page }) => {
  await openSample(page);
  await page.getByRole('option', { name: SAMPLE[0] }).click();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Delete');
  await expect(page.getByRole('complementary', { name: 'Slides' })).toContainText(
    'Add one with New slide (Ctrl+M)',
  );
  await expect(page.getByText('Add a slide to start building your course.')).toBeVisible();
});

test('Click to reveal adds a slide whose buttons each open their own layer', async ({ page }) => {
  await openSample(page);
  await slideOptions(page).nth(1).click();
  await page.getByRole('button', { name: 'More kinds of slide' }).click();
  await page.getByRole('menuitem', { name: 'Click to reveal', exact: true }).click();
  await expect.poll(async () => (await names(page))[2]).toBe('Slide 3: Key points');
  await expect(slideOptions(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  for (const layer of ['Point 1', 'Point 2', 'Point 3']) {
    await expect(page.getByRole('option', { name: new RegExp(`^${layer},`) })).toBeVisible();
  }

  // In the preview, a button opens its layer and Close shuts it.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const player = page.frameLocator('iframe[title="Course preview"]');
  await player.getByRole('button', { name: 'Point 2' }).click();
  const shown = player.getByText('Write what this point explains.').filter({ visible: true });
  await expect(shown).toHaveCount(1);
  await player.getByRole('button', { name: 'Close' }).click();
  await expect(shown).toHaveCount(0);
});

test('the course background is pinned above the slides and reached with the arrow keys', async ({
  page,
}) => {
  await openSample(page);
  const background = slideList(page).getByRole('option', { name: 'Course background' });
  await expect(slideList(page).getByRole('option').first()).toHaveAttribute(
    'aria-label',
    'Course background',
  );
  await page.getByRole('option', { name: SAMPLE[0] }).click();
  await page.keyboard.press('ArrowUp');
  await expect(background).toBeFocused();
  await expect(background).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByText('Editing the course background: changes appear on every slide'),
  ).toBeVisible();
  // It can't be moved, copied or deleted.
  await page.keyboard.press('Delete');
  await page.keyboard.press('Alt+ArrowDown');
  expect(await names(page)).toEqual(SAMPLE);
  await expect(page.getByRole('button', { name: 'Delete slide' })).toBeDisabled();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: SAMPLE[0] })).toBeFocused();
  await expect(page.getByText('Editing the course background')).toHaveCount(0);
});
