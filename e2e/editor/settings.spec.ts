import { expect, type Page, test } from '@playwright/test';
import { addPicture, answerDialogs, openEditor } from './helpers';

// Course settings (stage F14): titles, default language, slide size, fonts, numerals, quiz,
// player options, logo and per-course player labels.

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });

async function openSettings(page: Page, tab: string) {
  await page.getByRole('button', { name: 'Course settings' }).click();
  await dialog(page).getByRole('tab', { name: tab }).click();
}

const stage = (page: Page) => page.getByRole('application', { name: /^Stage:/ });

test('slide size changes the stage’s shape', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openSettings(page, 'General');
  const width = dialog(page).getByLabel('Slide width', { exact: true });
  await width.fill('960');
  await width.press('Enter');
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => {
      const box = await stage(page).boundingBox();
      return box ? Math.round((box.width / box.height) * 100) / 100 : 0;
    })
    .toBe(1.33);
});

test('the course title and default language', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openSettings(page, 'General');
  const arabic = dialog(page).getByLabel('Arabic course title', { exact: true });
  await expect(arabic).toHaveValue('أساسيات التصيّد الاحتيالي (نسخة تجريبية)');
  await expect(arabic).toHaveAttribute('dir', 'rtl');
  await dialog(page).getByLabel('Default language', { exact: true }).selectOption('ar');
  await expect(dialog(page).getByLabel('Default language', { exact: true })).toHaveValue('ar');
});

test('fonts and Arabic-Indic numerals show on the stage', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 5:/ }).click();
  await openSettings(page, 'Text');
  await dialog(page)
    .getByRole('region', { name: 'Fonts' })
    .getByLabel('English', { exact: true })
    .selectOption('Montserrat');
  await dialog(page).getByLabel('Arabic-Indic digits (٠١٢٣)', { exact: true }).check();
  await page.keyboard.press('Escape');
  const score = stage(page).locator('..').locator('.haoua-text-content').nth(1);
  await expect(score).toHaveCSS('font-family', /^"?Montserrat/);
  await page.keyboard.press('F8');
  await expect(stage(page).locator('..').locator('bdi.haoua-var')).toContainText('٠');
});

test('quiz and player options, and the logo', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openSettings(page, 'Quiz');
  const pass = dialog(page).getByLabel('Pass mark', { exact: true });
  await pass.fill('70');
  await pass.press('Enter');
  await expect(pass).toHaveValue('70');

  await dialog(page).getByRole('tab', { name: 'Player' }).click();
  const menu = dialog(page).getByLabel('Menu button', { exact: true });
  await menu.uncheck();
  await expect(menu).not.toBeChecked();

  await addPicture(page, 'C:Brandlogo.png', { width: 120, height: 40 });
  await answerDialogs(page, 'C:Brandlogo.png');
  await dialog(page).getByRole('button', { name: 'Choose logo…' }).click();
  await expect(dialog(page).getByRole('img', { name: 'Course logo' })).toHaveAttribute(
    'src',
    /^blob:/,
  );
  await dialog(page).getByRole('button', { name: 'Remove logo' }).click();
  await expect(dialog(page).getByRole('img', { name: 'Course logo' })).toHaveCount(0);
});

test('player labels per course, with the built-in text as a hint', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await openSettings(page, 'Labels');
  const next = dialog(page).getByLabel('Next button, Arabic', { exact: true });
  await expect(next).toHaveAttribute('placeholder', 'التالي');
  await next.fill('استمر');
  await next.press('Enter');
  await dialog(page).getByRole('tab', { name: 'General' }).click();
  await dialog(page).getByRole('tab', { name: 'Labels' }).click();
  await expect(dialog(page).getByLabel('Next button, Arabic', { exact: true })).toHaveValue(
    'استمر',
  );
});
