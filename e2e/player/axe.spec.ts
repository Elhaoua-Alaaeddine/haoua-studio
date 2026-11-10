import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';
import { withPanel } from './panel-course';

// WCAG 2.2 A and AA, as far as axe-core can tell by itself (stage X, ADR 0029), on what
// learners meet: every slide of the sample in both languages, the menu, a reveal layer, the
// feedback after a wrong answer, a failed result with Try again, and a scrolling panel. In all
// three browsers. What axe can't check is in docs/verification/wcag-2.2.md.

async function open(page: Page, slide: number, language: 'en' | 'ar' = 'en') {
  await page.goto(`/dev/index.html?slide=${slide}&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

async function clean(page: Page) {
  expect(describe(await axe(page))).toEqual([]);
}

for (const language of ['en', 'ar'] as const) {
  test(`every slide of the sample, in ${language === 'en' ? 'English' : 'Arabic'}`, async ({
    page,
  }) => {
    for (let slide = 1; slide <= 5; slide++) {
      await open(page, slide, language);
      await clean(page);
    }
  });
}

test('the menu, and a reveal layer', async ({ page }) => {
  await open(page, 2);
  await page.getByRole('button', { name: 'Why it matters' }).click();
  await expect(page.locator('.haoua-layer:not([hidden])').nth(1)).toBeVisible();
  await clean(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await clean(page);
});

test('the feedback after a wrong answer, and a failed result with Try again', async ({ page }) => {
  await open(page, 4, 'ar');
  await page.getByRole('radio', { name: /الرد على الرسالة/ }).check();
  await page.getByRole('button', { name: 'إرسال' }).click();
  await expect(page.locator('.haoua-layer[role="dialog"]')).toBeVisible();
  await clean(page);
  await page.locator('.haoua-stage').getByRole('button', { name: 'متابعة' }).click();
  await expect(
    page.locator('.haoua-stage').getByRole('button', { name: 'إعادة المحاولة' }),
  ).toBeVisible();
  await clean(page);
});

test('a scrolling panel', async ({ page }) => {
  await withPanel(page);
  await open(page, 2);
  await expect(page.getByRole('region', { name: 'The policy' })).toBeVisible();
  await clean(page);
});
