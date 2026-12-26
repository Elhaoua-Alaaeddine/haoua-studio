import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Editing text on the stage (stage F4), on the sample course.

async function openSlide(page: Page, name: RegExp) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name }).click();
}

/** A point on the stage, in stage pixels. */
async function stagePoint(page: Page, x: number, y: number) {
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  return { x: box.x + x * scale, y: box.y + y * scale };
}

/** The rendered object on the stage that holds `text`. */
const drawn = (page: Page, text: string) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });

const editor = (page: Page) => page.locator('[data-text-editor] .ProseMirror');

test('double-click edits a box in place; Escape ends; undo works afterwards', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  const title = await stagePoint(page, 300, 100);
  await page.mouse.dblclick(title.x, title.y);
  await expect(editor(page)).toBeFocused();
  await expect(page.getByRole('toolbar', { name: 'Text formatting' })).toBeVisible();

  await page.keyboard.press('Control+a');
  // As one input: typed key by key, a pause of half a second (a busy CI machine) splits the
  // typing into two undo steps, as it does for an author, and one Ctrl+Z undoes only the end.
  await page.keyboard.insertText('Spot the scam');
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  await expect(drawn(page, 'Spot the scam')).toHaveCount(1);
  await expect(page.getByRole('option', { name: /^Slide 2:/ })).toContainText('Spot the scam');

  // The text box is closed, and the typing can still be undone.
  await page.keyboard.press('Control+z');
  await expect(drawn(page, 'Spot the phishing email')).toHaveCount(1);
});

test('formatting from the keyboard and the toolbar reaches the slide', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  const body = await stagePoint(page, 300, 250);
  await page.mouse.dblclick(body.x, body.y);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await page
    .getByRole('toolbar', { name: 'Text formatting' })
    .getByRole('button', { name: 'Align centre' })
    .click();
  await expect(page.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  const paragraph = drawn(page, 'Phishing emails try').locator('p');
  // The player draws bold as a span with font-weight 700.
  await expect(paragraph.locator('span').first()).toHaveCSS('font-weight', '700');
  await expect(paragraph).toHaveCSS('text-align', 'center');
});

test('Right Ctrl+Shift turns a paragraph right to left; Left Ctrl+Shift turns it back', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  const body = await stagePoint(page, 300, 250);
  await page.mouse.dblclick(body.x, body.y);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.down('ControlRight');
  await page.keyboard.down('ShiftRight');
  await page.keyboard.up('ShiftRight');
  await page.keyboard.up('ControlRight');
  await expect(editor(page).locator('p')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('button', { name: 'RTL' })).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.down('ControlLeft');
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('ControlLeft');
  await expect(editor(page).locator('p')).toHaveAttribute('dir', 'ltr');
  await page.keyboard.press('Escape');
  await expect(drawn(page, 'Phishing emails try').locator('p')).toHaveAttribute('dir', 'ltr');
});

test('a variable in the text stays a variable while the text around it changes', async ({
  page,
}) => {
  await openSlide(page, /^Slide 5:/);
  const score = await stagePoint(page, 200, 210);
  await page.mouse.dblclick(score.x, score.y);
  await expect(editor(page)).toBeFocused();
  await expect(editor(page).locator('[data-variable]')).toHaveText('{Score}');
  await page.keyboard.press('End');
  await page.keyboard.type(' !');
  await page.keyboard.press('Escape');
  await expect(drawn(page, 'Your score').locator('bdi.haoua-var')).toHaveCount(1);
});

test('Enter edits the selected box from the keyboard', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  const title = await stagePoint(page, 300, 100);
  await page.mouse.click(title.x, title.y);
  await page.keyboard.press('Enter');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('application', { name: /^Stage:/ })).toBeFocused();
});

test('lists on the stage show their numbers and bullets, as in the published course', async ({
  page,
}) => {
  await openSlide(page, /^Slide 3:/);
  const list = page.locator('.haoua-editor-stage ol.haoua-list').first();
  await expect(list).toHaveCSS('list-style-type', 'decimal');
});

test('Ctrl+K links the selected words; the stage shows the link, and Publish checks it (Phase 5)', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  const body = await stagePoint(page, 300, 250);
  await page.mouse.dblclick(body.x, body.y);
  await expect(editor(page)).toBeFocused();
  // Nothing selected: the link field asks for words first.
  await page.keyboard.press('Control+k');
  await expect(
    page.getByRole('status').filter({ hasText: 'Select the words to link first' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor(page)).toBeFocused();

  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+k');
  const address = page.getByRole('textbox', { name: 'Address', exact: true });
  await expect(address).toBeFocused();
  await address.fill('javascript:alert(1)');
  await expect(page.getByRole('alert')).toContainText('Start with https://');
  await expect(page.getByRole('button', { name: 'Link', exact: true }).last()).toBeDisabled();
  await address.fill('http://example.com/policy');
  await expect(page.getByRole('status').filter({ hasText: 'Not secure' })).toBeVisible();
  await address.fill('https://example.com/policy');
  await address.press('Enter');
  await expect(page.getByRole('button', { name: 'Link', exact: true }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');

  // The stage draws it as a link with nowhere to go.
  const link = drawn(page, 'Phishing emails try').locator('a.haoua-link');
  await expect(link).toHaveCount(1);
  await expect(link).not.toHaveAttribute('href');
  await expect(link).toHaveCSS('text-decoration-line', 'underline');

  // English has a link and Arabic doesn't: Publish says so.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('has fewer links in Arabic than English');
});
