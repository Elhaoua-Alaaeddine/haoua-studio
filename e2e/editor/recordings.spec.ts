import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Voiceovers (stage N, ADR 0020): the recording list for the studio, a folder of recordings
// matched to the script by name with what didn't match, text timed to the recordings, and
// clips on the timeline, the Arabic with its own lengths. The recordings are generated
// silence and tones of known lengths, never speech.

interface Paragraph {
  type: 'paragraph';
  runs: Array<{ text: string; bold?: boolean }>;
}
type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };
type Workbooks = TestWindow & {
  haouaTest: { workbooks: Map<string, { rows: Array<Array<Array<{ text: string }>>> }> };
};

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });

const SCRIPT = `${PROJECTS}\\Passwords script.docx`;
const FOLDER = 'C:\\Users\\Author\\Documents\\Recordings';

async function scriptedSlide(page: Page) {
  await openEditor(page, { firstLaunch: true });
  const rows = [
    [[p('Slide 1: Passwords')], [p('الشريحة 1: كلمات المرور')]],
    [
      [
        p('Strong passwords\nUse at least twelve characters.'),
        p('Lock your screen\nPress Windows+L.'),
      ],
      [
        bold('كلمات مرور قوية'),
        p('استخدم اثني عشر حرفاً على الأقل.'),
        bold('اقفل شاشتك'),
        p('اضغط ويندوز+L.'),
      ],
    ],
  ];
  await page.evaluate(
    ({ file, rows }) =>
      (window as unknown as Scripts).haouaTest.scripts.set(file, {
        blocks: [{ type: 'table', rows }],
      }),
    { file: SCRIPT, rows },
  );
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, SCRIPT);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await page
    .getByRole('dialog', { name: 'Import a Word script' })
    .getByRole('button', { name: /^Import 1 slide/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Script imported' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  // Both segments in one text box, built point by point from the script.
  await page.getByRole('tab', { name: 'Script' }).click();
  const script = page.getByRole('region', { name: 'The slide’s script' });
  await script.getByRole('button', { name: 'Put S01_01 on the slide' }).click();
  await script
    .getByRole('button', { name: 'Add S01_02 as the next point of the selected text box' })
    .click();
}

async function addRecordings(page: Page, files: Record<string, ReturnType<typeof testClip>>) {
  for (const [name, bytes] of Object.entries(files)) {
    await page.evaluate(
      ({ path, base64 }) => (window as unknown as TestWindow).haouaTest.addFile(path, base64),
      { path: `${FOLDER}\\${name}`, base64: bytes.toString('base64') },
    );
  }
}

const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' });

test('the recording list names every file the studio should record', async ({ page }) => {
  await scriptedSlide(page);
  const file = `${PROJECTS}\\Passwords - recording list.xlsx`;
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, file);
  await page.getByRole('menuitem', { name: 'Export recording list (optional)…' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Saved the recording list' }),
  ).toContainText('2 segments');
  const rows = await page.evaluate(
    (path) =>
      (window as unknown as Workbooks).haouaTest.workbooks
        .get(path)
        ?.rows.map((row) => row.map((cell) => cell.map((run) => run.text).join(''))),
    file,
  );
  expect(rows?.[0]).toEqual([
    'S01_01',
    '2. Passwords',
    // Stage AD: the slide's heading in the script, which gave its code.
    'Slide 1',
    'Strong passwords\nUse at least twelve characters.',
    'كلمات مرور قوية\nاستخدم اثني عشر حرفاً على الأقل.',
    'S01_01_en.mp3',
    'S01_01_ar.mp3',
  ]);
  expect(rows?.[1]?.[0]).toBe('S01_02');
  // Stage AD: the studio names its files by these codes now, so they stay.
  const script = page.getByRole('region', { name: 'The slide’s script' });
  await script.getByRole('button', { name: 'Edit S01_01' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit this part of the script' });
  await expect(edit.getByLabel(/^Code/)).toHaveAttribute('readonly', '');
  await expect(edit).toContainText('the recording list sent to the studio names its files');
});

test('a folder of recordings: what matched, what didn’t, then the text follows the audio', async ({
  page,
}) => {
  await scriptedSlide(page);
  await addRecordings(page, {
    'S01_01_en.wav': testClip(2, 'tone'),
    'S01_02_en.wav': testClip(1.5),
    'S01_ar.wav': testClip(5, 'tone'),
    'notes.wav': testClip(1),
    'S09_01_en.wav': testClip(1),
  });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import audio' });
  // Files named by our codes still go to their parts (stage AF keeps the recording list's names).
  const review = dialog.locator('[data-audio-review]');
  await expect(review.locator('[data-audio-row="S01_01_en.wav"]')).toContainText(
    'Named by our code: S01_01',
  );
  await expect(review.locator('[data-audio-row="S01_ar.wav"]')).toContainText(
    'Named by our code: S01_01, S01_02',
  );
  await expect(dialog).toContainText('Files to assign (2)');
  await expect(dialog.locator('[data-audio-row="notes.wav"]')).toBeVisible();
  await expect(dialog.getByLabel('Time each slide’s text to its recordings')).toBeChecked();
  await dialog.getByRole('button', { name: 'Place 3 files' }).click();
  await expect(dialog.getByRole('status')).toContainText(
    '3 recordings placed and 0 replaced; 1 text boxes timed to them.',
  );
  await expect(dialog).not.toContainText('still have no recording');
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // English: two clips one after the other; the box starts with the first.
  await expect(timeline(page)).toContainText('Voiceover (English)');
  const first = timeline(page).getByRole('slider', { name: 'Recording “S01_01_en.m4a”' });
  const second = timeline(page).getByRole('slider', { name: 'Recording “S01_02_en.m4a”' });
  await expect(first).toHaveAttribute('aria-valuetext', 'From 0.0 s to 2.0 s');
  await expect(second).toHaveAttribute('aria-valuetext', 'From 2.0 s to 3.5 s');
  const box = timeline(page).getByRole('slider', { name: 'When “Text S01_01” shows' });
  await expect(box).toHaveAttribute('title', /Starts with S01_01/);

  // Properties say so, and its points enter with their segments.
  await box.focus();
  const side = page.getByRole('complementary', { name: 'Properties and triggers' });
  await side.getByRole('tab', { name: 'Properties' }).click();
  // The label wraps the list, so its name includes the choice.
  await expect(side.getByRole('combobox', { name: /^Starts/ })).toHaveValue('S01_01');
  await expect(side.getByLabel('Each point when its segment is heard')).toBeChecked();

  // A clip moves with the keyboard.
  await second.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(second).toHaveAttribute('aria-valuetext', 'From 3.0 s to 4.5 s');

  // Arabic: its own recording, its own length; the second segment's start is a mark to move.
  await page.getByRole('button', { name: 'Edit in Arabic' }).click();
  await expect(timeline(page)).toContainText('Voiceover (Arabic)');
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “S01_ar.m4a”' }),
  ).toHaveAttribute('aria-valuetext', 'From 0.0 s to 5.0 s');
  const mark = timeline(page).getByRole('slider', { name: 'Where S01_02 starts' });
  const before = Number(await mark.getAttribute('aria-valuenow'));
  await mark.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(mark).toHaveAttribute('aria-valuenow', String(before + 1000));
  await expect(timeline(page).getByRole('slider', { name: 'End of the timeline' })).toHaveAttribute(
    'aria-valuetext',
    '5.0 s',
  );
});

test('a recording comes off the slide with Delete, and undo brings it back', async ({ page }) => {
  await scriptedSlide(page);
  await addRecordings(page, { 'S01_01_en.wav': testClip(2) });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import audio' });
  await dialog.getByRole('button', { name: 'Place 1 file' }).click();
  await expect(dialog).toContainText('segments still have no recording in one language');
  await dialog.getByRole('button', { name: 'Close' }).first().click();
  const clip = timeline(page).getByRole('slider', { name: 'Recording “S01_01_en.m4a”' });
  await clip.focus();
  await page.keyboard.press('Delete');
  await expect(clip).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(clip).toHaveCount(1);
});

test('a revealed layer has its own narration, which plays on its timeline', async ({ page }) => {
  await scriptedSlide(page);
  // Click to reveal: a layer, with the second segment heard on it.
  await page.getByRole('button', { name: 'New layer' }).click();
  const name = page.getByRole('textbox', { name: 'Layer name' });
  await name.fill('Lock it');
  await name.press('Enter');
  const script = page.getByRole('region', { name: 'The slide’s script' });
  await script.getByLabel('Where S01_02 is heard').selectOption({ label: 'The layer “Lock it”' });
  await addRecordings(page, {
    'S01_01_en.wav': testClip(2),
    'S01_02_en.wav': testClip(1.5),
  });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import audio' });
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // The layer's timeline starts when it opens: its recording is at 0 there.
  await expect(timeline(page).getByRole('heading')).toHaveText('Timeline of the layer “Lock it”');
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “S01_02_en.m4a”' }),
  ).toHaveAttribute('aria-valuetext', 'From 0.0 s to 1.5 s');
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “S01_01_en.m4a”' }),
  ).toHaveCount(0);
  // The slide's own timeline has the first.
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option')
    .last()
    .click();
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “S01_01_en.m4a”' }),
  ).toHaveAttribute('aria-valuetext', 'From 0.0 s to 2.0 s');
});

test('Cancel during the import stops it; the recordings converted by then are placed', async ({
  page,
}) => {
  await scriptedSlide(page);
  await addRecordings(page, {
    'S01_01_en.wav': testClip(2, 'tone'),
    'S01_02_en.wav': testClip(1.5),
  });
  // The pretend conversions (stage Z) wait until the test finishes them, so nothing races a clock.
  type Converting = { haouaTest: { conversionMs: number; finishConversions(): void } };
  await page.evaluate(() => {
    (window as unknown as Converting).haouaTest.conversionMs = 600_000;
  });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import audio' });
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await expect(dialog.locator('[data-media-progress]')).toContainText('(1 of 2)');
  await page.evaluate(() => (window as unknown as Converting).haouaTest.finishConversions());
  await expect(dialog.locator('[data-media-progress]')).toContainText('(2 of 2)');
  await dialog.getByRole('button', { name: 'Cancel converting S01_02_en.wav' }).click();
  await expect(dialog.getByRole('status')).toContainText('1 recordings placed');
  await expect(dialog.getByRole('status')).toContainText(
    'Cancelled. The recordings converted by then were placed.',
  );
});

test('without Windows’ media encoders the recordings still go in, and the author is told what to install', async ({
  page,
}) => {
  await scriptedSlide(page);
  await addRecordings(page, {
    'S01_01_en.wav': testClip(2, 'tone'),
    'S01_02_en.mp3': testClip(1.5),
  });
  // Windows N without the Media Feature Pack.
  await page.evaluate(() => {
    (window as unknown as { haouaTest: { encodersMissing: boolean } }).haouaTest.encodersMissing =
      true;
  });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import audio' });
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('2 recordings placed');
  await expect(dialog.getByRole('alert')).toContainText('Media Feature Pack');
  await expect(dialog.getByRole('alert')).toContainText('Settings › System › Optional features');
  await dialog.getByRole('button', { name: 'Close' }).first().click();
  await expect(timeline(page).getByText('S01_01_en.wav')).toBeVisible();

  // Marked, so Publish warns about them (decision 58)…
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(publish.locator('[data-issues="warning"]')).toContainText(
    '“S01_01_en.wav” went in as it came',
  );
  await page.keyboard.press('Escape');

  // …and converted when the project is opened on a PC that has the encoders.
  await page.evaluate(() => {
    (window as unknown as { haouaTest: { encodersMissing: boolean } }).haouaTest.encodersMissing =
      false;
  });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Close project' }).click();
  await page
    .getByRole('button', { name: /^Phishing basics/ })
    .first()
    .click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Converted 2 recordings' }),
  ).toBeVisible();
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await expect(timeline(page).getByText('S01_01_en.m4a')).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(publish).not.toContainText('went in as it came');
});
