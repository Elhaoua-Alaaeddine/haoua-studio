import { expect, type Page, test } from '@playwright/test';
import { axe, describe } from '../axe';
import { closeProject, openEditor } from './helpers';

// WCAG 2.2 A and AA in the editor, as far as axe-core can tell by itself (stage X, ADR 0029):
// the home screen, the editor with each side tab, and the dialogs authors use most. What axe
// can't check is in docs/verification/wcag-2.2.md.

async function clean(page: Page, where: string) {
  const problems = describe(await axe(page)).map((line) => `${where}: ${line}`);
  expect(problems).toEqual([]);
}

async function dialog(page: Page, button: string, where: string, tabs: string[] = []) {
  await page.getByRole('button', { name: button, exact: true }).click();
  const open = page.getByRole('dialog');
  await expect(open).toBeVisible();
  await clean(page, where);
  for (const tab of tabs) {
    await open.getByRole('tab', { name: tab }).click();
    await clean(page, `${where} › ${tab}`);
  }
  await page.keyboard.press('Escape');
  await expect(open).toHaveCount(0);
}

test('the editor: slides, stage, layers, timeline and each side tab', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await clean(page, 'slide 2');
  for (const tab of ['Triggers', 'Script', 'Properties']) {
    await page.getByRole('tab', { name: tab }).click();
    await clean(page, tab);
  }
  // An object picked: its properties.
  await page.getByRole('application', { name: /^Stage:/ }).focus();
  await page.keyboard.press('Tab');
  await clean(page, 'an object’s properties');
  await page.getByRole('option', { name: /^Slide 4:/ }).click();
  await page.getByRole('tab', { name: 'Question', exact: true }).click();
  await clean(page, 'question');
  await page.getByRole('option', { name: /^Slide 5:/ }).click();
  await page.getByRole('tab', { name: 'Result' }).click();
  await clean(page, 'result');
  await page.getByRole('button', { name: /^Help/ }).click();
  await clean(page, 'help menu');
  await page.keyboard.press('Escape');
});

test('the dialogs authors use most', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await dialog(page, 'Course settings', 'course settings', [
    'Languages',
    'Text',
    'Colours',
    'Quiz',
    'Player',
    'Music and seekbar',
    'Labels',
  ]);
  await dialog(page, 'Publish', 'publish');
  await dialog(page, 'Translations', 'translations');
  await dialog(page, 'Variables', 'variables', ['Company details']);
  await dialog(page, 'Keyboard shortcuts', 'shortcuts');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await clean(page, 'preview');
  await page.keyboard.press('Escape');
});

test('the home screen and client profiles', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await closeProject(page);
  await expect(page.getByRole('button', { name: 'New project…' })).toBeVisible();
  await clean(page, 'home');
  await page.getByRole('button', { name: 'New project…' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await clean(page, 'new project');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Client profiles' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await clean(page, 'client profiles');
});
