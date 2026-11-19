import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { TEST_VIDEO_BASE64 } from '../test-video';
import { answerDialogs, openEditor, type TestWindow } from './helpers';

// Converting files as they come in (stage Z, ADR 0031), on the in-memory platform's stand-in for
// FFmpeg: a MOV, AVI, WMV or MKV becomes an MP4 and a sound an M4A (AAC), with progress and Cancel. The
// real conversion is tested in crates/media and in the real app (e2e/app/media.spec.ts).

type Converting = TestWindow & { haouaTest: { conversionMs: number } };

const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });
const stageVideo = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('video');
const progress = (page: Page) => page.locator('[data-media-progress]');

async function setUp(page: Page, conversionMs = 400) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await page.evaluate(
    ({ video, music, ms }) => {
      const test = (window as unknown as Converting).haouaTest;
      test.conversionMs = ms;
      test.addFile('C:\\Videos\\Welcome.mov', video);
      test.addFile('C:\\Videos\\Clip.webm', video);
      test.addFile('C:\\Music\\Theme.wav', music);
    },
    { video: TEST_VIDEO_BASE64, music: testClip(2, 'tone').toString('base64'), ms: conversionMs },
  );
}

test('a MOV is made MP4 on the way in, with its progress shown', async ({ page }) => {
  await setUp(page);
  await answerDialogs(page, 'C:\\Videos\\Welcome.mov');
  await page.getByRole('button', { name: 'Video…' }).click();
  await expect(progress(page)).toContainText('Converting Welcome.mov…');
  await expect(progress(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', /\d+/);
  await expect(stageVideo(page)).toHaveCount(1);
  await expect(progress(page)).toHaveCount(0);
  await expect(panel(page).locator('[data-video-file]')).toContainText('Welcome.mp4');
});

test('Cancel stops the conversion, and nothing is added', async ({ page }) => {
  await setUp(page, 20_000);
  await answerDialogs(page, 'C:\\Videos\\Welcome.mov');
  await page.getByRole('button', { name: 'Video…' }).click();
  await progress(page).getByRole('button', { name: 'Cancel converting Welcome.mov' }).click();
  await expect(progress(page)).toHaveCount(0);
  await expect(stageVideo(page)).toHaveCount(0);
  // Cancelling is the author's choice: no problem is reported.
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a format Haoua doesn’t read is refused in words', async ({ page }) => {
  await setUp(page);
  await answerDialogs(page, 'C:\\Videos\\Clip.webm');
  await page.getByRole('button', { name: 'Video…' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Haoua Studio reads MP4, MOV, AVI, WMV and MKV',
  );
  await expect(stageVideo(page)).toHaveCount(0);
});

test('music is converted in Course settings, where Cancel can be reached', async ({ page }) => {
  await setUp(page, 20_000);
  await page.getByRole('button', { name: 'Course settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Course settings' });
  await dialog.getByRole('tab', { name: 'Music and seekbar' }).click();
  await answerDialogs(page, 'C:\\Music\\Theme.wav');
  await dialog.getByRole('button', { name: 'Choose music…' }).click();
  await expect(dialog.locator('[data-media-progress]')).toContainText('Converting Theme.wav…');
  await dialog.getByRole('button', { name: 'Cancel converting Theme.wav' }).click();
  await expect(dialog.locator('[data-media-progress]')).toHaveCount(0);
  await expect(dialog.locator('[data-music-file]')).toHaveCount(0);
});

test('the quality of recordings is the course’s, 48 kbit/s unless changed', async ({ page }) => {
  await setUp(page);
  await page.getByRole('button', { name: 'Course settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Course settings' });
  await dialog.getByRole('tab', { name: 'Music and seekbar' }).click();
  const quality = dialog.getByLabel('Quality of recordings and music added from now on');
  await expect(quality).toHaveValue('48');
  await expect(quality.locator('option:checked')).toHaveText('48 kbit/s (as our courses publish)');
  await expect(dialog.getByLabel('Even out loudness across recordings')).toBeChecked();
  await quality.selectOption('64');
  await dialog.getByLabel('Even out loudness across recordings').uncheck();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Course settings' }).click();
  await dialog.getByRole('tab', { name: 'Music and seekbar' }).click();
  await expect(quality).toHaveValue('64');
  await expect(dialog.getByLabel('Even out loudness across recordings')).not.toBeChecked();
});

test.describe('without Windows’ media encoders (Windows N without the Media Feature Pack)', () => {
  test.beforeEach(async ({ page }) => {
    await setUp(page);
    await page.evaluate(() => {
      (window as unknown as { haouaTest: { encodersMissing: boolean } }).haouaTest.encodersMissing =
        true;
    });
  });

  test('a video that needs converting says what to install, and an MP4 still goes in', async ({
    page,
  }) => {
    await answerDialogs(page, 'C:\\Videos\\Welcome.mov');
    await page.getByRole('button', { name: 'Video…' }).click();
    await expect(page.getByRole('alert')).toContainText('install the Media Feature Pack');
    await expect(stageVideo(page)).toHaveCount(0);

    await page.evaluate((video) => {
      (window as unknown as Converting).haouaTest.addFile('C:\\Videos\\Welcome.mp4', video);
    }, TEST_VIDEO_BASE64);
    await answerDialogs(page, 'C:\\Videos\\Welcome.mp4');
    await page.getByRole('button', { name: 'Video…' }).click();
    await expect(stageVideo(page)).toHaveCount(1);
    await expect(panel(page).locator('[data-video-file]')).toContainText('Welcome.mp4');
  });

  test('music goes in as it came, and the author is told what to install', async ({ page }) => {
    await page.getByRole('button', { name: 'Course settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Course settings' });
    await dialog.getByRole('tab', { name: 'Music and seekbar' }).click();
    await answerDialogs(page, 'C:\\Music\\Theme.wav');
    await dialog.getByRole('button', { name: 'Choose music…' }).click();
    await expect(dialog.locator('[data-music-file]')).toContainText('Theme.wav');
    await expect(page.getByRole('alert')).toContainText('Media Feature Pack');
  });
});
