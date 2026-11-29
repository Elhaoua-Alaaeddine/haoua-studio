import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The format painter and the animation painter (Phase 5, stage 5A5, ADR 0041).

const onStage = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object');
const object = (page: Page, id: string) =>
  onStage(page).and(page.locator(`[data-object-id="${id}"]`));

/** Two rectangles on slide 2, far apart; their IDs. */
async function two(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const ids: string[] = [];
  for (const y of ['150', '450']) {
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Shape' }).click();
      await page.getByRole('menuitem', { name: 'Rectangle' }).click({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    const field = page.getByRole('textbox', { name: 'Y', exact: true });
    await field.fill(y);
    await field.press('Enter');
    const id = (await page.locator('[data-selected]').getAttribute('data-selected')) ?? '';
    await page.locator('[role="application"]').focus();
    await expect(field).toHaveValue(y);
    ids.push(id);
  }
  return ids as [string, string];
}

async function click(page: Page, id: string) {
  const box = await object(page, id).boundingBox();
  if (!box) throw new Error(`${id} not drawn`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test('the format painter gives the next object clicked the first one’s look', async ({ page }) => {
  const [source, target] = await two(page);
  await click(page, source);
  const corners = page.getByRole('textbox', { name: 'Rounded corners', exact: true });
  await corners.fill('30');
  await corners.press('Enter');
  await expect(object(page, source)).toHaveCSS('border-radius', '30px');
  await page.getByRole('button', { name: 'Format painter' }).click();
  await expect(page.getByRole('button', { name: 'Format painter' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await click(page, target);
  await expect(object(page, target)).toHaveCSS('border-radius', '30px');
  // Used once: the painter is put down.
  await expect(page.getByRole('button', { name: 'Format painter' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('the animation painter gives the entrance; Escape puts a painter down', async ({ page }) => {
  const [source, target] = await two(page);
  await click(page, source);
  const entrance = page.getByRole('group', { name: 'Entrance' });
  await entrance.getByLabel('Effect').selectOption('fly');
  await page.getByRole('button', { name: 'Animation painter' }).click();
  await click(page, target);
  await expect(page.getByRole('group', { name: 'Entrance' }).getByLabel('Effect')).toHaveValue(
    'fly',
  );

  await click(page, source);
  await page.getByRole('button', { name: 'Animation painter' }).dblclick();
  await page.locator('[role="application"]').focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Animation painter' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});
