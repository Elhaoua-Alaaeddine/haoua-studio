import { expect, type Page, test } from '@playwright/test';
import { insert, openEditor } from './helpers';

// Stage S: scrolling panels in the editor, and the scrolling policy template.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });
const stage = (page: Page) => page.locator('[role="application"]').locator('..');

async function policySlide(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await page.getByRole('button', { name: 'More slide types' }).click();
  await page.getByRole('menuitem', { name: 'Scrolling policy' }).click();
  await expect(
    page.getByRole('option', { name: 'Slide 3: Acceptable use policy' }),
  ).toHaveAttribute('aria-selected', 'true');
}

test('the policy template waits for the end of the panel, in its triggers and in the preview', async ({
  page,
}) => {
  await policySlide(page);
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await expect(
    side(page).getByText(
      'When the learner reaches the end of Policy panel, change I have read button to Normal.',
    ),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const player = page.frameLocator('iframe[title="Course preview"]');
  const read = player.getByRole('button', { name: 'I have read the policy' });
  await expect(read).toHaveAttribute('aria-disabled', 'true');
  await expect(player.locator('.haoua-next')).toBeDisabled();
  // From the keyboard: the panel takes focus, and End goes to the end of the policy.
  await player.getByRole('region', { name: 'The policy' }).focus();
  await page.keyboard.press('End');
  await expect(read).not.toHaveAttribute('aria-disabled');
  await read.click();
  await expect(player.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '4');
});

test('a new panel takes what is added while it is selected; the wheel scrolls it on the stage', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await insert(page, 'Scrolling panel');
  await expect(page.getByText('Selected: Scrolling panel 1')).toBeAttached();
  await insert(page, 'Text box');
  await page.keyboard.press('Escape');
  await expect(side(page).getByRole('combobox', { name: 'Sits in', exact: true })).toHaveValue(
    /.+/,
  );

  // Make the text taller than the panel, so the panel has something to scroll.
  await side(page).getByLabel('Height', { exact: true }).fill('900');
  await side(page).getByLabel('Height', { exact: true }).press('Enter');
  const text = stage(page).locator('.haoua-panel .haoua-text');
  const before = await text.boundingBox();
  const panel = await stage(page).locator('.haoua-panel').boundingBox();
  if (!before || !panel) throw new Error('not visible');
  await page.mouse.move(panel.x + panel.width / 2, panel.y + panel.height / 2);
  await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await text.boundingBox())?.y ?? before.y).toBeLessThan(before.y);
  // Out of the panel again: it is on the slide.
  await side(page).getByRole('combobox', { name: 'Sits in', exact: true }).selectOption('');
  await expect(stage(page).locator('.haoua-panel .haoua-text')).toHaveCount(0);
});
