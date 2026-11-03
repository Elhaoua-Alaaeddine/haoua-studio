import { expect, type Page, test } from '@playwright/test';

// Scrolling panels in the player (stage S), in every browser: the wheel and the keys scroll
// them, screen readers find them as named regions, the scroll bar is on the left in Arabic,
// and reaching the end runs a trigger. Next can wait for it through a variable. The sample's
// slide 2 gets a panel on its way to the page.

import { PANEL, withPanel } from './panel-course';

const panel = (page: Page) => page.locator(`[data-object-id="${PANEL}"]`);
const scrollTop = (page: Page) => panel(page).evaluate((element) => element.scrollTop);
const layerShown = (page: Page) =>
  page.evaluate(() => {
    const layers = [...document.querySelectorAll<HTMLElement>('.haoua-slide > .haoua-layer')];
    return layers.filter((layer) => !layer.hidden).length > 1;
  });

test('a named region the wheel and the keys scroll; its end runs a trigger', async ({ page }) => {
  await withPanel(page);
  await page.goto('/dev/index.html?slide=2');
  await expect(page.getByRole('region', { name: 'The policy' })).toBeVisible();
  await expect(panel(page).locator('.haoua-text')).toBeVisible();
  expect(await layerShown(page)).toBe(false);

  const box = await panel(page).boundingBox();
  if (!box) throw new Error('not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
  expect(await layerShown(page)).toBe(false);

  // From the keyboard: the panel takes focus, and End goes to the end of its content.
  await panel(page).focus();
  await page.keyboard.press('End');
  await expect.poll(() => layerShown(page)).toBe(true);
});

test('Next waits until the learner has reached the end', async ({ page }) => {
  await withPanel(page, true);
  await page.goto('/dev/index.html?slide=2');
  const next = page.locator('.haoua-next');
  await expect(next).toBeDisabled();
  await panel(page).evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(next).toBeEnabled();
});
