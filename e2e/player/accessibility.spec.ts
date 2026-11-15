import { expect, type Page, test } from '../test';

// Keyboard operability, visible focus, logical tab order and reduced motion.

/** The dev page fetches the course first; wait until the player has drawn the slide. */
async function ready(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

async function tabSequence(page: Page, steps: number): Promise<string[]> {
  const names: string[] = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    names.push(
      await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        return element?.getAttribute('aria-label') ?? element?.textContent?.trim() ?? '';
      }),
    );
  }
  return names;
}

test('Tab goes through the slide first, then the bar, in reading order', async ({ page }) => {
  await ready(page, '/dev/index.html?slide=2');
  // The bar's media slot (stage U) comes before Previous and Next: play/pause (stage X), the
  // seekbar, then the volume.
  expect(await tabSequence(page, 8)).toEqual([
    'Why it matters',
    'Menu',
    'العربية',
    'Pause',
    'Position in the slide',
    'Volume',
    'Previous',
    'Next',
  ]);
});

test('objects on a hidden layer stay out of the tab order until the layer shows', async ({
  page,
}) => {
  await ready(page, '/dev/index.html?slide=2');
  expect(await tabSequence(page, 2)).not.toContain('Close');
  await page.getByRole('button', { name: 'Why it matters' }).press('Enter');
  await page.getByRole('button', { name: 'Why it matters' }).focus();
  expect(await tabSequence(page, 1)).toEqual(['Close']);
});

test('keyboard focus is clearly visible', async ({ page }) => {
  await ready(page, '/dev/index.html?slide=2');
  const why = page.getByRole('button', { name: 'Why it matters' });
  await why.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement as Element);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(outline).toEqual({ style: 'solid', width: '3px' });
});

test('reduced motion turns the menu animation off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page, '/dev/index.html?slide=2');
  await page.getByRole('button', { name: 'Menu' }).click();
  const duration = await page
    .locator('.haoua-menu')
    .evaluate((menu) => getComputedStyle(menu).transitionDuration);
  expect(duration.split(',').every((part) => Number.parseFloat(part) === 0)).toBe(true);
});

test('without reduced motion the menu slides in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await ready(page, '/dev/index.html?slide=2');
  const duration = await page
    .locator('.haoua-menu')
    .evaluate((menu) => getComputedStyle(menu).transitionDuration);
  expect(duration.split(',').some((part) => Number.parseFloat(part) > 0)).toBe(true);
});

test('in a typical LMS frame, about 920 px wide, the bar keeps one row', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 700 });
  for (const language of ['en', 'ar']) {
    await ready(page, `/dev/index.html?slide=2&lang=${language}`);
    const height = await page
      .locator('.haoua-bar')
      .evaluate((bar) => bar.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
  }
});

test('at 320 px wide, as at 400% zoom, nothing scrolls sideways (WCAG 1.4.10)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 });
  for (const language of ['en', 'ar']) {
    await ready(page, `/dev/index.html?slide=2&lang=${language}`);
    const widths = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      bar: (document.querySelector('.haoua-bar') as HTMLElement).scrollWidth,
    }));
    expect(widths.page).toBeLessThanOrEqual(320);
    expect(widths.bar).toBeLessThanOrEqual(320);
  }
});
