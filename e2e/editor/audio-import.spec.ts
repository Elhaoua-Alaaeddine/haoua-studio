import { expect, type Page, test } from '@playwright/test';
import { spokenClip, testClip } from '../test-clips';
import { answerDialogs, openEditor, PROJECTS, projectMenu, type TestWindow } from './helpers';

// Importing the audio we already have (stage AF, ADR 0046): files named loosely by slide and
// language, checked in a review table, placed one after another, replaced by hand and imported
// again. Synthetic names; the recordings are generated tones of known lengths, never speech.

interface Paragraph {
  type: 'paragraph';
  runs: Array<{ text: string }>;
}
type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string) => ({ type: 'paragraph', runs: [{ text, bold: true }] });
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
    .getByRole('dialog', { name: 'Import script' })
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
  await answerDialogs(page, FOLDER);
  await projectMenu(page, 'Import audio…');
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
    row('slide1 eng voice 1.wav').getByLabel('Place of slide1 eng voice 1.wav on its slide', {
      exact: true,
    }),
  ).toHaveValue('1');
  await expect(row('Slide 1 - ENG - voice 2.wav').getByLabel(/^Place of/)).toHaveValue('2');
  await expect(row('SLIDE 2_ARB.wav').getByLabel(/^Language of/)).toHaveValue('ar');
  // One it couldn't match, to assign; and slides with audio in one language only.
  await expect(dialog).toContainText('Files to assign (1)');
  await expect(dialog).toContainText('One language only');
  await row('opening - eng.wav')
    .getByLabel('Slide for opening - eng.wav', { exact: true })
    .selectOption({ label: '3. Clear desk (Slide 2)' });
  await dialog.getByRole('button', { name: 'Place 4 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('4 placed');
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
  await second.scrollIntoViewIfNeeded();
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
  await expect(
    captions.getByLabel('Caption 1’s words, one or two rows', { exact: true }),
  ).toHaveValue('Lock your screen when you leave.');
  await captions.getByRole('button', { name: 'Cancel' }).click();

  // Importing again: only the changed file is offered, and the corrected match is remembered.
  await addFiles(page, { 'SLIDE 2_ARB.wav': testClip(2.5, 'tone') });
  const again = await openImport(page);
  const rowAgain = (name: string) => again.locator(`[data-audio-row="${name}"]`);
  await expect(rowAgain('SLIDE 2_ARB.wav')).toContainText('Changed: replaces its recording');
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
    .getByLabel('Where Slide 2 - ENG - why.wav plays on its slide', { exact: true })
    .selectOption({ label: 'The layer “Layer 1”' });
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('2 placed');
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
  await expect(arabic).toContainText('As last time');
});

test('a file left out of the import stays out next time, until it is brought back', async ({
  page,
}) => {
  await course(page);
  await addFiles(page, {
    'Slide 1 - ENG.wav': testClip(1),
    'Slide 1 - ENG - old take.wav': testClip(1, 'tone'),
    'mystery.wav': testClip(1),
  });
  const dialog = await openImport(page);
  // An × on every row, also on a file still to assign (Session 3).
  await dialog
    .getByRole('button', { name: 'Leave Slide 1 - ENG - old take.wav out of the import' })
    .click();
  await dialog.getByRole('button', { name: 'Leave mystery.wav out of the import' }).click();
  await expect(dialog.locator('[data-audio-row="mystery.wav"]')).toHaveCount(0);
  await expect(dialog).not.toContainText('Files to assign');
  await dialog.getByRole('button', { name: 'Place 1 file' }).click();
  await expect(dialog.getByRole('status')).toContainText('1 placed');
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // Next time they aren't offered; Show removed lists them, and one comes back.
  const again = await openImport(page);
  await expect(again.locator('[data-audio-row="Slide 1 - ENG - old take.wav"]')).toHaveCount(0);
  await expect(again.locator('[data-audio-row="Slide 1 - ENG.wav"]')).toContainText('Unchanged');
  await again.getByLabel('Show removed (2)', { exact: true }).check();
  await again.getByRole('button', { name: 'Bring back mystery.wav' }).click();
  await expect(again).toContainText('Files to assign (1)');
  // Nothing to place: Save remembers it.
  await again.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'these files won’t be offered again' }),
  ).toBeVisible();

  const third = await openImport(page);
  await expect(third.locator('[data-audio-row="mystery.wav"]')).toBeVisible();
  await expect(third.locator('[data-audio-row="Slide 1 - ENG - old take.wav"]')).toHaveCount(0);
  await expect(third.getByLabel('Show removed (1)', { exact: true })).toBeVisible();
});

test('an older version of a file is removed for the newer, and can be brought back (Session 3 on 0.8.6)', async ({
  page,
}) => {
  await course(page);
  await addFiles(page, {
    'Slide 1 - ARB.wav': testClip(1, 'tone'),
    'Slide 1 - ARB - v2.wav': testClip(1.5, 'tone'),
  });
  const dialog = await openImport(page);
  await expect(dialog.locator('[data-audio-row="Slide 1 - ARB.wav"]')).toHaveCount(0);
  await expect(dialog.locator('[data-audio-row="Slide 1 - ARB - v2.wav"]')).toBeVisible();
  await dialog.getByLabel('Show removed (1)', { exact: true }).check();
  await expect(dialog.locator('[data-audio-removed="Slide 1 - ARB.wav"]')).toContainText(
    'Replaced by Slide 1 - ARB - v2.wav',
  );
  await dialog.getByRole('button', { name: 'Bring back Slide 1 - ARB.wav' }).click();
  await expect(dialog.locator('[data-audio-row="Slide 1 - ARB.wav"]')).toBeVisible();
  await dialog.getByRole('button', { name: 'Place 2 files' }).click();
  await expect(dialog.getByRole('status')).toContainText('2 placed');
});

test('Add audio… puts a file at the playhead, in the language shown; a sound dropped on the timeline too', async ({
  page,
}) => {
  await course(page);
  await page.getByRole('option', { name: /Lock it/ }).click();
  // Editing in Arabic, the playhead at about 2 s.
  await page.keyboard.press('F8');
  const tick = await timeline(page).locator('span', { hasText: /^2$/ }).first().boundingBox();
  if (!tick) throw new Error('ruler not visible');
  await page.mouse.click(tick.x + 1, tick.y + 2);
  const position = (await timeline(page).getByRole('status').first().textContent()) ?? '';
  const start = Number(position.split(' s of')[0]);
  expect(start).toBeGreaterThan(1.5);

  // No matching, no checks: the file goes where it's asked.
  await addFiles(page, { 'extra take.wav': testClip(1) });
  await answerDialogs(page, `${FOLDER}\\extra take.wav`);
  await timeline(page).getByRole('button', { name: 'Add audio…' }).click();
  const added = timeline(page).getByRole('slider', { name: 'Recording “extra take.m4a”' });
  await expect(added).toHaveAttribute(
    'aria-valuetext',
    `From ${start.toFixed(1)} s to ${(start + 1).toFixed(1)} s`,
  );
  await expect(
    page.getByRole('status').filter({ hasText: 'Added “extra take.m4a”' }),
  ).toContainText('in Arabic');
  await page.keyboard.press('F8');
  await expect(added).toHaveCount(0);

  // Dropped from Explorer on the timeline, away from any recording: in English, at the playhead.
  await addFiles(page, { 'dropped.wav': testClip(2) });
  const title = await timeline(page).getByRole('heading').boundingBox();
  if (!title) throw new Error('timeline not visible');
  await page.evaluate(
    ({ path, at }) => (window as unknown as TestWindow).haouaTest.dropFiles([path], at),
    { path: `${FOLDER}\\dropped.wav`, at: { x: title.x + 10, y: title.y + title.height / 2 } },
  );
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “dropped.m4a”' }),
  ).toHaveAttribute('aria-valuetext', `From ${start.toFixed(1)} s to ${(start + 2).toFixed(1)} s`);
  // Not taken for a picture on the stage.
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('marks snap to the pauses; a recording is cut, moved to a reveal, joined and replaced (Session 3 on 0.8.6)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  const rows = [
    [[p('Slide 1: Three habits')], [p('الشريحة 1: ثلاث عادات')]],
    [
      [
        p('Lock it\nLock your screen when you go.'),
        p('Passwords\nUse a long, strong password.'),
        p('Report\nReport anything that looks odd.'),
      ],
      [
        bold('اقفلها'),
        p('اقفل شاشتك عند المغادرة.'),
        bold('كلمات المرور'),
        p('استخدم كلمة مرور طويلة وقوية.'),
        bold('أبلغ'),
        p('أبلغ عن أي شيء يبدو غريباً.'),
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
    .getByRole('dialog', { name: 'Import script' })
    .getByRole('button', { name: 'Import 1 slide' })
    .click();
  await page
    .getByRole('dialog', { name: 'Script imported' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  await page.getByRole('option', { name: /Three habits/ }).click();
  await page.getByRole('button', { name: 'New layer' }).click();
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option')
    .last()
    .click();

  // One file for the slide: speech 1.5 s, a pause, speech 1.5 s, a pause, speech 1.5 s.
  await addFiles(page, { 'Slide 1 - ENG.wav': spokenClip([1500, 600, 1500, 600, 1500]) });
  const dialog = await openImport(page);
  await dialog.getByRole('button', { name: 'Place 1 file' }).click();
  await expect(dialog.locator('[data-audio-snapped]')).toContainText(
    '2 of 2 script parts start at a pause',
  );
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  const recording = (name: string) =>
    timeline(page).getByRole('slider', { name: `Recording “${name}”` });
  const whole = recording('Slide 1 - ENG.m4a');
  // The marks sit in the middle of the pauses, 1.8 s and 3.9 s.
  await expect(whole.getByRole('slider')).toHaveCount(2);
  await expect(whole.getByRole('slider').first()).toHaveAttribute('aria-valuenow', '1800');
  await expect(whole.getByRole('slider').last()).toHaveAttribute('aria-valuenow', '3900');

  // Split at pauses: the two cut points offered, then three parts.
  await whole.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Split at pauses…' }).click();
  const split = page.getByRole('dialog', { name: 'Split “Slide 1 - ENG.m4a” at pauses' });
  await expect(split.getByRole('checkbox')).toHaveCount(2);
  await expect(split).toContainText('At 1.8 s, before “Passwords');
  await split.getByRole('button', { name: 'Split into 3 parts' }).click();
  const part = (n: number, of: number) => recording(`Slide 1 - ENG.m4a, part ${n} of ${of}`);
  await expect(part(2, 3)).toHaveAttribute('aria-valuetext', 'From 1.8 s to 3.9 s');

  // The second part to the reveal: it plays there from its start.
  await part(2, 3).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to layer…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(part(2, 3)).toHaveCount(0);
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option', { name: /Layer 1/ })
    .click();
  await expect(part(2, 3)).toHaveAttribute('aria-valuetext', 'From 0.0 s to 2.1 s');
  // One undo puts it back.
  await page.keyboard.press('Control+z');
  await expect(part(2, 3)).toHaveCount(0);
  await page
    .getByRole('listbox', { name: 'Layers of this slide, top first' })
    .getByRole('option')
    .last()
    .click();
  await expect(part(2, 3)).toHaveAttribute('aria-valuetext', 'From 1.8 s to 3.9 s');

  // Join the first two again.
  await part(1, 3).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Join with next' }).click();
  await expect(part(1, 2)).toHaveAttribute('aria-valuetext', 'From 0.0 s to 3.9 s');

  // The menu shows the keys; S splits the selected recording at the playhead (Session 3 on
  // 0.8.7), no pause being close to 1 s, and one undo puts it back.
  await part(1, 2).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: /Split at playhead/ })).toContainText(
    'S / Ctrl+B',
  );
  await page.keyboard.press('Escape');
  await part(1, 2).click();
  const tick = await timeline(page).locator('span', { hasText: /^1$/ }).first().boundingBox();
  if (!tick) throw new Error('ruler not visible');
  await page.mouse.click(tick.x + 1, tick.y + 2);
  await page.keyboard.press('s');
  await expect(part(1, 3)).toHaveAttribute('aria-valuetext', /^From 0\.0 s to 1\.\d s$/);
  await page.keyboard.press('Control+z');
  await expect(part(1, 2)).toHaveAttribute('aria-valuetext', 'From 0.0 s to 3.9 s');
  // Ctrl+B does the same.
  await part(1, 2).focus();
  await page.keyboard.press('Control+b');
  await expect(part(1, 3)).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(part(1, 2)).toBeVisible();

  // A new take, a little slower: the cut moves to its pause, and Haoua says so.
  await addFiles(page, { 'take 2.wav': spokenClip([1600, 600, 1700, 600, 1500]) });
  await answerDialogs(page, `${FOLDER}\\take 2.wav`);
  await part(1, 2).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Replace audio…' }).click();
  // Every cut found a pause: it asks to check none.
  await expect(
    page.getByRole('status').filter({ hasText: 'Its parts were cut at the same places.' }),
  ).not.toContainText('Check where');
  await expect(recording('take 2.m4a, part 1 of 2')).toHaveAttribute(
    'aria-valuetext',
    'From 0.0 s to 4.2 s',
  );
});

test('S splits only the recording shown under the playhead, and types normally in text boxes (Session 3 on 0.8.7)', async ({
  page,
}) => {
  await course(page);
  await page.getByRole('option', { name: /Lock it/ }).click();
  const add = async (name: string) => {
    await addFiles(page, { [name]: testClip(2, 'tone') });
    await answerDialogs(page, `${FOLDER}\\${name}`);
    await timeline(page).getByRole('button', { name: 'Add audio…' }).click();
    await expect(
      timeline(page).getByRole('slider', { name: `Recording “${name.replace('.wav', '.m4a')}”` }),
    ).toBeVisible();
  };
  const playheadAt = async (second: string) => {
    const tick = await timeline(page)
      .locator('span', { hasText: new RegExp(`^${second}$`) })
      .first()
      .boundingBox();
    if (!tick) throw new Error('ruler not visible');
    await page.mouse.click(tick.x + 1, tick.y + 2);
  };
  // One recording in English and one in Arabic, at the same time; nothing selected.
  await add('english.wav');
  await page.keyboard.press('F8');
  await add('arabic.wav');
  await page.keyboard.press('F8');
  await playheadAt('1');
  await page.keyboard.press('s');
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “english.m4a, part 1 of 2”' }),
  ).toBeVisible();
  await page.keyboard.press('F8');
  await expect(
    timeline(page).getByRole('slider', { name: 'Recording “arabic.m4a”' }),
  ).toBeVisible();
  await page.keyboard.press('F8');
  await page.keyboard.press('Control+z');

  // Two English recordings under the playhead: nothing is split, and Haoua asks which.
  await playheadAt('0');
  await add('second.wav');
  await playheadAt('1');
  await page.keyboard.press('s');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Click the recording you want to split' }),
  ).toBeVisible();
  await expect(timeline(page).getByRole('slider', { name: /part 1 of/ })).toHaveCount(0);

  // In a text box inside the timeline, S is a letter: a cue point named "sales".
  await timeline(page).getByRole('button', { name: 'Cue point' }).click();
  const cueName = timeline(page).getByLabel('Cue point’s name', { exact: true });
  await cueName.fill('');
  await cueName.pressSequentially('sales');
  await cueName.press('Enter');
  await expect(timeline(page).getByRole('slider', { name: /sales/ })).toBeVisible();
  // And renaming a layer beside it.
  await page.getByRole('button', { name: 'New layer' }).click();
  await page.keyboard.press('F2');
  const layerName = page.getByRole('textbox').last();
  await layerName.fill('');
  await layerName.pressSequentially('steps');
  await layerName.press('Enter');
  await expect(
    page.getByRole('listbox', { name: 'Layers of this slide, top first' }),
  ).toContainText('steps');
  await expect(page.getByRole('slider', { name: /part 1 of/ })).toHaveCount(0);
});

test('a click on the ruler, an empty track or a recording gives the timeline the keys, so S splits straight after (before 0.8.8)', async ({
  page,
}) => {
  await course(page);
  await page.getByRole('option', { name: /Lock it/ }).click();
  await addFiles(page, { 'english.wav': testClip(2, 'tone') });
  await answerDialogs(page, `${FOLDER}\\english.wav`);
  await timeline(page).getByRole('button', { name: 'Add audio…' }).click();
  const whole = timeline(page).getByRole('slider', { name: 'Recording “english.m4a”' });
  const cut = timeline(page).getByRole('slider', { name: 'Recording “english.m4a, part 1 of 2”' });
  await expect(whole).toBeVisible();
  // The keyboard starts in a text box outside the timeline, which must not get the S.
  const title = page
    .getByRole('complementary', { name: 'Properties' })
    .getByLabel('Title in English', { exact: true });
  const before = await title.inputValue();
  const typeInTitle = async () => {
    await title.click();
    await expect(title).toBeFocused();
  };

  // The ruler, with nothing selected: the recording under the playhead is split.
  await typeInTitle();
  const tick = await timeline(page).locator('span', { hasText: /^1$/ }).first().boundingBox();
  if (!tick) throw new Error('ruler not visible');
  await page.mouse.click(tick.x + 1, tick.y + 2);
  await page.keyboard.press('s');
  await expect(cut).toHaveAttribute('aria-valuetext', /^From 0\.0 s to 1\.\d s$/);
  await expect(title).toHaveValue(before);
  await page.keyboard.press('Control+z');
  await expect(whole).toBeVisible();

  // An empty part of the recordings' track, then Ctrl+B.
  await typeInTitle();
  const bar = await whole.boundingBox();
  if (!bar) throw new Error('recording not visible');
  await page.mouse.click(bar.x + bar.width + 3, bar.y + bar.height / 2);
  await page.keyboard.press('Control+b');
  await expect(cut).toBeVisible();
  await expect(title).toHaveValue(before);
  await page.keyboard.press('Control+z');
  await expect(whole).toBeVisible();

  // The recording itself.
  await typeInTitle();
  await whole.click();
  await page.keyboard.press('s');
  await expect(cut).toBeVisible();
  await expect(title).toHaveValue(before);
});
