import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Stage U in the editor: the course's music, the seekbar setting, the expiry date, and a
// client profile's contract end. The music is a generated tone.

const MUSIC = `${PROJECTS}\\Theme.wav`;

async function openSettings(page: Page, tab: string) {
  await page.getByRole('button', { name: 'Course settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Course settings' });
  await dialog.getByRole('tab', { name: tab }).click();
  return dialog;
}

test('the course gets one music track, a seekbar setting and a last day', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.evaluate(
    ({ path, base64 }) => (window as unknown as TestWindow).haouaTest.addFile(path, base64),
    { path: MUSIC, base64: testClip(2, 'tone').toString('base64') },
  );
  const media = await openSettings(page, 'Music and seekbar');
  await answerDialogs(page, MUSIC);
  await media.getByRole('button', { name: 'Choose music…' }).click();
  // Converted on the way in (stage Z): AAC in an M4A, its loudness evened out.
  await expect(media.locator('[data-music-file]')).toHaveText('Theme.m4a');
  await expect(media.getByLabel('Lower during voiceovers', { exact: true })).toBeChecked();
  await expect(media.getByLabel('Music volume', { exact: true })).toHaveValue('40');

  const seekbar = media.getByLabel('Seekbar', { exact: true });
  await expect(seekbar).toHaveValue('afterPlayed');
  await seekbar.selectOption('free');

  await media.getByRole('tab', { name: 'General' }).click();
  const last = media.getByLabel('Last day', { exact: true });
  await last.fill('2027-06-30');
  await expect(media.getByRole('button', { name: 'About Last day' })).toHaveAccessibleDescription(
    /checked against the learner’s device clock/,
  );
  // Spelled out, whatever order Windows shows the date in (stage AC).
  await expect(media.locator('[data-long-date]')).toHaveText('30 June 2027');
  await page.keyboard.press('Escape');

  // The preview plays it with a mute button, and a free seekbar.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const player = page.frameLocator('iframe[title="Course preview"]');
  await expect(player.getByRole('button', { name: 'Mute music' })).toBeVisible();
  await expect(player.getByRole('slider', { name: 'Position in the slide' })).toHaveAttribute(
    'aria-readonly',
    'false',
  );
  await page.keyboard.press('Escape');

  // Removing the music and the date.
  const again = await openSettings(page, 'Music and seekbar');
  await again.getByRole('button', { name: 'Remove music' }).click();
  await expect(again.locator('[data-music-file]')).toHaveCount(0);
  await again.getByRole('tab', { name: 'General' }).click();
  await again.getByRole('button', { name: 'No expiry' }).click();
  await expect(again.getByLabel('Last day', { exact: true })).toHaveValue('');
});

test('a client profile can carry the contract end', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Project' }).click();
  await page.getByRole('menuitem', { name: /^Client profiles/ }).click();
  const dialog = page.getByRole('dialog', { name: /Client profiles/ });
  await dialog
    .getByRole('button', { name: /^New profile/ })
    .first()
    .click();
  const last = dialog.getByLabel('Last day', { exact: true });
  await last.fill('2027-12-31');
  await expect(last).toHaveValue('2027-12-31');
  await expect(dialog.getByRole('button', { name: 'About Last day' })).toHaveAccessibleDescription(
    /Usually when the client’s contract ends/,
  );
});
