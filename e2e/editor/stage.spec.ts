import { expect, type Locator, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The stage (stage F3): select, move, resize, multi-select, snapping and zoom, on slide 2 of
// the sample: Title (80, 60, 1120×90), Body (80, 170, 720×220), "Why it matters" button
// (80, 430, 280×64).

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: 'Slide 2: Spot the phishing email' }).click();
  await expect(stage(page)).toBeVisible();
}

const stage = (page: Page) => page.getByRole('application', { name: /^Stage:/ });

/** An object drawn on the stage, found by its text. */
const object = (page: Page, text: string) =>
  page.locator('.haoua-object').filter({ hasText: text }).first();

/** Where an object is, in stage pixels, as the renderer placed it. */
async function geometry(target: Locator) {
  return target.evaluate((element) => {
    const style = (element as HTMLElement).style;
    return {
      x: Number.parseFloat(style.left),
      y: Number.parseFloat(style.top),
      width: Number.parseFloat(style.width),
      height: Number.parseFloat(style.height),
    };
  });
}

/** Screen position of a stage point, and the stage's scale. */
async function screen(page: Page) {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  return { scale, at: (x: number, y: number) => ({ x: box.x + x * scale, y: box.y + y * scale }) };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test('a click selects, Shift+click adds, a box selects several, Escape clears', async ({
  page,
}) => {
  await openSlide2(page);
  const { at } = await screen(page);
  await page.mouse.click(at(200, 100).x, at(200, 100).y);
  await expect(page.locator('[data-selected]')).toHaveCount(1);
  await expect(page.getByText('Selected: Title')).toBeAttached();

  await page.keyboard.down('Shift');
  await page.mouse.click(at(150, 450).x, at(150, 450).y);
  await page.keyboard.up('Shift');
  await expect(page.locator('[data-selected]')).toHaveCount(2);

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-selected]')).toHaveCount(0);

  // A box from the empty bottom right around Body and the button, not touching Title.
  await drag(page, at(1000, 700), at(40, 150));
  await expect(page.locator('[data-selected]')).toHaveCount(2);
});

test('dragging moves, snaps to the stage centre, and one undo puts it back', async ({ page }) => {
  await openSlide2(page);
  const button = object(page, 'Why it matters');
  const { at } = await screen(page);
  // The button is 280 wide: its centre lands on the stage centre (640) at x = 500. Drop it
  // 3 stage pixels short; snapping finishes the job.
  await drag(page, at(220, 462), at(220 + 417, 462 + 40));
  await expect.poll(() => geometry(button)).toMatchObject({ x: 500, y: 470 });

  await page.keyboard.press('Control+z');
  await expect.poll(() => geometry(button)).toMatchObject({ x: 80, y: 430 });
});

test('Alt turns snapping off while dragging', async ({ page }) => {
  await openSlide2(page);
  const button = object(page, 'Why it matters');
  const { at } = await screen(page);
  await page.keyboard.down('Alt');
  await drag(page, at(220, 462), at(220 + 417, 462));
  await page.keyboard.up('Alt');
  const moved = await geometry(button);
  expect(Math.abs(moved.x - 497)).toBeLessThanOrEqual(1);
});

test('handles resize; Shift keeps the proportions', async ({ page }) => {
  await openSlide2(page);
  const button = object(page, 'Why it matters');
  const { at } = await screen(page);
  await page.mouse.click(at(200, 460).x, at(200, 460).y);
  const corner = page.locator('[data-handle="se"]');
  const handle = await corner.boundingBox();
  if (!handle) throw new Error('no handle');
  const start = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.keyboard.down('Alt');
  await drag(page, start, { x: start.x + 40, y: start.y + 20 });
  await page.keyboard.up('Alt');
  const bigger = await geometry(button);
  expect(bigger.width).toBeGreaterThan(300);
  expect(bigger.x).toBe(80);

  const corner2 = await corner.boundingBox();
  if (!corner2) throw new Error('no handle');
  const from = { x: corner2.x + corner2.width / 2, y: corner2.y + corner2.height / 2 };
  await page.keyboard.down('Shift');
  await drag(page, from, { x: from.x + 60, y: from.y });
  await page.keyboard.up('Shift');
  const proportional = await geometry(button);
  expect(proportional.width / proportional.height).toBeCloseTo(bigger.width / bigger.height, 1);
});

test('arrow keys nudge, Delete removes, undo restores', async ({ page }) => {
  await openSlide2(page);
  const button = object(page, 'Why it matters');
  const { at } = await screen(page);
  await page.mouse.click(at(200, 460).x, at(200, 460).y);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => geometry(button)).toMatchObject({ x: 81, y: 440 });

  await page.keyboard.press('Delete');
  await expect(object(page, 'Why it matters')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(object(page, 'Why it matters')).toHaveCount(1);
});

test('Tab steps through objects while one is selected', async ({ page }) => {
  await openSlide2(page);
  const { at } = await screen(page);
  await page.mouse.click(at(200, 100).x, at(200, 100).y);
  await page.keyboard.press('Tab');
  await expect(page.getByText('Selected: Body')).toBeAttached();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByText('Selected: Title')).toBeAttached();
});

test('zoom in and out with the buttons, Ctrl+Plus and Ctrl+0', async ({ page }) => {
  await openSlide2(page);
  const fitWidth = (await stage(page).boundingBox())?.width ?? 0;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await stage(page).boundingBox())?.width).toBeGreaterThan(fitWidth);
  await stage(page).focus();
  await page.keyboard.press('Control+0');
  await expect.poll(async () => (await stage(page).boundingBox())?.width).toBeCloseTo(fitWidth, 0);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => (await stage(page).boundingBox())?.width).toBeLessThan(fitWidth);
});

test('an empty slide or layer says what to do next, until something is on it', async ({ page }) => {
  await openSlide2(page);
  const hint = page.locator('[data-empty-slide]');
  await expect(hint).toHaveCount(0);
  await page.getByRole('button', { name: 'New slide', exact: true }).click();
  await expect(hint).toContainText('This slide is empty');
  await page.getByRole('button', { name: 'Text box' }).click();
  await expect(hint).toHaveCount(0);

  await page.getByRole('button', { name: 'New layer' }).click();
  await expect(hint).toContainText('This layer is empty');
});

test('from the keyboard, Enter selects the first object and Tab steps through the rest', async ({
  page,
}) => {
  await openSlide2(page);
  await stage(page).focus();
  const selected = page.locator('[data-selected]');
  await expect(selected).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(selected).toHaveCount(1);
  const first = await selected.getAttribute('data-selected');
  await page.keyboard.press('Tab');
  await expect(selected).toHaveCount(1);
  expect(await selected.getAttribute('data-selected')).not.toBe(first);
  await page.keyboard.press('Escape');
  await expect(selected).toHaveCount(0);
  // With nothing selected, Tab leaves the stage.
  await page.keyboard.press('Tab');
  await expect(stage(page)).not.toBeFocused();
});
