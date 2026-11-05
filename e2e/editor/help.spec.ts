import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// The Help menu (rollout preparation, ADR 0028): the version, updates, which are off in the
// first release, and diagnostics for a bug report. On the in-memory platform, which stands in
// for the app's commands.

interface UpdateTest {
  haouaTest: {
    updates: { enabled: boolean; available: { version: string; notes: string | null } | null };
    problems: string[];
  };
}

const help = (page: Page) => page.getByRole('button', { name: /^Help/ });
const message = (page: Page) => page.locator('[data-help-message]');

test('updates are off in this build, and checking says who to ask', async ({ page }) => {
  await openEditor(page);
  await help(page).click();
  await expect(page.getByRole('menu', { name: 'Help' })).toContainText('Haoua Studio 0.1.0');
  await page.getByRole('menuitem', { name: 'Check for updates…' }).click();
  await expect(message(page)).toContainText('Updates are off in this version of Haoua Studio');
});

test('once updates are on, a newer version can be installed from Help', async ({ page }) => {
  await openEditor(page);
  await page.evaluate(() => {
    (window as unknown as UpdateTest).haouaTest.updates = {
      enabled: true,
      available: { version: '0.2.0', notes: 'Faster publishing.' },
    };
  });
  await help(page).click();
  await page.getByRole('menuitem', { name: 'Check for updates…' }).click();
  await expect(message(page)).toContainText('Haoua Studio 0.2.0 is available');
  await expect(message(page)).toContainText('Faster publishing.');
  await message(page).getByRole('button', { name: 'Install and restart' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as UpdateTest).haouaTest.problems))
    .toContain('[test] install update');
});

test('Copy diagnostics puts the version and the latest problems on the clipboard', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openEditor(page);
  // An error nothing else catches goes to the log.
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Something unexpected');
    });
  });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as UpdateTest).haouaTest.problems))
    .toContainEqual(expect.stringContaining('[editor] Something unexpected'));
  await help(page).click();
  await page.getByRole('menuitem', { name: 'Copy diagnostics' }).click();
  await expect(message(page)).toContainText('are on the clipboard');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Haoua Studio 0.1.0');
  expect(copied).toContain('[editor] Something unexpected');
});
