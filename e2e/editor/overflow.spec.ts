import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Text that doesn't fit its box (stage AC): outlined on the stage, named in Properties and in
// the check before publishing, separately for English and Arabic, with three one-click fixes.

const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );
const warning = (page: Page) => page.locator('[data-overflow-warning]');
const outlined = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('[data-overflow]');
const publish = (page: Page) => page.getByRole('dialog', { name: 'Publish for LMS' });
const editing = (page: Page) => page.locator('[data-text-editor] .ProseMirror');

/** A new text box on slide 2 with `lines` paragraphs, in the language being edited. */
async function longBox(page: Page, lines: string[]) {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(1).click();
  await page.getByRole('button', { name: 'Text box' }).click();
  // Keys sent before the new box's editor has focus are lost (CI, 21 Nov: an empty box).
  await expect(editing(page)).toBeFocused();
  for (const [index, line] of lines.entries()) {
    if (index > 0) await page.keyboard.press('Enter');
    // Typed key by key, "- " starts a list (the editor's input rules don't see insertText).
    const list = line.startsWith('- ');
    if (list) await page.keyboard.type('- ');
    await page.keyboard.insertText(list ? line.slice(2) : line);
  }
  await expect(editing(page)).toContainText(lines.at(-1)?.replace(/^- /, '') ?? '');
  await page.keyboard.press('Escape');
}

const english = Array.from({ length: 14 }, (_, index) => `Line ${index + 1} of the text`);

test('English that runs past its box is outlined, named, and shrinks to fit', async ({ page }) => {
  await longBox(page, english.slice(0, 6));
  await expect(outlined(page)).toHaveCount(1);
  await expect(warning(page)).toContainText('This text doesn’t fit its box in English.');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const rows = publish(page).locator('[data-issues="warning"]').getByRole('listitem');
  await expect(rows.filter({ hasText: 'doesn’t fit its box in English' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'doesn’t fit its box in Arabic' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await warning(page).getByRole('button', { name: 'Shrink to fit' }).click();
  await expect(page.getByText(/^The text is \d+ px now, and fits\.$/)).toBeVisible();
  await expect(warning(page)).toHaveCount(0);
  await expect(outlined(page)).toHaveCount(0);
});

test('Arabic is measured on its own', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.keyboard.press('F8');
  await slides(page).nth(1).click();
  await page.getByRole('button', { name: 'Text box' }).click();
  await expect(editing(page)).toBeFocused();
  for (let index = 0; index < 8; index++) {
    if (index > 0) await page.keyboard.press('Enter');
    await page.keyboard.insertText(`السطر ${index + 1} من النص`);
  }
  await expect(editing(page)).toContainText('السطر 8 من النص');
  await page.keyboard.press('Escape');
  await expect(warning(page)).toContainText('in Arabic');
  await expect(warning(page)).not.toContainText('English');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const rows = publish(page).locator('[data-issues="warning"]').getByRole('listitem');
  await expect(rows.filter({ hasText: 'doesn’t fit its box in Arabic' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'doesn’t fit its box in English' })).toHaveCount(0);
});

test('what doesn’t fit moves to a reveal with a More button', async ({ page }) => {
  await longBox(page, english);
  await warning(page).getByRole('button', { name: 'Move the rest to a reveal' }).click();
  await expect(page.getByText(/a “More” button on the slide opens/)).toBeVisible();
  const layers = page.getByRole('listbox', { name: 'Layers of this slide, top first' });
  await expect(layers.getByRole('option', { name: /^More/ })).toHaveCount(1);
  await expect(outlined(page)).toHaveCount(0);
  const stage = page.locator('[role="application"]').locator('..');
  await expect(stage.locator('.haoua-object', { hasText: /^More$/ })).toHaveCount(1);
});

test('a list is split item by item, and the box ends above the More button (stage AC)', async ({
  page,
}) => {
  // "- " starts a bulleted list as the author types.
  await longBox(page, [`- ${english[0]}`, ...english.slice(1)]);
  const stage = page.locator('[role="application"]').locator('..');
  // The box on the slide itself: the layer's panel text comes after it.
  const box = stage.locator('.haoua-object', { has: page.locator('li') }).first();
  await expect(box.locator('li')).toHaveCount(english.length);
  await warning(page).getByRole('button', { name: 'Move the rest to a reveal' }).click();
  await expect(outlined(page)).toHaveCount(0);
  // Some items stay in the box; the rest are on the layer.
  const kept = await box.locator('li').count();
  expect(kept).toBeGreaterThan(1);
  expect(kept).toBeLessThan(english.length);
  const more = stage.locator('.haoua-object', { hasText: /^More$/ });
  const boxRect = await box.boundingBox();
  const moreRect = await more.boundingBox();
  if (!boxRect || !moreRect) throw new Error('not drawn');
  expect(boxRect.y + boxRect.height).toBeLessThanOrEqual(moreRect.y);
});

test('what doesn’t fit moves to a copy of the slide right after it', async ({ page }) => {
  await longBox(page, english);
  const before = await slides(page).count();
  await warning(page).getByRole('button', { name: 'Move the rest to a new slide' }).click();
  await expect(
    page.getByText('What didn’t fit is on a copy of the slide, right after it.'),
  ).toBeVisible();
  await expect(slides(page)).toHaveCount(before + 1);
  await expect(slides(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  const stage = page.locator('[role="application"]').locator('..');
  await expect(stage.locator('.haoua-object', { hasText: 'Line 14 of the text' })).toHaveCount(1);
  await expect(stage.locator('.haoua-object', { hasText: 'Line 1 of the text' })).toHaveCount(0);
  await slides(page).nth(1).click();
  await expect(stage.locator('.haoua-object', { hasText: 'Line 1 of the text' })).toHaveCount(1);
  await expect(stage.locator('.haoua-object', { hasText: 'Line 14 of the text' })).toHaveCount(0);
});
