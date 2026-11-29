import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Align and distribute (Phase 5, stage 5A4, ADR 0041): logical directions, in the language
// being edited.

const onStage = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object');
const object = (page: Page, id: string) =>
  onStage(page).and(page.locator(`[data-object-id="${id}"]`));

/** Shapes on slide 2 at these x positions, in rows far apart, the second wider; their IDs. */
async function shapes(page: Page, xs: string[]) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const ids: string[] = [];
  for (const x of xs) {
    // Opening the menu again if a redraw closed it.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Shape' }).click();
      await page.getByRole('menuitem', { name: 'Rectangle' }).click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    const field = page.getByRole('textbox', { name: 'X', exact: true });
    await field.fill(x);
    await field.press('Enter');
    const y = page.getByRole('textbox', { name: 'Y', exact: true });
    await y.fill(String(150 + ids.length * 160));
    await y.press('Enter');
    if (ids.length === 1) {
      const width = page.getByRole('textbox', { name: 'Width', exact: true });
      await width.fill('300');
      await width.press('Enter');
    }
    const id = (await page.locator('[data-selected]').getAttribute('data-selected')) ?? '';
    await page.locator('[role="application"]').focus();
    await expect(y).toHaveValue(String(150 + ids.length * 160));
    ids.push(id);
  }
  return ids;
}

async function selectAll(page: Page, ids: string[]) {
  for (const [index, id] of ids.entries()) {
    const box = await object(page, id).boundingBox();
    if (!box) throw new Error(`${id} not drawn`);
    if (index > 0) await page.keyboard.down('Shift');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    if (index > 0) await page.keyboard.up('Shift');
  }
}

const left = async (page: Page, id: string) => (await object(page, id).boundingBox())?.x ?? 0;
const right = async (page: Page, id: string) => {
  const box = await object(page, id).boundingBox();
  return (box?.x ?? 0) + (box?.width ?? 0);
};

test('align to the start lines up left edges in English and right edges in Arabic', async ({
  page,
}) => {
  const [a, b] = await shapes(page, ['100', '500']);
  if (!a || !b) throw new Error('two shapes');
  await selectAll(page, [a, b]);
  await page.getByRole('button', { name: /^Align to the start/ }).click();
  await expect
    .poll(async () => Math.round(await left(page, b)))
    .toBe(Math.round(await left(page, a)));

  // In Arabic, start is the right edge: aligned in Arabic only.
  // The selection stays when the language changes.
  await page.keyboard.press('F8');
  await expect(page.getByText(/^Selected:/)).toContainText('Rectangle 2');
  await expect(page.getByRole('button', { name: /^Distribute across/ })).toBeDisabled();
  await page.getByRole('button', { name: /^Align to the start/ }).click();
  await expect
    .poll(async () => Math.round(await right(page, b)))
    .toBe(Math.round(await right(page, a)));
});

test('distribute across evens the gaps between three objects', async ({ page }) => {
  const ids = await shapes(page, ['100', '300', '900']);
  await selectAll(page, ids);
  await page.getByRole('button', { name: /^Distribute across/ }).click();
  const [a, b, c] = ids as [string, string, string];
  await expect
    .poll(async () => Math.round((await left(page, b)) - (await right(page, a))))
    .toBe(Math.round((await left(page, c)) - (await right(page, b))));
});
