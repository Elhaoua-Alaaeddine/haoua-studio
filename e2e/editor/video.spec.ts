import { expect, type Page, test } from '@playwright/test';
import { axe, describe } from '../axe';
import { TEST_VIDEO_BASE64 } from '../test-video';
import { answerDialogs, insert, openEditor, PROJECTS, type TestWindow } from './helpers';

// Video in the editor (stage Y, ADR 0030): added from a file, measured, with a poster frame;
// a version and captions per language; started by the timeline or a trigger; checked before
// publishing; played in the preview with the bar's controls. The video is a generated
// three-second clip of a moving bar (e2e/test-video.ts).

const VIDEO = `${PROJECTS}\\Welcome.mp4`;
const VIDEO_AR = `${PROJECTS}\\Welcome-ar.mp4`;
const CAPTIONS = `${PROJECTS}\\Welcome.vtt`;
const CAPTIONS_AR = `${PROJECTS}\\Welcome-ar.srt`;

const VTT = `WEBVTT

00:00.000 --> 00:01.400
Welcome to the course.

00:01.400 --> 00:03.000
<v Sara>Let us begin.</v>
`;
const SRT = `1
00:00:00,000 --> 00:00:01,400
مرحباً بك في الدورة.

2
00:00:01,400 --> 00:00:03,000
لنبدأ.
`;

const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });
const stageVideo = (page: Page) =>
  page.locator('[role="application"]').locator('..').locator('video');
const player = (page: Page) => page.frameLocator('iframe[title="Course preview"]');

async function addFiles(page: Page) {
  const text = (value: string) => btoa(String.fromCharCode(...new TextEncoder().encode(value)));
  const files: Array<[string, string]> = [
    [VIDEO, TEST_VIDEO_BASE64],
    [VIDEO_AR, TEST_VIDEO_BASE64],
    [CAPTIONS, text(VTT)],
    [CAPTIONS_AR, text(SRT)],
    [`${PROJECTS}\\notes.txt`, text('not captions')],
  ];
  await page.evaluate(
    ({ entries, arabic }) => {
      for (const [path, base64] of entries) {
        // The Arabic version is another file: the same video with an empty box at its end.
        // (The same bytes would be stored once, as one file, and rightly so.)
        const bytes =
          path === arabic ? `${atob(base64)}${String.fromCharCode(0, 0, 0, 8)}free` : null;
        (window as unknown as TestWindow).haouaTest.addFile(path, bytes ? btoa(bytes) : base64);
      }
    },
    { entries: files, arabic: VIDEO_AR },
  );
}

async function openSlide3WithVideo(page: Page) {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await addFiles(page);
  await answerDialogs(page, VIDEO);
  await insert(page, 'Video…');
  await expect(stageVideo(page)).toHaveCount(1);
}

test('a video is added from a file, with its length, a poster frame and room on the timeline', async ({
  page,
}) => {
  await openSlide3WithVideo(page);
  await expect(panel(page)).toContainText('Video');
  await expect(panel(page).locator('[data-video-file]')).toContainText('Welcome.mp4 (0:03)');
  await expect(panel(page).locator('[data-video-file]')).toContainText('Same in both languages');
  // Its own first frames as a picture, so the slide shows something before it plays.
  await expect(stageVideo(page)).toHaveAttribute('poster', /^blob:/);
  await expect(stageVideo(page)).not.toHaveAttribute('controls', '');
  await expect(panel(page).getByRole('combobox', { name: 'Plays', exact: true })).toHaveValue(
    'timeline',
  );
  await expect(panel(page).getByLabel('No sound', { exact: true })).not.toBeChecked();
  // 160 by 90 arrives at its own size.
  await expect(panel(page).getByLabel('Width', { exact: true })).toHaveValue('160');
  await expect(panel(page).getByLabel('Height', { exact: true })).toHaveValue('90');
  // The video's own properties pass the accessibility checks (stage X).
  expect(describe(await axe(page))).toEqual([]);
});

test('a video dragged in from File Explorer lands where it was dropped', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await addFiles(page);
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!stage) throw new Error('stage not visible');
  const scale = stage.width / 1280;
  await page.evaluate(
    ({ path, at }) => (window as unknown as TestWindow).haouaTest.dropFiles([path], at),
    { path: VIDEO, at: { x: stage.x + 1000 * scale, y: stage.y + 600 * scale } },
  );
  await expect(stageVideo(page)).toHaveCount(1);
  await expect(panel(page).getByLabel('X', { exact: true })).toHaveValue('920');
  await expect(panel(page).getByLabel('Y', { exact: true })).toHaveValue('555');
});

test('a file that isn’t an MP4 is refused in words', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await addFiles(page);
  await answerDialogs(page, `${PROJECTS}\\notes.txt`);
  await insert(page, 'Video…');
  await expect(
    page.getByRole('alert').filter({ hasText: 'notes.txt could not be added' }),
  ).toContainText('MP4');
  await expect(stageVideo(page)).toHaveCount(0);
});

test('captions come from a WebVTT or SubRip file for each language, and can be removed', async ({
  page,
}) => {
  await openSlide3WithVideo(page);
  const captions = panel(page).locator('[data-video-captions]');
  await expect(captions).toContainText('English: none yet');
  await answerDialogs(page, CAPTIONS);
  await captions.getByRole('button', { name: 'Import… English captions' }).click();
  await expect(captions).toContainText('English: 2 captions');
  await answerDialogs(page, CAPTIONS_AR);
  await captions.getByRole('button', { name: 'Import… Arabic captions' }).click();
  await expect(captions).toContainText('Arabic: 2 captions');

  // Something that isn't a caption file says so and changes nothing.
  await answerDialogs(page, `${PROJECTS}\\notes.txt`);
  await captions.getByRole('button', { name: 'Import… English captions' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'notes.txt' })).toContainText('.vtt');
  await expect(captions).toContainText('English: 2 captions');

  await captions.getByRole('button', { name: 'Remove Arabic captions' }).click();
  await expect(captions).toContainText('Arabic: none yet');
  await page.getByRole('application', { name: /^Stage:/ }).focus();
  await page.keyboard.press('Control+z');
  await expect(captions).toContainText('Arabic: 2 captions');
});

// 8 Dec 2026: captions timed by length, or from a file, are fixed to the speech here, and saved
// as SubRip for the video team.
test('each caption’s start and end can be adjusted, and the captions exported as .srt', async ({
  page,
}) => {
  await openSlide3WithVideo(page);
  const captions = panel(page).locator('[data-video-captions]');
  await answerDialogs(page, CAPTIONS_AR);
  await captions.getByRole('button', { name: 'Import… Arabic captions' }).click();
  await expect(captions).toContainText('Arabic: 2 captions');
  await captions.getByRole('button', { name: 'Edit… Arabic captions' }).click();
  const dialog = page.getByRole('dialog', { name: 'Arabic captions' });
  await expect(
    dialog.getByLabel('Caption 2’s words, one or two rows', { exact: true }),
  ).toHaveValue('لنبدأ.');
  // An end before its start can't be saved.
  await dialog.getByLabel('Caption 1 ends at (seconds)', { exact: true }).fill('0');
  await expect(dialog.getByRole('alert')).toContainText('Caption 1 ends before it starts.');
  await expect(dialog.getByRole('button', { name: 'Save captions' })).toBeDisabled();
  await dialog.getByLabel('Caption 1 ends at (seconds)', { exact: true }).fill('1.2');
  await dialog.getByLabel('Caption 2 starts at (seconds)', { exact: true }).fill('1.2');
  await expect(dialog).not.toContainText('ends before it starts');
  await expect(dialog.getByRole('button', { name: 'Save captions' })).toBeEnabled();
  // Saved as SubRip for the video team.
  const file = `${PROJECTS}\\Welcome.ar`;
  await answerDialogs(page, file);
  await dialog.getByRole('button', { name: 'Export .srt…' }).click();
  // The notice, behind the open dialog (which hides the page's roles from the accessibility tree).
  await expect(page.getByText('Captions saved to')).toBeAttached();
  const srt = await page.evaluate(
    (path) =>
      (
        window as unknown as TestWindow & { haouaTest: { texts: Map<string, string> } }
      ).haouaTest.texts.get(path),
    `${file}.srt`,
  );
  expect(srt).toContain('1\r\n00:00:00,000 --> 00:00:01,200\r\nمرحباً بك في الدورة.');
  expect(srt).toContain('2\r\n00:00:01,200 --> 00:00:03,000\r\nلنبدأ.');
  await dialog.getByRole('button', { name: 'Save captions' }).click();
  await expect(dialog).toBeHidden();
  await expect(captions).toContainText('Arabic: 2 captions');
});

test('Arabic can have its own version, and go back to the shared one', async ({ page }) => {
  await openSlide3WithVideo(page);
  await page.keyboard.press('F8');
  const file = panel(page).locator('[data-video-file]');
  await expect(file).toContainText('Same in both languages');
  await answerDialogs(page, VIDEO_AR);
  await file.getByRole('button', { name: 'Add Arabic version…' }).click();
  await expect(file).toContainText('Arabic’s own video');
  await expect(file).toContainText('Welcome-ar.mp4');
  await page.keyboard.press('F8');
  await expect(file).toContainText('Welcome.mp4');
  await page.keyboard.press('F8');
  await file.getByRole('button', { name: 'Use shared video' }).click();
  await expect(file).toContainText('Welcome.mp4');
});

test('the check before publishing asks for captions, per language, unless it plays silent', async ({
  page,
}) => {
  await openSlide3WithVideo(page);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog');
  await expect(publish).toContainText('has no English captions');
  await expect(publish).toContainText('has no Arabic captions');
  await expect(publish).toContainText('“Welcome” (slide 3) has no alt text');
  await page.keyboard.press('Escape');

  await panel(page).getByLabel('No sound', { exact: true }).check();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toContainText('captions');
});

test('a trigger can play and stop a video that waits for it', async ({ page }) => {
  await openSlide3WithVideo(page);
  await panel(page).getByRole('combobox', { name: 'Plays', exact: true }).selectOption('trigger');
  const side = page.getByRole('complementary', { name: 'Properties and triggers' });
  await side.getByRole('tab', { name: 'Triggers' }).click();
  await side.getByRole('button', { name: 'Add a trigger to the slide' }).click();
  await side.getByLabel('Action 1', { exact: true }).selectOption('playMedia');
  await expect(side.getByLabel('Video for action 1', { exact: true })).toHaveValue(/.+/);
  await expect(side.locator('button[aria-expanded="true"]')).toContainText('play Welcome');
  await side.getByRole('button', { name: 'Add action' }).click();
  await side.getByLabel('Action 2', { exact: true }).selectOption('stopMedia');
  await expect(side.locator('button[aria-expanded="true"]')).toContainText('stop Welcome');

  // "When the video finishes, go to the next slide", as our courses often do.
  const event = side.locator('select').first();
  const ended = await event
    .locator('optgroup[label="a video finishes"] option')
    .getAttribute('value');
  await event.selectOption(ended ?? '');
  await expect(side.locator('button[aria-expanded="true"]')).toContainText('When Welcome finishes');
});

test('the preview plays it with the bar: captions, pause and the seekbar', async ({ page }) => {
  await openSlide3WithVideo(page);
  await answerDialogs(page, CAPTIONS);
  await panel(page)
    .locator('[data-video-captions]')
    .getByRole('button', { name: 'Import… English captions' })
    .click();
  await expect(panel(page)).toContainText('English: 2 captions');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const course = player(page);
  const video = course.locator('video');
  await expect(video).toHaveCount(1);
  const state = () =>
    video.evaluate((element: HTMLVideoElement) => ({
      at: element.currentTime,
      paused: element.paused,
    }));
  // The video has sound. When the browser lets the preview's frame play sound it starts by
  // itself; when it doesn't, the player waits behind Start, as it does for learners.
  const start = course.getByRole('button', { name: 'Start' });
  await expect(
    start.or(course.getByRole('button', { name: 'Pause' }).and(course.locator(':enabled'))),
  ).toBeVisible();
  if (await start.isVisible()) await start.click();
  await expect.poll(async () => (await state()).at).toBeGreaterThan(0.3);
  await course.getByRole('button', { name: 'Captions' }).click();
  await expect(course.locator('.haoua-captions')).toHaveText(
    /Welcome to the course\.|Let us begin\./,
  );

  await course.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await state()).paused).toBe(true);
  const held = (await state()).at;
  await page.waitForTimeout(600);
  expect((await state()).at).toBe(held);
  await course.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state()).at).toBeGreaterThan(held);
});

test('on a layout without a picture place, the slide changes layout so the video covers no text, with Undo (decision 61)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await page.getByRole('tab', { name: 'Properties' }).click();
  const layout = page.getByRole('combobox', { name: 'Layout', exact: true });
  await layout.selectOption({ label: 'Title and text' });
  await addFiles(page);
  await answerDialogs(page, VIDEO);
  await insert(page, 'Video…');
  await expect(stageVideo(page)).toHaveCount(1);
  const note = page.getByRole('status').filter({ hasText: 'Layout changed to' });
  await expect(note).toContainText('“Title, points, illustration”');
  // The video and the slide's text don't meet, in English and in Arabic.
  const stage = page.locator('[role="application"]').locator('..');
  const apart = async () => {
    const video = await stageVideo(page).boundingBox();
    const texts = await stage
      .locator('.haoua-text')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
    if (!video) throw new Error('no video');
    return texts.every(
      (t) =>
        video.x >= t.x + t.width ||
        t.x >= video.x + video.width ||
        video.y >= t.y + t.height ||
        t.y >= video.y + video.height,
    );
  };
  expect(await apart()).toBe(true);
  await page.keyboard.press('F8');
  await expect(stage.locator('.haoua-text').first()).toBeVisible();
  expect(await apart()).toBe(true);
  // Undo, from the note, puts the layout back.
  await note.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await expect(page.getByRole('combobox', { name: 'Layout', exact: true })).toHaveValue(
    'titleAndBody',
  );
});
