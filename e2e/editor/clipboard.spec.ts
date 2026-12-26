import { expect, type Page, test } from '@playwright/test';
import { closeProject, openEditor } from './helpers';

// Copy and paste, keyboard shortcuts and right-click menus (stage F15), on the sample course.
// Slide 2: Title (80, 60, 1120×90), Body (80, 170, 720×220), "Why it matters" button
// (80, 430, 280×64), in that order from the back.

const stage = (page: Page) => page.getByRole('application', { name: /^Stage:/ });
// CSS, not roles: an open menu hides the rest of the page from the accessibility tree.
const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );

/** Objects on the base layer of the stage (not in the thumbnails). */
const onStage = (page: Page) =>
  page.locator('.haoua-editor-stage .haoua-layer:first-child .haoua-object');

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await slides(page).filter({ hasText: 'Spot the phishing email' }).click();
  await expect(stage(page)).toBeVisible();
}

/** Screen position of a stage point. */
async function at(page: Page, x: number, y: number) {
  const box = await stage(page).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  return { x: box.x + x * scale, y: box.y + y * scale };
}

async function clickStage(page: Page, x: number, y: number, button: 'left' | 'right' = 'left') {
  const point = await at(page, x, y);
  await page.mouse.click(point.x, point.y, { button });
}

/** Where the selected object is, in stage pixels. */
async function selectedPlace(page: Page) {
  const id = await page.locator('[data-selected]').getAttribute('data-selected');
  return onStage(page)
    .and(page.locator(`[data-object-id="${id}"]`))
    .evaluate((element) => {
      const style = (element as HTMLElement).style;
      return { x: Number.parseFloat(style.left), y: Number.parseFloat(style.top) };
    });
}

/** Object IDs on the stage, from the back to the front. */
const stackOrder = (page: Page) =>
  onStage(page).evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('data-object-id')),
  );

test('Ctrl+C then Ctrl+V pastes a copy, each paste a step further, each its own undo', async ({
  page,
}) => {
  await openSlide2(page);
  const buttons = onStage(page).filter({ hasText: 'Why it matters' });
  await clickStage(page, 150, 450);
  await expect(page.getByText('Selected: Why button')).toBeAttached();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(buttons).toHaveCount(2);
  expect(await selectedPlace(page)).toEqual({ x: 104, y: 454 });
  await page.keyboard.press('Control+v');
  await expect(buttons).toHaveCount(3);
  expect(await selectedPlace(page)).toEqual({ x: 128, y: 478 });
  // Every copy is a new object, with its own ID.
  const ids = await buttons.evaluateAll((all) => all.map((b) => b.getAttribute('data-object-id')));
  expect(new Set(ids).size).toBe(3);

  await page.keyboard.press('Control+z');
  await expect(buttons).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(buttons).toHaveCount(1);
});

test('Ctrl+X takes objects off one slide; Ctrl+V puts them on another, in the same place', async ({
  page,
}) => {
  await openSlide2(page);
  const body = onStage(page).filter({ hasText: 'Phishing emails try to trick' });
  await expect(body).toHaveCount(1);
  await clickStage(page, 400, 300);
  await expect(page.getByText('Selected: Body')).toBeAttached();
  await page.keyboard.press('Control+x');
  await expect(body).toHaveCount(0);
  await expect(page.locator('[data-selected]')).toHaveCount(0);

  await slides(page).filter({ hasText: 'Three warning signs' }).click();
  await clickStage(page, 1270, 710);
  await page.keyboard.press('Control+v');
  await expect(body).toHaveCount(1);
  await expect(page.getByText('Selected: Body')).toBeAttached();
  expect(await selectedPlace(page)).toEqual({ x: 80, y: 170 });
});

test('Ctrl+D duplicates the selection without touching what was copied', async ({ page }) => {
  await openSlide2(page);
  await clickStage(page, 200, 100);
  await page.keyboard.press('Control+c');
  await clickStage(page, 150, 450);
  await page.keyboard.press('Control+d');
  await expect(onStage(page).filter({ hasText: 'Why it matters' })).toHaveCount(2);
  expect(await selectedPlace(page)).toEqual({ x: 104, y: 454 });
  // The clipboard still holds the title.
  await page.keyboard.press('Control+v');
  await expect(page.getByText('Selected: Title')).toBeAttached();
});

test('slides copy, cut and paste in the slide list', async ({ page }) => {
  await openSlide2(page);
  await expect(slides(page)).toHaveCount(5);
  await slides(page).nth(1).focus();
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await expect(slides(page)).toHaveCount(6);
  // The copy comes after the slide it was copied from, and is the one selected.
  await expect(slides(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  await expect(slides(page).nth(2)).toHaveAccessibleName(/^Slide 3: Spot the phishing email/);
  await expect(slides(page).nth(2)).toBeFocused();

  // Cut it, and paste it at the end.
  await page.keyboard.press('Control+x');
  await expect(slides(page)).toHaveCount(5);
  await slides(page).nth(4).click();
  await page.keyboard.press('Control+v');
  await expect(slides(page)).toHaveCount(6);
  await expect(slides(page).nth(5)).toHaveAccessibleName(/^Slide 6: Spot the phishing email/);
  await page.keyboard.press('Control+z');
  await expect(slides(page)).toHaveCount(5);
});

test('Ctrl+] and Ctrl+Shift+[ change the stacking order', async ({ page }) => {
  await openSlide2(page);
  const [title, body, button] = await stackOrder(page);
  await clickStage(page, 200, 100);
  await page.keyboard.press('Control+]');
  expect(await stackOrder(page)).toEqual([body, title, button]);
  await page.keyboard.press('Control+Shift+]');
  expect(await stackOrder(page)).toEqual([body, button, title]);
  await page.keyboard.press('Control+Shift+[');
  expect(await stackOrder(page)).toEqual([title, body, button]);
});

test('a right-click selects what is under it and offers what the keys do', async ({ page }) => {
  await openSlide2(page);
  await clickStage(page, 150, 450, 'right');
  await expect(page.getByText('Selected: Why button')).toBeAttached();
  const menu = page.getByRole('menu', { name: 'Stage' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /^Copy/ })).toContainText('Ctrl+C');
  await expect(menu.getByRole('menuitem', { name: /^Paste/ })).toBeDisabled();
  const [, , button] = await stackOrder(page);
  await menu.getByRole('menuitem', { name: /^Send to back/ }).click();
  expect((await stackOrder(page))[0]).toBe(button);
  await expect(menu).toBeHidden();
  await expect(stage(page)).toBeFocused();

  // On empty space, it clears the selection; Paste works once something was copied.
  await page.keyboard.press('Control+c');
  await clickStage(page, 1200, 700, 'right');
  await expect(page.locator('[data-selected]')).toHaveCount(0);
  await expect(menu.getByRole('menuitem', { name: /^Copy/ })).toBeDisabled();
  await menu.getByRole('menuitem', { name: /^Paste/ }).click();
  await expect(onStage(page).filter({ hasText: 'Why it matters' })).toHaveCount(2);
});

test('the menu opens from the keyboard and can open a text box', async ({ page }) => {
  await openSlide2(page);
  await clickStage(page, 200, 100);
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Stage' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /^Edit text/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(stage(page)).toBeFocused();

  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
});

test('a right-click on a slide picks it and offers slide commands', async ({ page }) => {
  await openSlide2(page);
  const third = slides(page).nth(2);
  await third.click({ button: 'right' });
  await expect(third).toHaveAttribute('aria-selected', 'true');
  const menu = page.getByRole('menu', { name: 'Slide' });
  await menu.getByRole('menuitem', { name: /^Duplicate slide/ }).click();
  await expect(slides(page)).toHaveCount(6);
  // Focus lands on the copy once the menu is gone, so the selection stays there.
  await expect(slides(page).nth(3)).toBeFocused();
  await expect(slides(page).nth(3)).toHaveAttribute('aria-selected', 'true');

  await slides(page).nth(3).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: /^Move up/ }).click();
  await expect(slides(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  await slides(page).nth(2).click({ button: 'right' });
  await menu.getByRole('menuitem', { name: /^Delete slide/ }).click();
  await expect(slides(page)).toHaveCount(5);
});

test('the keyboard shortcuts screen lists the keys by area', async ({ page }) => {
  await openSlide2(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog.getByRole('heading', { name: 'Stage' })).toBeVisible();
  await expect(dialog.getByRole('region', { name: 'Editing text' })).toContainText(
    'Right Ctrl+Shift',
  );
  await expect(dialog.getByRole('region', { name: 'Stage' })).toContainText('Ctrl+Shift+]');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('a slide copied in one project pastes into another with its picture and variable', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // Slide 3, Three warning signs: a picture, and a trigger that sets a variable.
  await slides(page).nth(2).click();
  await page.keyboard.press('Control+C');

  // Another project, opened after the copy.
  await closeProject(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.getByLabel('Project name', { exact: true }).fill('Second course');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: 'Second course' })).toBeVisible();
  const before = await slides(page).count();
  await slides(page).last().click();
  await page.keyboard.press('Control+V');

  await expect(slides(page)).toHaveCount(before + 1);
  const report = page.locator('[data-paste-report]');
  await expect(report).toContainText('Pasted');
  await expect(report).toContainText('Variables added: SawSenderTip');
  await report.getByRole('button', { name: 'Close' }).first().click();
  // The picture came with it: its file is in this project now.
  const picture = page.locator('.haoua-editor-stage img').first();
  await expect(picture).toBeVisible();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
});
