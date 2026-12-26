import { expect, type Page, test } from '@playwright/test';
import { TEST_VIDEO_BASE64 } from '../test-video';
import {
  answerDialogs,
  insert,
  openEditor,
  PROJECTS,
  projectMenu,
  type TestWindow,
} from './helpers';

// Added languages (ADR 0053, stage AO, 22 Dec 2026): Urdu added from the list of common
// languages in Course settings › Languages, edited in the Arabic layout with its
// own words only, given a font file, and removed again in one undo step. Synthetic words only.

const settings = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });
const menu = (page: Page) => page.getByRole('button', { name: /: editing / });
/** Edits in another language from the menu, once any menu before has closed. */
async function editIn(page: Page, name: RegExp) {
  await expect(page.getByRole('menu')).toHaveCount(0);
  await menu(page).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}
const adding = (page: Page) => settings(page).getByRole('region', { name: 'Add language' });

/** `font`: the font to choose, '' for the course font; else the one it starts with. */
async function addUrdu(page: Page, font?: string) {
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await adding(page).getByLabel('Find a language', { exact: true }).fill('urd');
  await adding(page)
    .getByRole('button', { name: /^Urdu اردو/ })
    .click();
  // The list filled everything in, and all of it can still be changed.
  await expect(adding(page).getByRole('textbox', { name: 'Code' })).toHaveValue('ur');
  await expect(adding(page).getByRole('textbox', { name: 'Learner name' })).toHaveValue('اردو');
  await expect(adding(page).getByRole('combobox', { name: 'Direction' })).toHaveValue('rtl');
  await expect(adding(page).getByRole('textbox', { name: 'File word' })).toHaveValue('URD');
  await expect(adding(page).getByRole('combobox', { name: 'Player labels' })).toHaveValue('en');
  // Stage AP: Urdu starts in Noto Nastaliq Urdu, with Noto Sans Arabic its plain choice.
  const fontSelect = adding(page).getByLabel('Font', { exact: true });
  await expect(fontSelect).toHaveValue('Noto Nastaliq Urdu');
  // Stage AQ: the font menu, the course font for its layout first, then the course's fonts
  // with Urdu's own leading, then this computer's (ADR 0060).
  await expect(fontSelect.locator('option').first()).toHaveText('Course font: Tajawal');
  await expect(
    fontSelect.locator('optgroup[label="Course fonts"] option').filter({ hasText: /^Noto/ }),
  ).toHaveText(['Noto Nastaliq Urdu (Nastaliq)', 'Noto Sans Arabic (plain)']);
  await expect(fontSelect.locator('optgroup[label="Course fonts"] option').first()).toHaveText(
    'Noto Nastaliq Urdu (Nastaliq)',
  );
  if (font !== undefined) await fontSelect.selectOption(font);
  await adding(page).getByRole('button', { name: 'Add language' }).click();
  await expect(settings(page).locator('[data-course-language="ur"]')).toContainText('ur');
  await page.keyboard.press('Escape');
}

test('a language is added from the list, edited in its layout with its own words, and removed', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addUrdu(page);

  // Being edited now: the menu says so, and F8 goes through every language.
  await expect(menu(page)).toHaveAccessibleName(/editing Urdu$/);
  await expect(menu(page)).toHaveText(/UR/);
  await page.keyboard.press('F8');
  await expect(menu(page)).toHaveAccessibleName(/editing English$/);
  await page.keyboard.press('Shift+F8');
  await expect(menu(page)).toHaveAccessibleName(/editing Urdu$/);

  // The language choice slide has a button for it, with its name for learners.
  const drawn = (text: string) =>
    page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });
  await page.getByRole('option', { name: /^Slide 1:/ }).click();
  await expect(drawn('اردو')).toHaveCount(1);
  // Each button names its language in that language's fonts first, whichever language is shown
  // (user, 23 Dec 2026), then the package's others (ADR 0056); the title's lines in every
  // language's fonts, the shown one's first.
  const fontOf = (text: string) => drawn(text).locator('.haoua-text-content');
  // In Urdu too the English and Arabic buttons name their languages for learners, with no Urdu
  // words of their own (ADR 0057), and nothing on them counts as missing: adding a language
  // asks for no words on its buttons.
  await expect(fontOf('اردو')).toHaveCSS('font-family', /^"Noto Nastaliq Urdu", Tajawal,/);
  await expect(drawn('English')).toHaveCount(1);
  await expect(drawn('العربية')).toHaveCount(1);
  await expect(fontOf('English')).toHaveAttribute('lang', 'en');
  await expect(fontOf('العربية')).toHaveAttribute('lang', 'ar');
  // Its language's font first, then the package's others, in the order of the view's languages.
  await expect(fontOf('العربية')).toHaveCSS(
    'font-family',
    /^Tajawal, (?=.*Raleway)(?=.*"Noto Nastaliq Urdu")/,
  );
  await expect(fontOf('English')).toHaveCSS(
    'font-family',
    /^Raleway, (?=.*Tajawal)(?=.*"Noto Nastaliq Urdu")/,
  );
  // Only the title, which learners read in Urdu too, still needs Urdu words: a line of its own
  // (ADR 0059). Until it has one, the English and Arabic lines show, each in its own fonts.
  await expect(page.locator('[data-gap-summary]')).toHaveText('Needs Urdu: Title');
  const slide1 = page.getByRole('option', { name: /^Slide 1:/ });
  await expect(slide1.locator('[data-needs="ur"]')).toHaveText('UR');
  const titleLines = drawn('Choose your language').locator('.haoua-language-line');
  const linesOf = () =>
    titleLines.evaluateAll((lines: HTMLElement[]) =>
      lines.map((line) => [
        line.lang,
        line.textContent,
        getComputedStyle(line).fontFamily.split(',')[0]?.replace(/"/g, ''),
      ]),
    );
  const twoLines = [
    ['en', 'Choose your language', 'Raleway'],
    ['ar', 'اختر لغتك', 'Tajawal'],
  ];
  await expect.poll(linesOf).toEqual(twoLines);
  for (const shown of [/^Arabic/, /^English/]) {
    await editIn(page, shown);
    await expect(fontOf('اردو')).toHaveCSS('font-family', /^"Noto Nastaliq Urdu", Tajawal,/);
    await expect(fontOf('اردو')).toHaveAttribute('lang', 'ur');
    await expect(fontOf('العربية')).toHaveCSS(
      'font-family',
      /^Tajawal, Raleway, "Noto Nastaliq Urdu",/,
    );
    await expect(fontOf('English')).toHaveCSS(
      'font-family',
      /^Raleway, Tajawal, "Noto Nastaliq Urdu",/,
    );
  }
  // The title shows the same two lines in English and Arabic, as before.
  await expect.poll(linesOf).toEqual(twoLines);
  // The Nastaliq face is there to draw it, not a fallback's.
  expect(
    await page.evaluate(async () =>
      (await document.fonts.load('24px "Noto Nastaliq Urdu"', 'اردو')).map((face) => face.family),
    ),
  ).toContain('Noto Nastaliq Urdu');
  await editIn(page, /^Urdu/);
  // Its Urdu line, typed on the stage, starts empty; then every language shows all three.
  {
    const stage = page.getByRole('application', { name: /^Stage:/ });
    const at = await stage.boundingBox();
    if (!at) throw new Error('stage not visible');
    const scale = at.width / 1280;
    await page.mouse.dblclick(at.x + 640 * scale, at.y + 260 * scale);
    await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
    await expect(page.locator('[data-text-editor] .ProseMirror')).toHaveText('');
    await page.keyboard.insertText('اپنی زبان منتخب کریں');
    await page.keyboard.press('Escape');
  }
  const threeLines = [...twoLines, ['ur', 'اپنی زبان منتخب کریں', 'Noto Nastaliq Urdu']];
  await expect.poll(linesOf).toEqual(threeLines);
  await expect(slide1.locator('[data-needs="ur"]')).toHaveCount(0);
  await expect(page.locator('[data-gap-summary]')).toHaveCount(0);
  await editIn(page, /^English/);
  await expect.poll(linesOf).toEqual(threeLines);
  await editIn(page, /^Urdu/);

  // On slide 2 the Arabic layout shows no Arabic words: Urdu has none of its own yet.
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await expect(drawn('اكتشف')).toHaveCount(0);
  // Stage AP: the slide list and the stage say Urdu still needs words, as Publish's check does.
  const slide2 = page.getByRole('option', { name: /^Slide 2:/ });
  await expect(slide2.locator('[data-needs="ur"]')).toHaveText('UR');
  await expect(slide2).toHaveAccessibleName(/needs Urdu/);
  await expect(slide2.locator('[data-needs="ar"]')).toHaveCount(0);
  await expect(page.locator('[data-gap-summary]')).toContainText('Needs Urdu:');
  const stage = page.getByRole('application', { name: /^Stage:/ });
  const at = await stage.boundingBox();
  if (!at) throw new Error('stage not visible');
  const scale = at.width / 1280;
  // The layout is Arabic's: the title where Arabic has it.
  await page.mouse.dblclick(at.x + 300 * scale, at.y + 100 * scale);
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await expect(page.locator('[data-text-editor] .ProseMirror')).toHaveText('');
  await page.keyboard.insertText('اردو الفاظ');
  await page.keyboard.press('Escape');
  await expect(drawn('اردو الفاظ')).toHaveCount(1);
  // Drawn in Nastaliq, Tajawal after it for anything Nastaliq lacks, with taller lines.
  const urduText = drawn('اردو الفاظ').locator('.haoua-text-content');
  await expect(urduText).toHaveCSS('font-family', /^"Noto Nastaliq Urdu", Tajawal/);
  await expect(urduText).toHaveCSS('line-height', /px$/);
  const lineHeight = await urduText.evaluate(
    (element) =>
      parseFloat(getComputedStyle(element).lineHeight) /
      parseFloat(getComputedStyle(element).fontSize),
  );
  expect(lineHeight).toBeCloseTo(2.4, 1);
  // The plain choice draws it in Noto Sans Arabic, with the usual lines.
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await settings(page)
    .locator('[data-course-language="ur"]')
    .getByLabel('Font', { exact: true })
    .selectOption('Noto Sans Arabic');
  await page.keyboard.press('Escape');
  await expect(urduText).toHaveCSS('font-family', /^"Noto Sans Arabic", Tajawal/);
  // Arabic itself is unchanged.
  await editIn(page, /^Arabic/);
  await expect(drawn('اردو الفاظ')).toHaveCount(0);
  await expect(drawn('اكتشف')).toHaveCount(1);

  // Compare shows Urdu beside Arabic.
  await editIn(page, /^Urdu/);
  await page.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByLabel('Compare with', { exact: true })).toHaveValue('en');
  await page.getByLabel('Compare with', { exact: true }).selectOption({ label: 'Arabic' });
  await page.getByRole('button', { name: 'Compare' }).click();

  // Removed with its words and button, and back again with one undo.
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await settings(page).getByRole('button', { name: 'Remove Urdu' }).click();
  await expect(settings(page).locator('[data-course-language="ur"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveAccessibleName(/editing (English|Arabic)$/);
  await page.keyboard.press('Control+z');
  await page.getByRole('option', { name: /^Slide 1:/ }).click();
  await editIn(page, /^Urdu/);
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await expect(drawn('اردو الفاظ')).toHaveCount(1);
});

test('a language typed in by hand is checked, and another can be based on it', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await adding(page).getByRole('button', { name: 'Custom…' }).click();
  await adding(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Saudi Arabic');
  await adding(page).getByRole('textbox', { name: 'Code' }).fill('ar-SA');
  await expect(adding(page).getByRole('combobox', { name: 'Based on' })).toHaveValue('ar');
  await adding(page).getByRole('combobox', { name: 'Based on' }).selectOption('');
  await adding(page).getByRole('button', { name: 'Add language' }).click();
  // Regional Arabic is based on Arabic, filled in from the code; without it, it's refused.
  const basedOn = adding(page).getByRole('combobox', { name: 'Based on' });
  await expect(basedOn).toHaveValue('');
  await expect(adding(page).getByRole('alert')).toContainText('Choose what it’s based on');
  await adding(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Pashto');
  await adding(page).getByRole('textbox', { name: 'Code' }).fill('ps');
  await adding(page).getByRole('combobox', { name: 'Direction' }).selectOption('rtl');
  await adding(page).getByRole('button', { name: 'Add language' }).click();
  await expect(settings(page).locator('[data-course-language="ps"]')).toBeVisible();

  // One based on Pashto: added languages are on the list too.
  await adding(page).getByRole('button', { name: 'Custom…' }).click();
  await adding(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Afghan Pashto');
  await adding(page).getByRole('textbox', { name: 'Code' }).fill('ps-AF');
  await expect(basedOn).toHaveValue('ps');
  await adding(page).getByRole('textbox', { name: 'File word' }).fill('PSA');
  await adding(page).getByRole('button', { name: 'Add language' }).click();
  await expect(settings(page).locator('[data-course-language="ps-af"]')).toContainText('ps-AF');
  await expect(settings(page).locator('[data-course-language="ps-af"]')).toContainText(
    'Based on Pashto',
  );
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveAccessibleName(/editing Afghan Pashto$/);
  await expect(menu(page)).toHaveText(/PS-AF/);
});

// Stage AQ (ADR 0060): a font file comes from the language's font menu, as one of the course's
// own fonts, in place of the separate Choose a font file… button.
test('a language gets a font file, which the stage uses', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await addUrdu(page);
  const font = `${PROJECTS}\\Nastaliq.ttf`;
  await page.evaluate(
    (path) => (window as unknown as TestWindow).haouaTest.addFile(path, btoa('font bytes')),
    font,
  );
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  const urdu = settings(page).locator('[data-course-language="ur"]');
  const menu = urdu.locator('select[data-font-menu="ur"]');
  await answerDialogs(page, font);
  await menu.selectOption({ label: 'Add font file…' });
  await expect(menu).toHaveValue('Nastaliq');
  await expect
    .poll(() => page.locator('style[data-haoua-fonts]').evaluate((style) => style.textContent))
    .toContain('font-family: "Nastaliq"');
  // Back to the course font for its layout.
  await menu.selectOption({ index: 0 });
  await expect(menu).toHaveValue('');
  await expect(urdu.locator('[data-font-file]')).toHaveCount(0);
});

test('an added language has its own video and captions, which Publish checks (stage AP)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addUrdu(page);
  const video = `${PROJECTS}\\Welcome.mp4`;
  const urduVideo = `${PROJECTS}\\Welcome-ur.mp4`;
  const captions = `${PROJECTS}\\Welcome-ur.vtt`;
  await page.evaluate(
    ({ video, urduVideo, captions, base64 }) => {
      const test = (window as unknown as TestWindow).haouaTest;
      test.addFile(video, base64);
      // Another file: the same video with an empty box at its end, so it is stored apart.
      test.addFile(urduVideo, btoa(`${atob(base64)}${String.fromCharCode(0, 0, 0, 8)}free`));
      const vtt =
        'WEBVTT\n\n00:00.000 --> 00:01.400\nخوش آمدید\n\n00:01.400 --> 00:03.000\nآئیے شروع کریں\n';
      test.addFile(captions, btoa(String.fromCharCode(...new TextEncoder().encode(vtt))));
    },
    { video, urduVideo, captions, base64: TEST_VIDEO_BASE64 },
  );
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await answerDialogs(page, video);
  await insert(page, 'Video…');
  const panel = page.getByRole('complementary', { name: 'Properties' });
  const file = panel.locator('[data-video-file]');
  const list = panel.locator('[data-video-captions]');
  // Edited in Urdu, the video is the shared one; Urdu has no captions of its own.
  await expect(file).toContainText('Same in every language');
  await expect(list.locator('[data-captions-language="ur"]')).toHaveText(/Urdu: none yet/);
  await answerDialogs(page, urduVideo);
  await file.getByRole('button', { name: 'Add Urdu version…' }).click();
  await expect(file).toContainText('Urdu’s own video');
  await expect(file).toContainText('Welcome-ur.mp4');
  await answerDialogs(page, captions);
  await list.getByRole('button', { name: 'Import… Urdu captions' }).click();
  await expect(list.locator('[data-captions-language="ur"]')).toHaveText(/Urdu: 2 captions/);
  // English and Arabic still play the shared file.
  await editIn(page, /^English/);
  await expect(file).toContainText('Welcome.mp4');
  await expect(file).toContainText('Same in every language');

  // Publish asks for English and Arabic captions, not Urdu's, which it has.
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(publish).toContainText('has no English captions');
  await expect(publish).toContainText('has no Arabic captions');
  await expect(publish).not.toContainText('no Urdu captions');
  await page.keyboard.press('Escape');
  await list.getByRole('button', { name: 'Remove Urdu captions' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(publish).toContainText('has no Urdu captions');
});

test('an added language has its own column in Translations, and its own table words', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addUrdu(page);

  // Its own column: empty and marked missing, never Arabic's words in grey.
  await page.getByRole('button', { name: 'Translations' }).click();
  const table = page.getByRole('dialog', { name: 'Translation table' });
  await expect(table.getByRole('columnheader', { name: 'Urdu' })).toBeVisible();
  // A language button's Urdu cell: the name it plays, in grey, not missing (ADR 0057).
  for (const [button, name] of [
    [/English button/, 'English'],
    [/Arabic button/, 'العربية'],
  ] as const) {
    const urdu = table
      .locator('tr', { has: page.getByRole('rowheader', { name: button }) })
      .locator('[data-language="ur"]');
    await expect(urdu).not.toHaveAttribute('data-missing', 'true');
    await expect(urdu.getByRole('button')).toContainText(name);
    await expect(urdu.getByRole('button')).not.toHaveAttribute('data-own', 'true');
  }
  // The language choice slide's own title isn't asked for in Urdu: its title's Urdu line names
  // it, asked for once on that row (ADR 0059). Another slide's title is.
  const slideTitles = table.locator('[data-translation-row^="slideTitle:"]');
  await expect(slideTitles.nth(0).locator('[data-language="ur"]')).not.toHaveAttribute(
    'data-missing',
    'true',
  );
  await expect(slideTitles.nth(1).locator('[data-language="ur"]')).toHaveAttribute(
    'data-missing',
    'true',
  );
  const row = table.locator('[data-translation-row="courseTitle"]');
  const title = row.getByLabel('Course title, Urdu', { exact: true });
  await expect(title).toHaveValue('');
  await expect(title).not.toHaveAttribute('placeholder', /.+/);
  await expect(row.locator('[data-language="ur"]')).toHaveAttribute('data-missing', 'true');
  await title.fill('پاس ورڈ کی بنیادی باتیں');
  await title.press('Enter');
  await expect(title).toHaveValue('پاس ورڈ کی بنیادی باتیں');
  await expect(row.locator('[data-language="ur"]')).not.toHaveAttribute('data-missing', 'true');
  await page.keyboard.press('Escape');

  // A table cell, typed on the stage in Urdu, starts empty and leaves Arabic's alone.
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await editIn(page, /^Arabic/);
  await insert(page, 'Table');
  const drawnTable = page
    .locator('[role="application"]')
    .locator('..')
    .locator('.haoua-object.haoua-table');
  const type = async (text: string) => {
    const box = await drawnTable.locator('th').first().boundingBox();
    if (!box) throw new Error('no cell');
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    const editor = page.locator('[data-text-editor] .ProseMirror');
    await expect(editor).toBeFocused();
    await expect(editor).toHaveText('');
    await page.keyboard.insertText(text);
    await page.keyboard.press('Escape');
  };
  await type('رقم');
  await editIn(page, /^Urdu/);
  await expect(drawnTable.locator('th').first()).toHaveText('');
  await type('نمبر');
  await expect(drawnTable.locator('th').first()).toHaveText('نمبر');
  await editIn(page, /^Arabic/);
  await expect(drawnTable.locator('th').first()).toHaveText('رقم');
});

test('an added language’s words come from its column in the script, or a script of its own', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await addUrdu(page);
  type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };
  const p = (text: string) => ({ type: 'paragraph', runs: [{ text }] });
  const script = async (file: string, rows: unknown[]) =>
    page.evaluate(
      ({ file, rows }) =>
        (window as unknown as Scripts).haouaTest.scripts.set(file, {
          blocks: [{ type: 'table', rows }],
        }),
      { file, rows },
    );
  // The course's script, with a column headed "Urdu".
  const main = `${PROJECTS}\\Desk script.docx`;
  await script(main, [
    [[p('English')], [p('Arabic')], [p('Urdu')]],
    [[p('Slide 1: Lock it')], [p('الشريحة 1: اقفلها')], [p('سلائیڈ 1: لاک کریں')]],
    [
      [p('Lock your screen when you leave.')],
      [p('اقفل شاشتك عند المغادرة.')],
      [p('جاتے وقت اسکرین لاک کریں۔')],
    ],
    [[p('Slide 2: Clear desk')], [p('الشريحة 2: مكتب نظيف')], [p('سلائیڈ 2: صاف میز')]],
    [[p('Put papers away at night.')], [p('ضع الأوراق جانباً ليلاً.')], [p('')]],
  ]);
  await answerDialogs(page, main);
  await projectMenu(page, 'Import script…');
  await page
    .getByRole('dialog', { name: 'Import script' })
    .getByRole('button', { name: /^Import 2 slides/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Script imported' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  // In Urdu, the Script tab shows each part's Urdu words; slide 3's part has none yet.
  await page.getByRole('tab', { name: 'Script' }).click();
  const words = page.locator('[data-script-language="ur"]');
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  await expect(words).toHaveText('جاتے وقت اسکرین لاک کریں۔');
  await page.getByRole('option', { name: /^Slide 3:/ }).click();
  await expect(words).toHaveText('No Urdu words yet');

  // Slide 2's words from a script of its own, matched by its number.
  const own = `${PROJECTS}\\Desk script (Urdu).docx`;
  await script(own, [
    [[p('Slide 2: Clear desk')], [p('سلائیڈ 2: صاف میز')]],
    [[p('Put papers away at night.')], [p('رات کو کاغذات رکھ دیں۔')]],
  ]);
  await projectMenu(page, 'Import language script…');
  const dialog = page.getByRole('dialog', { name: 'Import language script' });
  await dialog.getByLabel('Language', { exact: true }).selectOption({ label: 'Urdu' });
  await answerDialogs(page, own);
  await dialog.getByRole('button', { name: 'Choose script…' }).click();
  await expect(dialog.getByRole('status')).toHaveText('1 slides and 1 parts matched.');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('1 parts');
  await dialog.getByRole('button', { name: 'Close' }).first().click();
  await expect(words).toHaveText('رات کو کاغذات رکھ دیں۔');
  // Put on the slide, the part's box has its Urdu words.
  await page.getByRole('button', { name: /^Put S0\d_01 on the slide/ }).click();
  const drawn = page.locator('[role="application"]').locator('..').locator('.haoua-object');
  await expect(drawn.filter({ hasText: 'رات کو کاغذات' })).toHaveCount(1);

  // The recording list has Urdu's words and file names; Import audio reads them back.
  type Workbooks = TestWindow & {
    haouaTest: { workbooks: Map<string, { rows: Array<Array<Array<{ text: string }>>> }> };
  };
  const list = `${PROJECTS}\\Desk - recording list.xlsx`;
  await answerDialogs(page, list);
  await projectMenu(page, 'Export recording list…');
  await expect(page.getByRole('status').filter({ hasText: 'Recording list saved' })).toBeVisible();
  const rows = await page.evaluate(
    (path) =>
      (window as unknown as Workbooks).haouaTest.workbooks
        .get(path)
        ?.rows.map((row) => row.map((cell) => cell.map((run) => run.text).join(''))),
    list,
  );
  expect(rows?.[0]?.slice(3)).toEqual([
    'Lock your screen when you leave.',
    'اقفل شاشتك عند المغادرة.',
    'جاتے وقت اسکرین لاک کریں۔',
    'S01_01_en.mp3',
    'S01_01_ar.mp3',
    'S01_01_ur.mp3',
  ]);
  // Its file word or its code in a name means Urdu.
  await page.evaluate(
    (path) => (window as unknown as TestWindow).haouaTest.addFile(path, btoa('x')),
    'C:\\Users\\Author\\Documents\\Desk audio\\Slide 1 - URD.wav',
  );
  await answerDialogs(page, 'C:\\Users\\Author\\Documents\\Desk audio');
  await projectMenu(page, 'Import audio…');
  const audio = page.getByRole('dialog', { name: 'Import audio' });
  await expect(audio.getByLabel('Language of Slide 1 - URD.wav', { exact: true })).toHaveValue(
    'ur',
  );
  await page.keyboard.press('Escape');
});

test('Publish offers the added language, checks its words and letters, and packages it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openEditor(page, { firstLaunch: true });
  // In the Arabic layout's font, Tajawal, to show the letters check (Nastaliq has every letter).
  await addUrdu(page, '');
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const languages = publish.getByRole('group', { name: 'Package languages' });
  await expect(languages.getByLabel('Urdu', { exact: true })).toBeChecked();
  // Its words are missing, never borrowed from Arabic.
  await expect(publish).toContainText('The course title has no Urdu.');
  // The language choice slide's title asks once for its Urdu line (ADR 0059).
  await expect(publish).toContainText('“Title” (slide 1) has no Urdu text.');
  await expect(publish).not.toContainText('Slide 1: the title has no Urdu.');
  await page.keyboard.press('Escape');

  // A translator fills its column in the Excel file: Arabic's words, and a title of its own
  // with a letter the Arabic layout's font, Tajawal, doesn't have.
  type Book = {
    columns: Array<{ header: string }>;
    rows: Array<Array<Array<{ text: string }>>>;
  };
  type Books = TestWindow & { haouaTest: { workbooks: Map<string, Book> } };
  await page.getByRole('button', { name: 'Translations' }).click();
  const table = page.getByRole('dialog', { name: 'Translation table' });
  const file = `${PROJECTS}\\Phishing basics (Translations).xlsx`;
  await answerDialogs(page, file);
  await table.getByRole('button', { name: 'Export to Excel…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exported to' })).toBeVisible();
  await page.evaluate((file) => {
    const book = (window as unknown as Books).haouaTest.workbooks.get(file);
    if (!book) throw new Error('not exported');
    const arabic = book.columns.findIndex((column) => column.header === 'Arabic');
    const urdu = book.columns.findIndex((column) => column.header === 'Urdu (ur)');
    for (const row of book.rows) {
      row[urdu] =
        row[0]?.[0]?.text === 'Course title'
          ? [{ text: 'ٹیسٹ کورس' }]
          : (row[arabic] ?? []).map((run) => ({ ...run }));
    }
  }, file);
  await answerDialogs(page, file);
  await table.getByRole('button', { name: 'Import from Excel…' }).click();
  const review = page.getByRole('dialog', { name: 'Check before importing' });
  await review.getByRole('button', { name: /^Import \d+ changes$/ }).click();
  await page.keyboard.press('Escape');

  // Nothing missing now; the letters no font in the package has are named (ADR 0056).
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(publish).not.toContainText('no Urdu');
  await expect(publish).toContainText('Some Urdu letters may show as empty boxes: ٹ');
  // The language choice slide names Arabic in its own script: not a letter English lacks.
  await expect(publish).not.toContainText('Some English letters');
  // In Noto Nastaliq Urdu, every letter is there.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Course settings' }).click();
  await settings(page).getByRole('tab', { name: 'Languages' }).click();
  await settings(page)
    .locator('[data-course-language="ur"]')
    .getByLabel('Font', { exact: true })
    .selectOption('Noto Nastaliq Urdu');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(publish).toContainText('Package languages');
  await expect(publish).not.toContainText('letters may show as empty boxes');
  // The language choice slide's title, now three lines, still fits its box (ADR 0059).
  await expect(publish).not.toContainText('“Title” (slide 1) doesn’t fit');
  // Warnings don't stop Publish: the package offers all three, Urdu under its own code.
  await answerDialogs(page, `${PROJECTS}\\Urdu.zip`);
  await publish.getByRole('button', { name: 'Publish…' }).click();
  await expect(publish).toBeHidden();
  const sent = await page.evaluate(
    () =>
      (
        window as unknown as TestWindow & {
          haouaTest: { published: Array<{ courseJson: string }> };
        }
      ).haouaTest.published,
  );
  const course = JSON.parse(sent[0]?.courseJson ?? '{}');
  expect(course.settings.packageLanguages.map((language: { id: string }) => language.id)).toEqual([
    'en',
    'ar',
    'ur',
  ]);
  expect(course.title.ur).toBe('ٹیسٹ کورس');
  expect(
    course.settings.packageLanguages.map((language: { font: string }) => language.font),
  ).toEqual(['Raleway', 'Tajawal', 'Noto Nastaliq Urdu']);
});
