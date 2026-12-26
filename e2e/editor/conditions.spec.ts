import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Stage T: conditions on object states as well as variables, "all of these" or "any of
// these", "when a variable changes", and click to reveal with Next after every point.

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });
const opened = (page: Page) => side(page).locator('button[aria-expanded="true"]');

async function openTrigger(page: Page, sentence: RegExp) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await side(page).locator('button[aria-expanded]').filter({ hasText: sentence }).click();
}

test('a condition tests an object’s state, and several need all or any of them', async ({
  page,
}) => {
  await openTrigger(page, /^When the learner clicks Next/);
  await side(page).getByRole('button', { name: 'Add condition' }).click();
  await side(page)
    .getByLabel('What condition 1 tests', { exact: true })
    .selectOption({ label: 'Why button' });
  await expect(side(page).getByLabel('Comparison for condition 1', { exact: true })).toHaveValue(
    'is',
  );
  await expect(side(page).getByLabel('Value for condition 1', { exact: true })).toHaveValue(
    'visited',
  );
  await expect(opened(page)).toHaveText(
    'When the learner clicks Next, go to the next slide, only if Why button is Visited.',
  );

  await side(page).getByRole('button', { name: 'Add condition' }).click();
  await side(page)
    .getByLabel('What condition 2 tests', { exact: true })
    .selectOption({ label: 'SawSenderTip' });
  await side(page).getByLabel('Value for condition 2', { exact: true }).selectOption('true');
  const match = side(page).getByLabel('Which conditions must hold', { exact: true });
  await expect(match).toHaveValue('all');
  await expect(opened(page)).toContainText('only if Why button is Visited and SawSenderTip is');
  await match.selectOption('any');
  await expect(opened(page)).toContainText('only if Why button is Visited or SawSenderTip is');
  await side(page).getByLabel('Comparison for condition 1', { exact: true }).selectOption('isNot');
  await expect(opened(page)).toContainText('Why button is not Visited');
});

test('a trigger can run when a variable changes', async ({ page }) => {
  await openTrigger(page, /^When the learner clicks Why button/);
  await side(page).getByLabel('When', { exact: true }).selectOption({ label: 'SawSenderTip' });
  await expect(opened(page)).toHaveText(
    'When SawSenderTip changes, show the layer Why it matters.',
  );
});

test('click to reveal can keep Next waiting until every point has been opened', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await page.getByRole('button', { name: 'More slide types' }).click();
  await page.getByRole('menuitem', { name: /^Reveal all first/ }).click();
  await side(page).getByRole('tab', { name: 'Triggers' }).click();
  await expect(
    side(page).getByText(
      'When the learner clicks Next, go to the next slide, only if Point 1 button is Visited and Point 2 button is Visited and Point 3 button is Visited.',
    ),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const player = page.frameLocator('iframe[title="Course preview"]');
  const next = player.locator('.haoua-next');
  for (const point of ['Point 1', 'Point 2', 'Point 3']) {
    await expect(next).toBeDisabled();
    await player.getByRole('button', { name: new RegExp(`^${point}`) }).click();
    await player.getByRole('button', { name: 'Close' }).filter({ visible: true }).click();
  }
  await expect(next).toBeEnabled();
});
