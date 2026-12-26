import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// Word scripts (stage K, ADR 0017): imported as slides with their scripts, paired where the
// languages split the same way, and put on the slide segment by segment. The script is
// synthetic, shaped as haoua-docx reads a real one.

interface Run {
  text: string;
  bold?: boolean;
  color?: string;
}
interface Paragraph {
  type: 'paragraph';
  list?: { level: number; numbered: boolean };
  runs: Run[];
}
type Cell = Paragraph[];
type Scripts = TestWindow & {
  haouaTest: { scripts: Map<string, { blocks: unknown[] }> };
};

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });
const green = (text: string): Paragraph => ({
  type: 'paragraph',
  runs: [{ text, color: '#00B050' }],
});

const SLIDES: Array<[string, string, Cell, Cell]> = [
  [
    'Slide 1: Passwords',
    'الشريحة 1: كلمات المرور',
    [
      p('Strong passwords\nUse at least twelve characters.'),
      p('Lock your screen\nPress Windows+L when you leave.'),
    ],
    [
      bold('كلمات مرور قوية'),
      p('استخدم اثني عشر حرفاً على الأقل.'),
      // Longer than its English, as Arabic headings often are: too long for a reveal button.
      bold('اقفل شاشة حاسوبك دائما عند مغادرة مكتبك ولو لدقيقة واحدة'),
      p('اضغط ويندوز+L عند مغادرتك.'),
    ],
  ],
  [
    'Slide 2: Two ideas',
    'الشريحة 2: فكرتان',
    [
      bold('First idea'),
      p('Report odd emails.'),
      bold('Second idea'),
      p('Call {ITSupportPhone} for help.'),
    ],
    [bold('الفكرة الأولى'), p('أبلغ عن الرسائل الغريبة واتصل بالدعم للمساعدة.')],
  ],
  [
    'Question 1',
    'السؤال 1',
    [
      p('Which password is strongest?'),
      p('A. password1\nB. correct-horse-battery-staple\nC. 123456'),
      p('Correct answer: B'),
    ],
    [
      p('أي كلمة مرور هي الأقوى؟'),
      p('أ- password1'),
      green('ب- correct-horse-battery-staple'),
      p('ج- 123456'),
    ],
  ],
  ['Slide 4: Results', 'الشريحة 4: النتائج', [p('Passing score: 70%')], [p('درجة النجاح: 70%')]],
];

const FILE = `${PROJECTS}\\Passwords script.docx`;

async function putScript(page: Page) {
  const rows = SLIDES.flatMap(([en, ar, left, right]) => [
    [[p(en)], [p(ar)]],
    [left, right],
  ]);
  await page.evaluate(
    ({ file, rows }) =>
      (window as unknown as Scripts).haouaTest.scripts.set(file, {
        blocks: [{ type: 'table', rows }],
      }),
    { file: FILE, rows },
  );
}

const importDialog = (page: Page) => page.getByRole('dialog', { name: 'Import script' });
const report = (page: Page) => page.getByRole('dialog', { name: 'Script imported' });
const slides = (page: Page) =>
  page
    .getByRole('listbox', { name: 'Slides in course order' })
    // The slides, not the course background pinned above them.
    .locator('[role="option"]:not([data-background])');
const script = (page: Page) => page.getByRole('region', { name: 'The slide’s script' });

test('a new project from a Word script can take a client profile and its Arabic title', async ({
  page,
}) => {
  await openEditor(page);
  await putScript(page);
  await page.getByRole('button', { name: 'Client profiles' }).click();
  const profiles = page.getByRole('dialog', { name: 'Client profiles' });
  await profiles.getByRole('button', { name: 'New profile' }).click();
  await profiles.getByLabel('Profile name', { exact: true }).fill('Northwind');
  await profiles.getByLabel('Last day', { exact: true }).fill('2027-12-31');
  await profiles.getByRole('button', { name: 'Save profile' }).click();
  await expect(profiles).toContainText('Northwind is saved as');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'New project…' }).click();
  const newProject = page.getByRole('dialog', { name: 'New project' });
  await newProject.getByLabel('Project name', { exact: true }).fill('Passwords');
  await newProject.getByLabel('Arabic title (optional)', { exact: true }).fill('كلمات المرور');
  await newProject
    .getByLabel('Client profile', { exact: true })
    .selectOption({ label: 'Northwind' });
  await newProject.getByLabel('Word script', { exact: true }).check();
  await answerDialogs(page, FILE);
  await newProject.getByRole('button', { name: 'Choose script…' }).click();
  await newProject.getByRole('button', { name: 'Create' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('button', { name: 'Course settings' }).click();
  await expect(page.getByLabel('Arabic course title', { exact: true })).toHaveValue('كلمات المرور');
  // The profile was applied as it opened: its contract end is the course's last day.
  await expect(page.getByLabel('Last day', { exact: true })).toHaveValue('2027-12-31');
});

test('a new project takes its Arabic title from the script’s cover (Session 3)', async ({
  page,
}) => {
  await openEditor(page);
  const rows = SLIDES.flatMap(([en, ar, left, right]) => [
    [[p(en)], [p(ar)]],
    [left, right],
  ]);
  await page.evaluate(
    ({ file, rows, cover }) =>
      (window as unknown as Scripts).haouaTest.scripts.set(file, {
        blocks: [...cover, { type: 'table', rows }],
      }),
    { file: FILE, rows, cover: [p('Passwords'), p('كلمات المرور')] },
  );
  await page.getByRole('button', { name: 'New project…' }).click();
  const newProject = page.getByRole('dialog', { name: 'New project' });
  await newProject.getByLabel('Project name', { exact: true }).fill('Passwords');
  await newProject.getByLabel('Word script', { exact: true }).check();
  await answerDialogs(page, FILE);
  await newProject.getByRole('button', { name: 'Choose script…' }).click();
  const arabic = newProject.getByLabel('Arabic title', { exact: true });
  await expect(arabic).toHaveValue('كلمات المرور');
  await expect(arabic).toHaveAttribute('dir', 'rtl');
  await expect(newProject).toContainText('From the script’s cover.');
  await newProject.getByRole('button', { name: 'Create' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('button', { name: 'Course settings' }).click();
  await expect(page.getByLabel('Arabic course title', { exact: true })).toHaveValue('كلمات المرور');
});

test('a new project from a Word script: what it adds first, then a report with Go to', async ({
  page,
}) => {
  await openEditor(page);
  await putScript(page);
  await page.getByRole('button', { name: 'New project…' }).click();
  const newProject = page.getByRole('dialog', { name: 'New project' });
  await newProject.getByLabel('Project name', { exact: true }).fill('Passwords');
  await newProject.getByLabel('Word script', { exact: true }).check();
  await expect(newProject.getByRole('button', { name: 'Create' })).toBeDisabled();
  await answerDialogs(page, FILE);
  await newProject.getByRole('button', { name: 'Choose script…' }).click();
  await expect(newProject).toContainText('Passwords script.docx');
  // The script's cover has no Arabic title, so New project asks for it (Session 3).
  await expect(newProject).toContainText('Not on the script’s cover: type it here.');
  await expect(newProject.getByRole('button', { name: 'Create' })).toBeDisabled();
  await newProject.getByLabel('Arabic title', { exact: true }).fill('كلمات المرور');
  await newProject.getByRole('button', { name: 'Create' }).click();

  // Nothing changes until Import.
  await expect(importDialog(page)).toContainText('From Passwords script.docx');
  await expect(importDialog(page)).toContainText(
    '4 slides: 2 content, 1 question and 1 results slide. 8 parts.',
  );
  await expect(importDialog(page)).toContainText('Pass mark: 70%.');
  await expect(importDialog(page)).toContainText('Needs attention (2)');
  await expect(importDialog(page)).toContainText(
    'Slide 2 (Two ideas): pair its languages in the Script tab.',
  );
  await expect(importDialog(page)).toContainText('replace {ITSupportPhone} before publishing');
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();

  await expect(report(page)).toBeVisible();
  await report(page).getByRole('button', { name: 'Go to' }).first().click();
  await expect(report(page)).toBeHidden();
  // After the language choice every course starts with (stage AC).
  await expect(slides(page)).toHaveCount(5);
  await expect(slides(page).first()).toContainText('Choose your language');
  await expect(slides(page).nth(2)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Script' })).toHaveAttribute('aria-selected', 'true');
  await expect(script(page)).toContainText('aren’t split the same way');

  // Pair it: the English becomes one part, like the Arabic.
  await script(page).getByRole('button', { name: 'Pair…' }).click();
  const pairing = page.getByRole('dialog', { name: 'Pair the script' });
  await expect(pairing).toContainText('Ready: 1 parts in each language.');
  await expect(pairing.getByRole('button', { name: 'Pair', exact: true })).toBeEnabled();
  await pairing
    .getByRole('group', { name: 'English: 1 parts' })
    .getByRole('checkbox')
    .nth(2)
    .check();
  await expect(pairing.getByRole('button', { name: 'Pair', exact: true })).toBeDisabled();
  await pairing
    .getByRole('group', { name: 'English: 2 parts' })
    .getByRole('checkbox')
    .nth(2)
    .uncheck();
  await pairing.getByRole('button', { name: 'Pair', exact: true }).click();
  await expect(script(page)).not.toContainText('aren’t split the same way');

  // The question came in with its answers and the right one.
  await slides(page).nth(3).click();
  await page.getByRole('tab', { name: 'Question', exact: true }).click();
  const choiceB = page.locator('[data-question-panel]').getByRole('group', { name: 'Choice B' });
  await expect(choiceB.getByLabel('Text in English', { exact: true })).toHaveValue(
    'correct-horse-battery-staple',
  );
  await expect(choiceB.getByRole('radio', { name: 'Right answer' })).toBeChecked();
});

test('Put on slide makes a text box; with a box selected it adds the next point', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await putScript(page);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FILE);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();

  // The first imported slide is selected, right after the sample's first slide.
  await expect(slides(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Script' }).click();
  await expect(script(page).getByRole('listitem')).toHaveCount(2);
  await script(page).getByRole('button', { name: 'Put S01_01 on the slide' }).click();
  await expect(page.getByText('S01_01 is on the slide in a new text box.')).toBeVisible();
  // The new box is selected, so the next one becomes its next point.
  await script(page).getByRole('button', { name: 'Add S01_02 to the selected text box' }).click();
  await expect(page.getByText('S01_02 is the selected box’s next point.')).toBeVisible();
  const stage = page.locator('.haoua-editor-stage');
  await expect(stage).toContainText('Strong passwords');
  await expect(stage.locator('li')).toContainText('Lock your screen');

  // One undo removes the point, another the box; the import itself is one more step.
  await page.keyboard.press('Control+z');
  await expect(stage.locator('li')).toHaveCount(0);
});

test('a segment dragged onto the stage lands where it was dropped', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await putScript(page);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FILE);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('tab', { name: 'Script' }).click();

  const handle = script(page).getByRole('listitem').first().locator('.cursor-grab');
  const stage = page.getByRole('application');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no stage');
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.75, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('S01_01 is on the slide in a new text box.')).toBeVisible();
  await expect(page.locator('.haoua-editor-stage')).toContainText('Strong passwords');
});

test('the script’s headings become reveals in one step (stage AC)', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await putScript(page);
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FILE);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 4 slides' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('tab', { name: 'Script' }).click();
  await script(page).getByRole('button', { name: 'Make 2 reveals' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Made 2 reveals' })).toBeVisible();
  const layers = page.getByRole('region', { name: 'Layers' });
  await expect(layers.getByRole('option', { name: /^Strong passwords/ })).toBeVisible();
  await expect(layers.getByRole('option', { name: /^Lock your screen/ })).toBeVisible();
  // Each heading is a button on the slide.
  await expect(page.locator('.haoua-editor-stage')).toContainText('Strong passwords');
  await expect(page.locator('.haoua-editor-stage')).toContainText('Lock your screen');
  // Every button's label fits it, the long Arabic heading too (stage AC dry run).
  await page.keyboard.press('F8');
  await expect(page.locator('.haoua-editor-stage')).toContainText('اقفل شاشة حاسوبك');
  await expect(page.locator('.haoua-editor-stage [data-overflow]')).toHaveCount(0);
});

// Stage AD (ADR 0044): a question the script doesn't mark the importer's way, marked in the
// Script tab's role menu and made in one step, after a preview, from the script's own words.
test('Make a question: roles marked in the Script tab, previewed, built in one undo step', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  const rows = [
    [[p('Slide 1: A question')], [p('الشريحة 1: سؤال')]],
    [
      [p('Who may ask for your password?'), p('A. IT support'), p('B. Nobody')],
      [p('من يحق له أن يطلب كلمة مرورك؟'), p('أ- الدعم الفني'), p('ب- لا أحد')],
    ],
  ];
  await page.evaluate(
    ({ file, rows }) =>
      (window as unknown as Scripts).haouaTest.scripts.set(file, {
        blocks: [{ type: 'table', rows }],
      }),
    { file: FILE, rows },
  );
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FILE);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await importDialog(page).getByRole('button', { name: 'Import 1 slide' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('tab', { name: 'Script' }).click();
  const role = (code: string) => script(page).getByLabel(`Role of ${code}`);
  // The importer kept both answers in one part, as it does lines that belong together.
  await role('S01_01').selectOption({ label: 'Question' });
  await role('S01_02').selectOption({ label: 'Answer' });
  await script(page).getByRole('button', { name: 'Make question…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Make question' });
  await expect(dialog.getByLabel('Kind of question', { exact: true })).toHaveValue(
    'multipleChoice',
  );
  // Each answer line is a choice; which is right is ticked here.
  const make = dialog.getByRole('button', { name: 'Make question', exact: true });
  await expect(make).toBeDisabled();
  await dialog.getByRole('radio', { name: 'Nobody' }).check();
  await expect(dialog).toContainText('Nobody ✓ Right');
  await expect(dialog).toContainText('لا أحد');
  await make.click();
  await expect(
    page.getByRole('status').filter({ hasText: 'The slide is a question now' }),
  ).toBeVisible();
  const stage = page.locator('.haoua-editor-stage');
  await expect(stage).toContainText('Who may ask for your password?');
  await expect(stage).toContainText('IT support');
  await expect(
    page.getByRole('region', { name: 'Layers' }).getByRole('option', { name: /^Correct/ }),
  ).toBeVisible();
  // One undo puts the content slide back, with its script.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Layers' }).getByRole('option', { name: /^Correct/ }),
  ).toHaveCount(0);
  await page.getByRole('tab', { name: 'Script' }).click();
  await expect(role('S01_02')).toHaveValue('choice');
});

// Stage AD (ADR 0044): our scripts need no markers, so the marker template is under Help,
// on the home screen too, and no longer in the Project menu.
test('the Word template with script markers is saved from Help, as optional', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: /template|markers/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Help' }).click();
  await answerDialogs(page, `${PROJECTS}Script template`);
  await page.getByRole('menuitem', { name: 'Script markers…' }).click();
  const saved = page.getByRole('dialog', { name: 'Script markers' });
  await expect(saved).toContainText(`Template saved to ${PROJECTS}Script template.dotx.`);
  await expect(saved).toContainText('Our usual scripts need no markers');
});

test('no-break spaces between words: ordinary after import, and one click cleans up a course (Session 3 on 0.8.6)', async ({
  page,
}) => {
  const noBreak = String.fromCodePoint(0xa0);
  const narrow = String.fromCodePoint(0x202f);
  await openEditor(page, { firstLaunch: true });
  await page.evaluate(
    ({ file, rows }) =>
      (window as unknown as Scripts).haouaTest.scripts.set(file, {
        blocks: [{ type: 'table', rows }],
      }),
    {
      file: FILE,
      rows: [
        [[p('Slide 1: Links')], [p('الشريحة 1: الروابط')]],
        [[p(`Check${noBreak}the sender.`)], [p(`تحقق${narrow}من المرسل.`)]],
      ],
    },
  );
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await answerDialogs(page, FILE);
  await page.getByRole('menuitem', { name: 'Import script…' }).click();
  await expect(importDialog(page)).toContainText('2 no-break spaces are now ordinary spaces.');
  await importDialog(page).getByRole('button', { name: 'Import 1 slide' }).click();
  await report(page).getByRole('button', { name: 'Close' }).first().click();
  await page.getByRole('tab', { name: 'Script' }).click();
  await expect(script(page)).toContainText('Check the sender.');
  const note = script(page).locator('[data-no-break-spaces]');
  await expect(note).toHaveCount(0);

  // A course imported before 0.8.7 kept them: here, typed into the script.
  await script(page).getByRole('button', { name: 'Edit S01_01' }).click();
  const editing = page.getByRole('dialog');
  await editing.getByLabel('English', { exact: true }).fill(`Look${noBreak}twice.`);
  await editing.getByRole('button', { name: 'Save' }).click();
  await expect(note).toContainText('1 no-break space stops a line from wrapping.');
  await note.getByRole('button', { name: 'Make ordinary' }).click();
  await expect(page.getByText('Changed 1 no-break space to an ordinary one.')).toBeVisible();
  await expect(note).toHaveCount(0);
  await expect(script(page)).toContainText('Look twice.');
  // One undo step brings it back.
  await page.keyboard.press('Control+z');
  await expect(note).toHaveCount(1);
});
