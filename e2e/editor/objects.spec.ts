import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Text boxes, shapes, buttons and hotspots (stage F7), added from the Insert bar.

async function openSlide(page: Page, name: RegExp) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name }).click();
}

/** Objects drawn on the stage (not in the thumbnails). */
const onStage = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object');

const editor = (page: Page) => page.locator('[data-text-editor] .ProseMirror');

test('Text box adds a box and opens it for typing', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await page.getByRole('button', { name: 'Text box' }).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('Check the sender first.');
  await page.keyboard.press('Escape');
  await expect(onStage(page).filter({ hasText: 'Check the sender first.' })).toHaveCount(1);
  await expect(page.getByText('Selected: Text box 1')).toBeAttached();
});

test('Shape offers a rectangle or an ellipse', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await page.getByRole('button', { name: 'Shape' }).click();
  await page.getByRole('menuitem', { name: 'Ellipse' }).click();
  await expect(page.getByText('Selected: Ellipse 1')).toBeAttached();
  const id = await page.locator('[data-selected]').getAttribute('data-selected');
  const ellipse = onStage(page).and(page.locator(`[data-object-id="${id}"]`));
  await expect(ellipse).toHaveCSS('border-radius', '50%');
  await expect(ellipse).toHaveClass(/haoua-shape/);
});

test('a button gets its label by double-clicking it', async ({ page }) => {
  await openSlide(page, /^Slide 1:/);
  await page.getByRole('button', { name: 'Button', exact: true }).click();
  await expect(page.getByText('Selected: Button 1')).toBeAttached();
  const box = await page.locator('[data-selected]').boundingBox();
  if (!box) throw new Error('no selection');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('Start');
  await page.keyboard.press('Escape');
  await expect(onStage(page).filter({ hasText: 'Start' })).toHaveClass(/haoua-button/);
});

test('hotspots show on the stage, though learners never see them', async ({ page }) => {
  await openSlide(page, /^Slide 3:/);
  // The sample's sender hotspot, over the picture.
  const sender = onStage(page).and(page.locator('.haoua-hotspot'));
  await expect(sender).toHaveCSS('outline-style', 'dashed');
  await page.getByRole('button', { name: 'Hotspot', exact: true }).click();
  await expect(page.getByText('Selected: Hotspot 1')).toBeAttached();
  await expect(onStage(page).and(page.locator('.haoua-hotspot'))).toHaveCount(2);
});

test('inserting again steps down and right instead of stacking exactly', async ({ page }) => {
  await openSlide(page, /^Slide 1:/);
  const geometry = async () => {
    const id = await page.locator('[data-selected]').getAttribute('data-selected');
    return onStage(page)
      .and(page.locator(`[data-object-id="${id}"]`))
      .evaluate((element) => [
        Number.parseFloat((element as HTMLElement).style.left),
        Number.parseFloat((element as HTMLElement).style.top),
      ]);
  };
  await page.getByRole('button', { name: 'Hotspot', exact: true }).click();
  const first = await geometry();
  await page.getByRole('button', { name: 'Hotspot', exact: true }).click();
  await expect(page.getByText('Selected: Hotspot 2')).toBeAttached();
  const second = await geometry();
  expect(second).toEqual([(first[0] ?? 0) + 24, (first[1] ?? 0) + 24]);
});
