import { expect, type Page, test } from '@playwright/test';
import { axe, describe } from '../axe';
import { openEditor } from './helpers';

// Emphasis in the editor (stage AA, ADR 0032): chosen in Properties, played a set time after the
// object appears or by a trigger, which the trigger builder offers as "Emphasise an object".

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });

async function selectWhyButton(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  await page.mouse.click(box.x + 150 * scale, box.y + 460 * scale);
}

test('an emphasis is chosen in Properties, with its time, length and repeats', async ({ page }) => {
  await selectWhyButton(page);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  const effect = panel.getByLabel('Effect while it shows');
  await expect(effect).toHaveValue('');
  await effect.selectOption('colourPulse');
  await expect(panel.getByLabel('Plays')).toHaveValue('timeline');
  await expect(panel.getByRole('textbox', { name: 'After it appears' })).toHaveValue('1');
  await expect(panel.getByLabel('Length')).toHaveValue('1.2');
  await expect(panel.getByLabel('Times')).toHaveValue('2');
  await expect(panel.getByText('never faster than twice a second')).toBeVisible();
  // Kept within its limits: under half a second becomes half a second.
  await panel.getByLabel('Length').fill('0.1');
  await panel.getByLabel('Length').press('Enter');
  await expect(panel.getByLabel('Length')).toHaveValue('0.5');
  expect(describe(await axe(page))).toEqual([]);
  await effect.selectOption('');
  await expect(panel.getByLabel('Plays')).toHaveCount(0);
});

test('a trigger emphasises an object that waits for one', async ({ page }) => {
  await selectWhyButton(page);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await panel.getByLabel('Effect while it shows').selectOption('teeter');
  await panel.getByLabel('Plays').selectOption('trigger');
  await expect(panel.getByRole('textbox', { name: 'After it appears' })).toHaveCount(0);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side(page).getByLabel('Action 1', { exact: true }).selectOption('emphasise');
  await expect(side(page).locator('button[aria-expanded="true"]')).toContainText(
    'emphasise Why button',
  );
});
