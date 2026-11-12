import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Editing both languages (stage F9, decision 31): F8 and the EN | ع toggle, Compare, and
// missing-translation markers, on the sample course.

async function openSlide2(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
}

/** The Body text box as drawn on the stage. */
const body = (page: Page, text: string) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });

const editor = (page: Page) => page.locator('[data-text-editor] .ProseMirror');

test('the toggle and F8 switch the language on the stage, layout included', async ({ page }) => {
  await openSlide2(page);
  await expect(page.getByRole('button', { name: 'Edit in English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Edit in Arabic' }).click();
  const arabic = body(page, 'تحاول رسائل التصيّد');
  await expect(arabic).toHaveCount(1);
  // The Body box has its own Arabic position: mirrored across the stage.
  await expect(arabic).toHaveCSS('left', '480px');
  await expect(page.getByRole('option', { name: /^Slide 2: اكتشف/ })).toBeVisible();

  await page.keyboard.press('F8');
  await expect(body(page, 'Phishing emails try')).toHaveCSS('left', '80px');
});

test('F8 while typing keeps the box open in the other language', async ({ page }) => {
  await openSlide2(page);
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.dblclick(box.x + 300 * scale, box.y + 250 * scale);
  await expect(editor(page)).toContainText('Phishing emails try');
  await page.keyboard.press('F8');
  await expect(editor(page)).toContainText('تحاول رسائل التصيّد');
  await expect(editor(page)).toHaveAttribute('dir', 'rtl');
  await expect(editor(page)).toHaveAttribute('lang', 'ar');
});

test('Compare shows the other language beside the stage, read-only', async ({ page }) => {
  await openSlide2(page);
  await page.getByRole('button', { name: 'Compare' }).click();
  const preview = page.getByRole('complementary', { name: 'Arabic preview' });
  await expect(preview).toContainText('اكتشف رسالة التصيّد الاحتيالي');
  await expect(preview.locator('[inert]')).toHaveCount(1);
  await page.keyboard.press('F8');
  await expect(page.getByRole('complementary', { name: 'English preview' })).toContainText(
    'Spot the phishing email',
  );
});

test('text typed in one language is flagged until the other has it too', async ({ page }) => {
  await openSlide2(page);
  await page.getByRole('button', { name: 'Text box' }).click();
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('Check the sender.');
  await page.keyboard.press('Escape');

  const slide = page.getByRole('option', { name: /^Slide 2:/ });
  await expect(slide).toHaveAccessibleName(/needs Arabic$/);
  await expect(slide.locator('[data-needs="ar"]')).toHaveText('AR');
  // Editing English, nothing is missing in English.
  await expect(page.locator('[data-gap]')).toHaveCount(0);

  await page.keyboard.press('F8');
  await expect(page.locator('[data-gap]')).toHaveCount(1);
  await expect(page.locator('[data-gap]')).toHaveAttribute('title', 'no Arabic text yet');
  await expect(page.locator('[data-gap-summary]')).toHaveText('Needs Arabic: Text box 1');

  // The empty Arabic box says what to type; typing it clears the flags.
  const marker = await page.locator('[data-gap]').boundingBox();
  if (!marker) throw new Error('no marker');
  await page.mouse.dblclick(marker.x - 40, marker.y + 40);
  await expect(editor(page)).toHaveAttribute('data-placeholder', 'Type the Arabic text');
  // Typing goes to whatever has focus: wait for the box, or the text is lost (CI, 10 Nov).
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('تحقق من المرسل.');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-gap]')).toHaveCount(0);
  await expect(slide.locator('[data-needs]')).toHaveCount(0);
});
