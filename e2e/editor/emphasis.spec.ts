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
  const effect = panel.getByRole('combobox', { name: 'Effect while it shows', exact: true });
  await expect(effect).toHaveValue('');
  await effect.selectOption('colourPulse');
  await expect(panel.getByRole('combobox', { name: 'Plays', exact: true })).toHaveValue('timeline');
  await expect(panel.getByRole('textbox', { name: 'Delay' })).toHaveValue('1');
  await expect(panel.getByLabel('Length', { exact: true })).toHaveValue('1.2');
  await expect(panel.getByLabel('Times', { exact: true })).toHaveValue('2');
  await expect(panel.getByRole('button', { name: 'About Emphasis' })).toHaveAccessibleDescription(
    /never faster than twice a second/,
  );
  // Kept within its limits: under half a second becomes half a second.
  await panel.getByLabel('Length', { exact: true }).fill('0.1');
  await panel.getByLabel('Length', { exact: true }).press('Enter');
  await expect(panel.getByLabel('Length', { exact: true })).toHaveValue('0.5');
  expect(describe(await axe(page))).toEqual([]);
  await effect.selectOption('');
  await expect(panel.getByRole('combobox', { name: 'Plays', exact: true })).toHaveCount(0);
});

test('a trigger emphasises an object that waits for one', async ({ page }) => {
  await selectWhyButton(page);
  const panel = page.getByRole('complementary', { name: 'Properties' });
  await panel
    .getByRole('combobox', { name: 'Effect while it shows', exact: true })
    .selectOption('teeter');
  await panel.getByRole('combobox', { name: 'Plays', exact: true }).selectOption('trigger');
  await expect(panel.getByRole('textbox', { name: 'Delay' })).toHaveCount(0);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side(page).getByLabel('Action 1', { exact: true }).selectOption('emphasise');
  await expect(side(page).locator('button[aria-expanded="true"]')).toContainText(
    'emphasise Why button',
  );
});
