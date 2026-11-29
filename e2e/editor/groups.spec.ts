import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Groups (Phase 5, stage 5A3, ADR 0041): Ctrl+G groups, a click on a member picks the group,
// a double-click picks the member, dragging the group moves its members, Ctrl+Shift+G
// ungroups.

const onStage = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object');
const object = (page: Page, id: string | null) =>
  onStage(page).and(page.locator(`[data-object-id="${id}"]`));
const status = (page: Page) => page.getByText(/^Selected:/);

/** A rectangle and an ellipse side by side on slide 2; returns their IDs. */
async function twoShapes(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const ids: string[] = [];
  for (const [kind, x] of [
    ['Rectangle', '100'],
    ['Ellipse', '400'],
  ] as const) {
    // Opening the menu again if a redraw closed it.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Shape' }).click();
      await page.getByRole('menuitem', { name: kind }).click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    const field = page.getByRole('textbox', { name: 'X', exact: true });
    await field.fill(x);
    await field.press('Enter');
    const y = page.getByRole('textbox', { name: 'Y', exact: true });
    await y.fill('500');
    await y.press('Enter');
    const id = (await page.locator('[data-selected]').getAttribute('data-selected')) ?? '';
    // The new place is stored before the next shape goes in (a field saves when it loses focus).
    await expect
      .poll(async () => Math.round((await object(page, id).boundingBox())?.y ?? 0))
      .toBeGreaterThan(0);
    await page.locator('[role="application"]').focus();
    await expect(y).toHaveValue('500');
    ids.push(id);
  }
  return ids as [string, string];
}

async function centre(page: Page, id: string) {
  const box = await object(page, id).boundingBox();
  if (!box) throw new Error(`${id} not on the stage`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('Ctrl+G groups; a click picks the group, a double-click its member; dragging moves both', async ({
  page,
}) => {
  const [rectangle, ellipse] = await twoShapes(page);
  const r = await centre(page, rectangle);
  await page.keyboard.down('Shift');
  await page.mouse.click(r.x, r.y);
  await page.keyboard.up('Shift');
  await page.locator('[role="application"]').focus();
  await page.keyboard.press('Control+g');
  await expect(status(page)).toHaveText('Selected: Group 1');
  await expect(
    page.getByText('Its objects move, resize, show, hide and animate together'),
  ).toBeVisible();

  // A click on a member picks the group; dragging it moves both members.
  const before = await object(page, ellipse).boundingBox();
  const e = await centre(page, ellipse);
  await page.mouse.move(e.x, e.y);
  await page.mouse.down();
  await page.mouse.move(e.x + 60, e.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(status(page)).toHaveText('Selected: Group 1');
  await expect
    .poll(async () => (await object(page, ellipse).boundingBox())?.x ?? 0)
    .toBeGreaterThan((before?.x ?? 0) + 20);
  const movedRectangle = await object(page, rectangle).boundingBox();
  expect(movedRectangle?.x ?? 0).toBeGreaterThan(r.x - 200);

  // A double-click picks the member on its own.
  const again = await centre(page, ellipse);
  await page.mouse.dblclick(again.x, again.y);
  await expect(status(page)).toHaveText('Selected: Ellipse 1');

  // Ctrl+Shift+G ungroups: the members stay, selected.
  // Away from the group, then back: a click picks the whole group again.
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.click(stage.x + 4, stage.y + stage.height - 4);
  await expect(status(page)).toHaveCount(0);
  await page.mouse.click(again.x, again.y);
  await expect(status(page)).toHaveText('Selected: Group 1');
  await page.keyboard.press('Control+Shift+g');
  await expect(status(page)).toContainText('Rectangle 1');
  await expect(status(page)).toContainText('Ellipse 1');
  await expect(onStage(page).and(page.locator('.haoua-group'))).toHaveCount(0);
});

test('one object alone can’t be grouped: the editor says why', async ({ page }) => {
  await twoShapes(page);
  await page.locator('[role="application"]').focus();
  await page.keyboard.press('Control+g');
  await expect(page.getByText('Select at least two objects to group them.')).toBeVisible();
});
