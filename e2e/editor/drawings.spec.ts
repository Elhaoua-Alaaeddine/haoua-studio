import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Icons and illustrations (stage M, ADR 0019): the searchable icon picker, outline or filled;
// colour roles and motion in Properties; the illustration library's placeholders, marked as
// such, with their moving parts; and the pre-publish check's reminder.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

async function insertIcon(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: 'Icon…' }).click();
  const picker = page.getByRole('dialog', { name: 'Insert an icon' });
  // The count, not "Loading the icons…": the search runs once they have loaded.
  await expect(picker.getByRole('status')).toHaveText(/\d icons/);
  await picker.getByLabel('Search icons').fill(search);
  await picker.getByRole('button', { name, exact: true }).click();
  await expect(picker).toBeHidden();
}

test('an icon is found by what it shows, recoloured by a role, and set moving', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await insertIcon(page, 'idea', 'Lightbulb');

  const icon = side(page).getByRole('group', { name: 'Icon' });
  await expect(side(page).getByLabel(/^Name/)).toHaveValue('Lightbulb');
  await expect(page.locator('.haoua-editor-stage .haoua-icon svg path')).toHaveCount(1);
  await side(page).getByLabel('Style').selectOption('fill');
  await expect(side(page).getByLabel('Style')).toHaveValue('fill');
  await icon.getByRole('button', { name: /Accent colour/ }).click();
  await expect(icon.getByRole('button', { name: /Accent colour/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Decorative to start with: most icons sit beside text that says the same.
  await expect(side(page).getByLabel('Decorative')).toBeChecked();

  const motion = side(page).getByRole('group', { name: 'Motion', exact: true }).last();
  await motion.getByLabel('Movement').selectOption({ label: 'Sway' });
  await expect(motion.getByLabel('Keep repeating while it shows')).toBeChecked();
  // A swap asks which icon it turns into.
  await motion.getByLabel('Movement').selectOption({ label: 'Swap to another icon' });
  const swap = page.getByRole('dialog', { name: 'The icon it swaps to' });
  await swap.getByLabel('Search icons').fill('lock open');
  await swap.getByRole('button', { name: 'Lock open', exact: true }).click();
  await expect(side(page)).toContainText('Swaps to: Lock open');
  await expect(page.locator('.haoua-editor-stage .haoua-glyph-swap')).toHaveCount(1);

  // On the timeline like any object.
  await expect(
    page
      .getByRole('region', { name: 'Timeline' })
      .getByRole('slider', { name: 'When “Lightbulb” shows' }),
  ).toBeVisible();
});

test('the illustration library offers only marked placeholders, whose parts move', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await page.getByRole('button', { name: 'Illustration…' }).click();
  const library = page.getByRole('dialog', { name: 'Illustrations' });
  const cards = library.getByRole('listitem');
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) {
    await expect(card).toContainText('Placeholder, not finished artwork');
  }
  await library.getByRole('button', { name: /Placeholder: an idea/ }).click();
  await expect(library).toBeHidden();

  await expect(side(page)).toContainText('A placeholder, not finished artwork');
  const parts = side(page).getByRole('group', { name: 'Moving parts' });
  await expect(
    parts.getByRole('group', { name: 'Part “rays”' }).getByLabel('Movement'),
  ).toHaveValue('drawOn');
  const bulb = parts.getByRole('group', { name: 'Part “bulb”' });
  await expect(bulb.getByLabel('Movement')).toHaveValue('pulse');
  await bulb.getByLabel('Movement').selectOption({ label: 'Spin' });
  await expect(bulb.getByLabel('Movement')).toHaveValue('spin');
  await expect(page.locator('.haoua-editor-stage [data-part="bulb"]')).toHaveCount(1);

  // The check reminds the author before publishing, without blocking.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(publish).toContainText('is a placeholder illustration, not finished artwork');
  await expect(publish.locator('[data-issues="error"]')).toHaveCount(0);
});

test('the playhead shows an icon’s motion on the stage', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await insertIcon(page, 'gear', 'Gear');
  await side(page)
    .getByRole('group', { name: 'Motion', exact: true })
    .last()
    .getByLabel('Movement')
    .selectOption({ label: 'Pulse' });
  const timeline = page.getByRole('region', { name: 'Timeline' });
  await timeline.getByRole('button', { name: 'Play the timeline on the stage' }).click();
  const moving = page.locator('.haoua-editor-stage .haoua-icon .haoua-motion');
  await expect
    .poll(() => moving.evaluate((g) => (g as SVGElement).style.transform))
    .toMatch(/scale/);
  await timeline.getByRole('button', { name: 'Pause' }).click();
  await timeline.getByRole('button', { name: 'Back to editing' }).click();
  await expect.poll(() => moving.evaluate((g) => (g as SVGElement).style.transform)).toBe('');
});
