import { expect, type Page, test } from '@playwright/test';
import { addPicture, answerDialogs, openEditor, type TestWindow } from './helpers';

// Pictures (stage F6): import from the dialog or by dropping files from Explorer, how a
// picture fits its frame, cropping, replacing, and SVG.

const PHOTO = 'C:\\Users\\Author\\Pictures\\Inbox.png';

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
}

/** The selected object as drawn on the stage, and where it is in stage pixels. */
async function selectedObject(page: Page) {
  const id = await page.locator('[data-selected]').first().getAttribute('data-selected');
  const element = page
    .locator('[role="application"]')
    .locator('..')
    .locator(`[data-object-id="${id}"]`);
  const geometry = () =>
    element.evaluate((node) => {
      const style = (node as HTMLElement).style;
      return {
        x: Number.parseFloat(style.left),
        y: Number.parseFloat(style.top),
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
      };
    });
  return { element, geometry };
}

async function insertPhoto(page: Page) {
  await addPicture(page, PHOTO, { width: 600, height: 300 });
  await answerDialogs(page, PHOTO);
  await page.getByRole('button', { name: 'Picture…' }).click();
  await expect(page.locator('[data-selected]')).toHaveCount(1);
  return selectedObject(page);
}

test('Picture… adds a picture at its own size, in the middle, selected', async ({ page }) => {
  await openSlide2(page);
  const picture = await insertPhoto(page);
  await expect.poll(picture.geometry).toEqual({ x: 340, y: 210, width: 600, height: 300 });
  await expect(picture.element.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(page.getByText('Selected: Inbox')).toBeAttached();
  // The slide's thumbnail shows it too.
  await expect(page.getByRole('option', { name: /^Slide 2:/ }).locator('img')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(picture.element).toHaveCount(0);
});

test('pictures dropped from Explorer land where they were dropped', async ({ page }) => {
  await openSlide2(page);
  await addPicture(page, PHOTO, { width: 200, height: 100 });
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!stage) throw new Error('stage not visible');
  const scale = stage.width / 1280;
  await page.evaluate(
    ({ path, at }) => (window as unknown as TestWindow).haouaTest.dropFiles([path], at),
    { path: PHOTO, at: { x: stage.x + 1000 * scale, y: stage.y + 600 * scale } },
  );
  await expect(page.locator('[data-selected]')).toHaveCount(1);
  const picture = await selectedObject(page);
  await expect.poll(picture.geometry).toEqual({ x: 900, y: 550, width: 200, height: 100 });
});

test('a file that is not a picture is refused with a clear message', async ({ page }) => {
  await openSlide2(page);
  await page.evaluate(() =>
    (window as unknown as TestWindow).haouaTest.dropFiles(['C:\\Notes\\minutes.docx'], {
      x: 10,
      y: 10,
    }),
  );
  await expect(page.getByRole('alert')).toContainText(
    'Haoua Studio can’t use minutes.docx as a picture. Use a PNG, JPEG, GIF, WebP or SVG file.',
  );
});

test('an SVG comes in at the size it declares and is shown as a picture', async ({ page }) => {
  await openSlide2(page);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#1e40af"/></svg>';
  await addPicture(page, 'C:\\Logos\\badge.svg', { svg });
  await answerDialogs(page, 'C:\\Logos\\badge.svg');
  await page.getByRole('button', { name: 'Picture…' }).click();
  const picture = await selectedObject(page);
  await expect.poll(picture.geometry).toMatchObject({ width: 400, height: 200 });
  await expect(picture.element.locator('img')).toHaveCount(1);
});

test('the fit setting changes how the picture fills its frame', async ({ page }) => {
  await openSlide2(page);
  const picture = await insertPhoto(page);
  const fit = page.getByRole('combobox', { name: 'How the picture fits its frame' });
  await expect(fit).toHaveValue('contain');
  await fit.selectOption('cover');
  await expect(picture.element.locator('img')).toHaveCSS('object-fit', 'cover');
});

test('cropping trims the frame and keeps the picture’s scale; Reset brings it back', async ({
  page,
}) => {
  await openSlide2(page);
  const picture = await insertPhoto(page);
  await page.getByRole('button', { name: 'Crop' }).click();
  await expect(page.getByRole('button', { name: 'Crop' })).toHaveAttribute('aria-pressed', 'true');
  const handle = await page.locator('[data-crop-handle="e"]').boundingBox();
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!handle || !stage) throw new Error('not visible');
  const scale = stage.width / 1280;
  const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 150 * scale, from.y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('Enter');

  await expect.poll(picture.geometry).toEqual({ x: 340, y: 210, width: 450, height: 300 });
  // The picture inside is still 600 wide: it is trimmed, not squeezed.
  const inner = await picture.element.locator('img').evaluate((img) => img.style.width);
  expect(Number.parseFloat(inner)).toBeCloseTo(133.33, 1);
  await expect(
    page.getByRole('combobox', { name: 'How the picture fits its frame' }),
  ).toBeDisabled();

  await page.getByRole('button', { name: 'Reset crop' }).click();
  await expect.poll(picture.geometry).toEqual({ x: 340, y: 210, width: 600, height: 300 });
});

test('Replace… puts another picture in the same frame', async ({ page }) => {
  await openSlide2(page);
  const picture = await insertPhoto(page);
  const before = await picture.element.locator('img').getAttribute('src');
  await addPicture(page, 'C:\\Users\\Author\\Pictures\\Other.png', {
    width: 300,
    height: 300,
    colour: '#b91c1c',
  });
  await answerDialogs(page, 'C:\\Users\\Author\\Pictures\\Other.png');
  await page.getByRole('button', { name: 'Replace…' }).click();
  await expect(picture.element.locator('img')).not.toHaveAttribute('src', before ?? '');
  await expect.poll(picture.geometry).toEqual({ x: 340, y: 210, width: 600, height: 300 });
});
