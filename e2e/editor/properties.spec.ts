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
  const english = panel(page).getByLabel('Title in English', { exact: true });
  await expect(english).toHaveValue('Spot the phishing email');
  await english.fill('Spot the scam');
  await english.press('Enter');
  await expect(page.getByRole('option', { name: /^Slide 2: Spot the scam/ })).toBeVisible();
  await expect(panel(page).getByLabel('Title in Arabic', { exact: true })).toHaveAttribute(
    'dir',
    'rtl',
  );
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
  await expect(panel(page).getByLabel('X (Arabic only)', { exact: true })).toHaveValue('480');
  const own = panel(page).getByLabel('Own Arabic layout', { exact: true });
  await expect(own).toBeChecked();
  await own.uncheck();
  await expect(drawn(page, 'تحاول رسائل التصيّد')).toHaveCSS('left', '80px');
  await expect(panel(page).getByLabel('X', { exact: true })).toHaveValue('80');
});

test('the look of a box: a fixed fill, border, corners', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 150, 460);
  await panel(page).getByLabel('Fill: another colour', { exact: true }).fill('#b91c1c');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(185, 28, 28)');
  const corners = panel(page).getByLabel('Rounded corners', { exact: true });
  await corners.fill('20');
  await corners.press('Enter');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('border-radius', '20px');
});

test('alt text in both languages; decorative objects need none', async ({ page }) => {
  await openSlide(page, /^Slide 3:/);
  await selectAt(page, 1100, 400);
  await expect(panel(page)).toContainText('Picture');
  const arabic = panel(page).getByLabel('Alt text in Arabic', { exact: true });
  await expect(arabic).toHaveValue(/عنوان|رسالة/);
  await expect(arabic).toHaveAttribute('lang', 'ar');
  await panel(page).getByLabel('Decorative', { exact: true }).check();
  await expect(arabic).toBeDisabled();
  const picture = page.locator('[role="application"]').locator('..').locator('.haoua-image');
  await expect(picture).toHaveAttribute('aria-hidden', 'true');
});

test('tab order and hidden at the start', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 150, 460);
  const tab = panel(page).getByLabel('Tab order', { exact: true });
  await expect(tab).toHaveAttribute('placeholder', 'Automatic');
  await tab.fill('1');
  await tab.press('Enter');
  await expect(tab).toHaveValue('1');
  await panel(page).getByLabel('Hidden at first', { exact: true }).check();
  await expect(drawn(page, 'Why it matters')).toHaveCSS('opacity', '0.45');
});

test('colour roles: a box follows the course’s colours, and a fixed colour doesn’t', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  // The sample's button uses the Primary role, shown as the chosen swatch.
  await selectAt(page, 150, 460);
  const fill = panel(page).getByRole('group', { name: 'Fill' });
  const primary = fill.getByRole('button', { name: /^Use the course’s Primary colour/ });
  await expect(primary).toHaveAttribute('aria-pressed', 'true');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(30, 64, 175)');

  // Accent instead, a little lighter.
  await fill.getByRole('button', { name: /^Use the course’s Accent colour/ }).click();
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(185, 28, 28)');
  const tint = fill.getByLabel('Lighter or darker', { exact: true });
  await tint.fill('50');
  await tint.press('Enter');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(220, 142, 142)');

  // Changing the course's Accent colour restyles the button.
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings.getByRole('tab', { name: 'Colours' }).click();
  await settings.getByLabel('Accent', { exact: true }).fill('#0f766e');
  await page.keyboard.press('Escape');
  await expect(drawn(page, 'Why it matters')).toHaveCSS('background-color', 'rgb(135, 187, 183)');
});

test('text colour: a word can take a role from the text toolbar', async ({ page }) => {
  await openSlide(page, /^Slide 2:/);
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!stage) throw new Error('stage not visible');
  const scale = stage.width / 1280;
  await page.mouse.dblclick(stage.x + 300 * scale, stage.y + 100 * scale);
  const editor = page.locator('[data-text-editor] .ProseMirror');
  await expect(editor).toBeFocused();
  await page.keyboard.press('Control+a');
  await page
    .getByRole('toolbar', { name: 'Text formatting' })
    .getByRole('button', { name: 'Text colour', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Text colour' })
    .getByRole('button', { name: /^Use the course’s Text accent colour/ })
    .click();
  // While editing, the role draws through the course's colour.
  await expect(editor.locator('[data-colour="role:textAccent"]').first()).toHaveCSS(
    'color',
    'rgb(30, 64, 175)',
  );
  await page.keyboard.press('Escape');
  await expect(drawn(page, 'Spot the phishing email').locator('span').first()).toHaveCSS(
    'color',
    'rgb(30, 64, 175)',
  );
});

test('a slide’s navigation: revisit, hidden buttons and the menu, seen in the preview', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  const navigation = panel(page).locator('[data-navigation]');
  await navigation
    .getByLabel('When learners return', { exact: true })
    .selectOption({ label: 'Resume as left' });
  await navigation.getByLabel('Hide Previous', { exact: true }).check();
  await navigation.getByLabel('Hide from menu', { exact: true }).check();

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const player = page.frameLocator('iframe[title="Course preview"]');
  await expect(player.getByRole('button', { name: 'Previous' })).toBeHidden();
  await expect(player.getByRole('button', { name: 'Next' })).toBeVisible();
  await player.getByRole('button', { name: 'Menu' }).click();
  await expect(
    player.locator('.haoua-menu-item', { hasText: 'Spot the phishing email' }),
  ).toHaveCount(0);
  await expect(
    player.locator('.haoua-menu-item', { hasText: 'Three warning signs' }),
  ).toBeVisible();
});

test('text too pale for what is behind it is said while editing, and goes once fixed', async ({
  page,
}) => {
  await openSlide(page, /^Slide 2:/);
  await selectAt(page, 300, 250);
  const warning = panel(page).locator('[data-contrast-warning]');
  await expect(warning).toHaveCount(0);
  await panel(page).getByLabel('Text colour: another colour', { exact: true }).fill('#cccccc');
  // The same measure as the pre-publish check: #CCCCCC on the white slide is 1.6:1.
  await expect(warning).toContainText('1.6:1');
  await expect(warning).toContainText('4.5:1');
  await panel(page).getByLabel('Text colour: another colour', { exact: true }).fill('#333333');
  await expect(warning).toHaveCount(0);
});
