import { expect, type Page, test } from '../test';

// Focus on slide change and on layers opening and closing, and the slide announced to screen
// readers (stage X, ADR 0029).

async function open(page: Page, slide: number, language: 'en' | 'ar' = 'en') {
  await page.goto(`/dev/index.html?slide=${slide}&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

const announcer = (page: Page) => page.locator('.haoua-announcer');

test('Next keeps focus, and the new slide is announced by number and title', async ({ page }) => {
  await open(page, 2);
  const next = page.locator('.haoua-bar').getByRole('button', { name: 'Next' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(announcer(page)).toHaveText(/^Slide 3 of 5: \S/);
  await expect(announcer(page)).toHaveAttribute('role', 'status');
  await expect(next).toBeFocused();
});

test('in Arabic, the announcement is in Arabic', async ({ page }) => {
  await open(page, 2, 'ar');
  await page.locator('.haoua-bar').getByRole('button', { name: 'التالي' }).press('Enter');
  await expect(announcer(page)).toHaveText(/^الشريحة \S+ من \S+: \S/);
});

test('a button on the slide that moves on hands focus to the new slide', async ({ page }) => {
  await open(page, 1);
  await page.locator('.haoua-stage').getByRole('button', { name: 'English' }).press('Enter');
  await expect(announcer(page)).toHaveText(/^Slide 2 of 5: /);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeFocused();
  // The next Tab is the new slide's first control, not the top of the page.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Why it matters' })).toBeFocused();
});

test('a layer closed from inside gives focus back to the button that opened it', async ({
  page,
}) => {
  await open(page, 2);
  const why = page.getByRole('button', { name: 'Why it matters' });
  await why.press('Enter');
  const close = page.getByRole('button', { name: 'Close' });
  await expect(close).toBeVisible();
  await close.focus();
  await page.keyboard.press('Enter');
  await expect(close).toBeHidden();
  await expect(why).toBeFocused();
});

test('after the feedback layer closes, focus stays on the slide, never the page', async ({
  page,
}) => {
  await open(page, 4);
  await page.getByRole('radio').first().check();
  await page.locator('.haoua-bar').getByRole('button', { name: 'Submit' }).press('Enter');
  const feedback = page.locator('.haoua-layer[role="dialog"]');
  await expect(feedback).toBeVisible();
  await feedback.getByRole('button').first().press('Enter');
  await expect(feedback).toHaveCount(0);
  const where = await page.evaluate(() => {
    const active = document.activeElement;
    return active === document.body ? 'page' : active?.closest('.haoua-player') ? 'player' : '?';
  });
  expect(where).toBe('player');
});
