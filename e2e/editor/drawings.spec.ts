import { expect, type Page, test } from '@playwright/test';
import { insert, openEditor } from './helpers';

// Icons and illustrations (stage M, ADR 0019): the searchable icon picker, outline or filled;
// colour roles and motion in Properties; the illustration library's placeholders, marked as
// such, with their moving parts; and the pre-publish check's reminder.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

async function insertIcon(page: Page, search: string, name: string) {
  await insert(page, 'Icon…');
  const picker = page.getByRole('dialog', { name: 'Insert an icon' });
  // The count, not "Loading the icons…": the search runs once they have loaded.
  await expect(picker.getByRole('status')).toHaveText(/\d icons/);
  await picker.getByLabel('Search icons', { exact: true }).fill(search);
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
  await side(page).getByRole('combobox', { name: 'Style', exact: true }).selectOption('fill');
  await expect(side(page).getByRole('combobox', { name: 'Style', exact: true })).toHaveValue(
    'fill',
  );
  await icon.getByRole('button', { name: /Accent colour/ }).click();
  await expect(icon.getByRole('button', { name: /Accent colour/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Decorative to start with: most icons sit beside text that says the same.
  await expect(side(page).getByLabel('Decorative', { exact: true })).toBeChecked();

  const motion = side(page).getByRole('group', { name: 'Motion', exact: true }).last();
  await motion
    .getByRole('combobox', { name: 'Movement', exact: true })
    .selectOption({ label: 'Sway' });
  await expect(motion.getByLabel('Repeat', { exact: true })).toBeChecked();
  // A swap asks which icon it turns into.
  await motion
    .getByRole('combobox', { name: 'Movement', exact: true })
    .selectOption({ label: 'Swap icon' });
  const swap = page.getByRole('dialog', { name: 'Icon to swap to' });
  await swap.getByLabel('Search icons', { exact: true }).fill('lock open');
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

test('the illustration library: our starter set, each with its use, then marked placeholders', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await insert(page, 'Illustration…');
  const library = page.getByRole('dialog', { name: 'Illustrations' });
  const cards = library.getByRole('listitem');
  // Session 3 on 0.8.3 (ADR 0050): the starter set first, the two placeholders last.
  await expect(cards.first()).toContainText('A file from a stranger');
  await expect(cards.first()).toContainText('For files, photos or requests sent by people');
  await expect(cards.first()).not.toContainText('Placeholder');
  await expect(cards.last()).toContainText('Placeholder');
  await expect(library.getByText('Placeholder', { exact: true })).toHaveCount(2);
  await library.getByRole('button', { name: /A phishing email/ }).click();
  await expect(library).toBeHidden();

  // Its parts move as drawn; its alt text is ready for when it is made meaningful.
  await expect(side(page)).not.toContainText('A placeholder. Replace it before publishing.');
  const parts = side(page).getByRole('group', { name: 'Moving parts' });
  await expect(
    parts
      .getByRole('group', { name: 'Part “letter”' })
      .getByRole('combobox', { name: 'Movement', exact: true }),
  ).toHaveValue('float');
  await expect(
    parts
      .getByRole('group', { name: 'Part “badge”' })
      .getByRole('combobox', { name: 'Movement', exact: true }),
  ).toHaveValue('pulse');
  await expect(page.locator('.haoua-editor-stage [data-part="letter"]')).toHaveCount(1);
  await side(page).getByLabel('Decorative', { exact: true }).uncheck();
  await expect(side(page).getByLabel('Alt text in English', { exact: true })).toHaveValue(
    'A fishing hook pulls a letter out of its envelope, with a warning beside it.',
  );

  // A placeholder: Properties says so, and the check reminds the author, without blocking.
  await insert(page, 'Illustration…');
  await library.getByRole('button', { name: /Placeholder: an idea/ }).click();
  await expect(side(page)).toContainText('A placeholder. Replace it before publishing.');
  const bulb = side(page)
    .getByRole('group', { name: 'Moving parts' })
    .getByRole('group', { name: 'Part “bulb”' });
  await bulb
    .getByRole('combobox', { name: 'Movement', exact: true })
    .selectOption({ label: 'Spin' });
  await expect(bulb.getByRole('combobox', { name: 'Movement', exact: true })).toHaveValue('spin');
  // No dashed frame on the stage.
  await expect(
    page.locator('.haoua-editor-stage .haoua-illustration rect[stroke-dasharray]'),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(publish).toContainText('is a placeholder illustration. Replace it.');
  await expect(publish).not.toContainText('“A phishing email” (slide 2) is a placeholder');
  await expect(publish.locator('[data-issues="error"]')).toHaveCount(0);
});

test('the playhead shows an icon’s motion on the stage', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await insertIcon(page, 'gear', 'Gear');
  await side(page)
    .getByRole('group', { name: 'Motion', exact: true })
    .last()
    .getByRole('combobox', { name: 'Movement', exact: true })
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
