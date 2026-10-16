import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The properties panel (stage F11), on the sample course.

const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });

const drawn = (page: Page, text: string) =>
  page
    .locator('[role="application"]')
    .locator('..')
    .locator('.haoua-object', { hasText: text })
    .first();

async function selectAt(page: Page, x: number, y: number) {
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

async function openSlide(page: Page, name: RegExp) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name }).click();
}

test('with nothing selected, it edits the slide’s titles in both languages', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  const english = panel(page).getByLabel('Title in English');
  await expect(english).toHaveValue('Spot the phishing email');
  await english.fill('Spot the scam');
  await english.press('Enter');
  await expect(page.getByRole('option', { name: /^Slide 2: Spot the scam/ })).toBeVisible();
  await expect(panel(page).getByLabel('Title in Arabic')).toHaveAttribute('dir', 'rtl');
});

test('exact position and size, typed or stepped with the arrow keys', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 150, 460);
  await expect(panel(page)).toContainText('Button');
  const x = panel(page).getByLabel('X', { exact: true });
  await expect(x).toHaveValue('80');
  await x.fill('100');
  await x.press('Enter');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('left', '100px');
  const y = panel(page).getByLabel('Y', { exact: true });
  // Up steps the number up, as in any number field: 10 more pixels down the slide.
  await y.press('Shift+ArrowUp');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('top', '440px');
  // In a field, Ctrl+Z is the field's own undo; on the stage it undoes the last change.
  await page.getByRole('application', { name: /^Stage:/ }).focus();
  await page.keyboard.press('Control+z');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('top', '430px');
});

test('shows which layout fields are this language’s own, and can share them again', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  await page.keyboard.press('F8');
  // Body sits at x 480 in Arabic (its own), 80 in English.
  await selectAt(page, 800, 250);
  await expect(panel(page).getByLabel('X (Arabic only)')).toHaveValue('480');
  const own = panel(page).getByLabel('Own Arabic position and size');
  await expect(own).toBeChecked();
  await own.uncheck();
  await expect(drawn(page, 'تحاول رسائل التصيّد')).toHaveCSS('left', '80px');
  await expect(panel(page).getByLabel('X', { exact: true })).toHaveValue('80');
});

test('the look of a box: fill, border, corners', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 150, 460);
  await panel(page).getByLabel('Fill', { exact: true }).fill('#b91c1c');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(185, 28, 28)');
  const corners = panel(page).getByLabel('Rounded corners');
  await corners.fill('20');
  await corners.press('Enter');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('border-radius', '20px');
});

test('alt text in both languages; decorative objects need none', async ({ page }) => {
  await openSlide(page, /^Slide 3:/);
  await selectAt(page, 1100, 400);
  await expect(panel(page)).toContainText('Picture');
  const arabic = panel(page).getByLabel('Alt text in Arabic');
  await expect(arabic).toHaveValue(/عنوان|رسالة/);
  await expect(arabic).toHaveAttribute('lang', 'ar');
  await panel(page).getByLabel('Decorative').check();
  await expect(arabic).toBeDisabled();
  const picture = page.locator('[role="application"]').locator('..').locator('.haoua-image');
  await expect(picture).toHaveAttribute('aria-hidden', 'true');
});

test('tab order and hidden at the start', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 150, 460);
  const tab = panel(page).getByLabel('Tab order');
  await expect(tab).toHaveAttribute('placeholder', 'Automatic');
  await tab.fill('1');
  await tab.press('Enter');
  await expect(tab).toHaveValue('1');
  await panel(page)
    .getByLabel(/Hidden when the slide starts/)
    .check();
  await expect(drawn(page, 'Why it matters')).toHaveCSS('opacity', '0.45');
});
