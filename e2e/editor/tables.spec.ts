import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Tables (Phase 5, stage 5A6, ADR 0041): insert, write in a cell in place, more rows, and the
// columns right to left in Arabic.

const drawnTable = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object.haoua-table');
const editor = (page: Page) => page.locator('[data-text-editor] .ProseMirror');

test('a table: write in a cell, add a row, and see the columns run right to left in Arabic', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await expect(page.getByText(/^Selected: Table 1/)).toBeAttached();
  await expect(drawnTable(page).locator('tr')).toHaveCount(3);

  // Write in the first header cell, in English.
  const first = drawnTable(page).locator('th').first();
  const box = await first.boundingBox();
  if (!box) throw new Error('no cell');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.insertText('Who to call');
  await page.keyboard.press('Escape');
  await expect(drawnTable(page).locator('th').first()).toHaveText('Who to call');

  // One more row from Properties.
  const rows = page.getByRole('textbox', { name: 'Rows', exact: true });
  await rows.fill('4');
  await rows.press('Enter');
  await expect(drawnTable(page).locator('tr')).toHaveCount(4);

  // In Arabic, the first column is on the right.
  await page.keyboard.press('F8');
  const cells = drawnTable(page).locator('tr').first().locator('th');
  const a = await cells.nth(0).boundingBox();
  const b = await cells.nth(1).boundingBox();
  expect((a?.x ?? 0) > (b?.x ?? 0)).toBe(true);
});
