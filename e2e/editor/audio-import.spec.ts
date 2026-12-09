import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Importing the audio we already have (stage AF, ADR 0046): files named loosely by slide and
// language, checked in a review table, placed one after another, replaced by hand and imported
// again. Synthetic names; the recordings are generated tones of known lengths, never speech.

interface Paragraph {
  type: 'paragraph';
  runs: Array<{ text: string }>;
}
type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const SCRIPT = `${PROJECTS}\\Desk script.docx`;
const FOLDER = 'C:\\Users\\Author\\Documents\\Desk audio';
const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline' });

async function course(page: Page) {
  await openEditor(page, { firstLaunch: true });
  const rows = [
    [[p('Slide 1: Lock it')], [p('الشريحة 1: اقفلها')]],
    [[p('Lock your screen when you leave.')], [p('اقفل شاشتك عند المغادرة.')]],
    [[p('Slide 2: Clear desk')], [p('الشريحة 2: مكتب نظيف')]],
    [[p('Put papers away at night.')], [p('ضع الأوراق جانباً ليلاً.')]],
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
    .getByRole('button', { name: /^Import 2 slides/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Script imported' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
}

async function addFiles(page: Page, files: Record<string, ReturnType<typeof testClip>>) {
  for (const [name, bytes] of Object.entries(files)) {
    await page.evaluate(
      ({ path, base64 }) => (window as unknown as TestWindow).haouaTest.addFile(path, base64),
      { path: `${FOLDER}\\${name}`, base64: bytes.toString('base64') },
    );
  }
}

async function openImport(page: Page) {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FOLDER);
  await page.getByRole('menuitem', { name: 'Import audio…' }).click();
  return page.getByRole('dialog', { name: 'Import audio' });
}

test('loosely named files: reviewed, assigned, placed in order, replaced and imported again', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await course(page);
  await addFiles(page, {
    'Slide 1 - ENG - voice 2.wav': testClip(1, 'tone'),
    'slide1 eng voice 1.wav': testClip(2),
    'SLIDE 2_ARB.wav': testClip(2, 'tone'),
    'opening - eng.wav': testClip(1),
  });
  const dialog = await openImport(page);
  const row = (name: string) => dialog.locator(`[data-audio-row="${name}"]`);
  // Read from the names: slide, language and order, numbered files first.
  await expect(
    row('slide1 eng voice 1.wav').getByLabel('Place of slide1 eng voice 1.wav on its slide'),
  ).toHaveValue('1');
  await expect(row('Slide 1 - ENG - voice 2.wav').getByLabel(/^Place of/)).toHaveValue('2');
  await expect(row('SLIDE 2_ARB.wav').getByLabel(/^Language of/)).toHaveValue('ar');
  // One it couldn't match, to assign; and slides with audio in one language only.
  await expect(dialog).toContainText('Files to assign (1)');
  await expect(dialog).toContainText('Audio in only one language');
  await row('opening - eng.wav')
    .getByLabel('Slide for opening - eng.wav')
    .selectOption({ label: '3. Clear desk (Slide 2)' });
  await dialog.getByRole('button', { name: 'Place 4 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('4 recordings placed');
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // Slide 1, English: one after the other, in the order shown.
  await page.getByRole('option', { name: /Lock it/ }).click();
  const first = timeline(page).getByRole('slider', { name: 'Recording “slide1 eng voice 1.m4a”' });
  const second = timeline(page).getByRole('slider', {
    name: 'Recording “Slide 1 - ENG - voice 2.m4a”',
  });
  await expect(first).toHaveAttribute('aria-valuetext', 'From 0.0 s to 2.0 s');
  await expect(second).toHaveAttribute('aria-valuetext', 'From 2.0 s to 3.0 s');

  // Replace audio… keeps the timing: the one after it moves by the difference, and Haoua says so.
  await addFiles(page, { 'retake.wav': testClip(3) });
  await answerDialogs(page, `${FOLDER}\\retake.wav`);
  await first.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Replace audio…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Replaced “retake.m4a”' })).toContainText(
    '1.0 s longer',
  );
  await expect(second).toHaveAttribute('aria-valuetext', 'From 3.0 s to 4.0 s');

  // A file dropped from Explorer onto a recording replaces its audio too.
  await addFiles(page, { 'pickup.wav': testClip(1.5) });
  const box = await second.boundingBox();
  if (!box) throw new Error('recording not visible');
  await page.evaluate(
    ({ path, at }) => (window as unknown as TestWindow).haouaTest.dropFiles([path], at),
    { path: `${FOLDER}\\pickup.wav`, at: { x: box.x + box.width / 2, y: box.y + box.height / 2 } },
  );
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “pickup.m4a”' }),
  ).toHaveAttribute('aria-valuetext', 'From 3.0 s to 4.5 s');

  // Its captions can be edited: the slide's one sentence is in the first recording.
  const retake = timeline(page).getByRole('slider', { name: 'Recording “retake.m4a”' });
  await retake.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit captions…' }).click();
  const captions = page.getByRole('dialog', { name: 'Captions of “retake.m4a”' });
  await expect(captions.getByLabel('Caption 1’s words, one or two rows')).toHaveValue(
    'Lock your screen when you leave.',
  );
  await captions.getByRole('button', { name: 'Cancel' }).click();

  // Importing again: only the changed file is offered, and the corrected match is remembered.
  await addFiles(page, { 'SLIDE 2_ARB.wav': testClip(2.5, 'tone') });
  const again = await openImport(page);
  const rowAgain = (name: string) => again.locator(`[data-audio-row="${name}"]`);
  await expect(rowAgain('SLIDE 2_ARB.wav')).toContainText('Changed since it was imported');
  await expect(rowAgain('slide1 eng voice 1.wav')).toContainText('Unchanged');
  await expect(rowAgain('opening - eng.wav')).toContainText('Unchanged');
  await again.getByRole('button', { name: 'Place 1 file' }).click();
  await expect(again.getByRole('status')).toContainText('1 replaced');
});

test('a reveal’s own recording goes to its layer, and next time it goes there by itself', async ({
  page,
}) => {
  await course(page);
  // Slide 2 has a reveal layer.
  await page.getByRole('option', { name: /Clear desk/ }).click();
  await page.getByRole('button', { name: 'New layer' }).click();
  await addFiles(page, {
    'Slide 2 - ENG.wav': testClip(2),
    'Slide 2 - ENG - why.wav': testClip(1, 'tone'),
  });
  const dialog = await openImport(page);
  const why = dialog.locator('[data-audio-row="Slide 2 - ENG - why.wav"]');
  await why
    .getByLabel('Where Slide 2 - ENG - why.wav plays on its slide')
    .selectOption({ label: 'The layer “Layer 1”' });
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('2 recordings placed');
  await dialog.getByRole('button', { name: 'Close' }).first().click();
  // On the layer's own timeline.
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option', { name: /Layer 1/ })
    .click();
  await expect(
    page.getByRole('region', { name: 'Timeline' }).getByRole('slider', {
      name: 'Recording “Slide 2 - ENG - why.m4a”',
    }),
  ).toHaveAttribute('aria-valuetext', 'From 0.0 s to 1.0 s');
  // The Arabic file of the same name follows it there.
  await addFiles(page, { 'slide 2 - arb - why.wav': testClip(1) });
  const again = await openImport(page);
  const arabic = again.locator('[data-audio-row="slide 2 - arb - why.wav"]');
  await expect(arabic.getByLabel(/^Where slide 2 - arb - why\.wav plays/)).toHaveValue(/.+/);
  await expect(arabic).toContainText('As you set it last time');
});
