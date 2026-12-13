import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, type TestWindow } from './helpers';

// AI authoring (stage O, ADR 0016): the course exported as an outline with its script, an
// assistant's outline checked with messages to paste back, built from the script's own words,
// and reviewed against the script; the authoring guide saved. The "assistant" here is the test.

interface Paragraph {
  type: 'paragraph';
  runs: Array<{ text: string; bold?: boolean }>;
}
type Scripts = TestWindow & { haouaTest: { scripts: Map<string, { blocks: unknown[] }> } };
type Texts = TestWindow & { haouaTest: { texts: Map<string, string> } };

const p = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string): Paragraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });
const SCRIPT = `${PROJECTS}\\Passwords script.docx`;

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

async function scriptedCourse(page: Page) {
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
        p('استخدمْ اثنَي عشرَ حرفاً على الأقلّ.'),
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
}

async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

interface ExportedSlide {
  id: string;
  kind: string;
  layout: string;
  script?: Array<{ code: string; en: string; ar: string }>;
  [key: string]: unknown;
}

test('export, check, build and review: only the script’s words reach the slide', async ({
  page,
}) => {
  await scriptedCourse(page);
  await menu(page, 'Export as outline…');
  const exportDialog = page.getByRole('dialog', { name: 'The course as an outline' });
  await expect(exportDialog).toContainText('Paste only what your company allows');
  const exported = JSON.parse(await exportDialog.getByRole('textbox').inputValue()) as {
    slides: ExportedSlide[];
  };
  // Copy says it worked on the button itself, for two seconds, and screen readers hear it.
  await exportDialog.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(exportDialog.getByRole('button', { name: 'Copied ✓' })).toBeVisible();
  await expect(exportDialog.locator('[data-copied-announce]')).toHaveText(
    'Copied to the clipboard.',
  );
  await expect(exportDialog).not.toContainText('Copied. Paste');
  await expect(exportDialog.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({
    timeout: 4000,
  });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('haoua-outline');
  await exportDialog.getByRole('button', { name: 'Close' }).first().click();
  const slide = exported.slides.find((s) => s.script?.[0]?.code === 'S01_01');
  if (!slide) throw new Error('no scripted slide');
  expect(slide.script?.[1]?.en).toBe('Lock your screen\nPress Windows+L.');

  // The assistant's reply: a design, one point it made up, Arabic typed without diacritics.
  Object.assign(slide, {
    layout: 'titlePointsIllustration',
    title: { en: 'Strong passwords', ar: 'كلمات مرور قوية', source: 'S01_01' },
    points: [
      {
        en: 'Use at least twelve characters.',
        ar: 'استخدم اثني عشر حرفا على الاقل.',
        source: 'S01_01',
        icon: 'lock',
      },
      { en: 'Change it every week.', ar: 'غيّرها كل أسبوع.', source: 'S01_01' },
    ],
    illustration: 'placeholder-idea',
    animation: { points: 'pointsOneByOne' },
    layers: [
      {
        name: 'Lock it',
        button: { en: 'Lock your screen', ar: 'اقفل شاشتك', source: 'S01_02' },
        points: [{ en: 'Press Windows+L.', ar: 'اضغط ويندوز+L.', source: 'S01_02' }],
      },
    ],
  });
  const reply = `Here is the outline:\n\`\`\`json\n${JSON.stringify(exported, null, 2)}\n\`\`\``;

  await menu(page, 'Import outline…');
  const dialog = page.getByRole('dialog', { name: 'Import an outline' });
  await dialog.getByLabel('The outline').fill(reply);
  await dialog.getByRole('button', { name: 'Check' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Ready to build 1 slide.');
  // Session 3 (ADR 0048): words not in the script are a change the author approves, each one.
  const changes = dialog.getByRole('region', { name: 'Changes to approve (2)' });
  await expect(changes).toContainText(
    'Words not from the scriptSlide 2, point 2 (English): "Change it every week.". The script\'s closest passage is: "Use at least twelve characters.".',
  );
  // Session 3 (ADR 0049): the Arabic typed without diacritics differs from the script's exact
  // words; the script's are kept unless the author chooses the outline's.
  const differences = dialog.getByRole('region', { name: /^Words that differ from the script/ });
  const point = differences.getByRole('group', { name: 'Slide 2, point 1 (Arabic)' });
  await expect(point.getByRole('radio', { name: /Keep the script's words/ })).toBeChecked();
  await expect(point).toContainText('استخدمْ اثنَي عشرَ حرفاً على الأقلّ.');
  await expect(point).toContainText('استخدم اثني عشر حرفا على الاقل.');
  await dialog.getByRole('button', { name: 'Copy the messages for the assistant' }).click();
  const messages = await page.evaluate(() => navigator.clipboard.readText());
  expect(messages).toMatch(
    /^Change only what these messages say\. Keep every other line exactly as it was, including every id, script and title\.\r?\n\r?\nThese are changes beyond the defaults\./,
  );
  expect(messages).toContain('Change it every week');
  const build = dialog.getByRole('button', { name: 'Build 1 slide' });
  await expect(build).toBeDisabled();
  await expect(build).toHaveAttribute(
    'title',
    'Tick each change, and choose each right answer, first.',
  );
  await changes.getByRole('checkbox', { name: /\(English\): "Change it every week\."/ }).check();
  await expect(build).toBeDisabled();
  await changes.getByRole('checkbox', { name: /\(Arabic\)/ }).check();

  await build.click();
  const review = page.getByRole('dialog', { name: 'Check the text against the script' });
  await expect(review).toContainText('Not from the script: approved');
  // Approved before Build, it is already accepted here (Session 3 on 0.8.3).
  await expect(review.getByRole('status')).toHaveText(/^1 of \d+ accepted$/);
  // The Arabic on the slide is the script's, diacritics and all.
  await expect(
    review.locator('mark').filter({ hasText: 'استخدمْ اثنَي عشرَ حرفاً على الأقلّ.' }),
  ).toHaveCount(1);
  await review.getByRole('button', { name: 'Accept all' }).click();
  await expect(review.getByRole('status')).toContainText('accepted');
  await review.getByRole('button', { name: 'Open on the slide' }).first().click();
  await expect(review).toBeHidden();

  const stage = page.locator('.haoua-editor-stage');
  await expect(stage).toContainText('Use at least twelve characters.');
  // Approved, the outline's own words are on the slide.
  await expect(stage).toContainText('Change it every week.');
  await expect(stage.locator('.haoua-icon')).toHaveCount(1);
  await expect(stage.locator('.haoua-illustration')).toHaveCount(1);
  await expect(
    page
      .getByRole('listbox', { name: 'Layers of this slide, top first' })
      .getByRole('option', { name: /Lock it/ }),
  ).toBeVisible();
  // One undo takes the whole outline back.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(stage).not.toContainText('Use at least twelve characters.');
});

test('an outline with problems builds nothing, and says what to fix', async ({ page }) => {
  await scriptedCourse(page);
  await menu(page, 'Import outline…');
  const dialog = page.getByRole('dialog', { name: 'Import an outline' });
  await dialog
    .getByLabel('The outline')
    .fill('{"format":"haoua-outline","version":1,"slides":[{"layout":"title-points"}]}');
  await dialog.getByRole('button', { name: 'Check' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Haoua can’t build this outline yet: 1 problem.',
  );
  await expect(dialog).toContainText(
    'None of the outline\'s slides has an "id" from this course, so Haoua can\'t tell which slide of the script each is.',
  );
  await expect(dialog.getByRole('button', { name: /^Build/ })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Back' }).click();
  await dialog.getByLabel('The outline').fill('not json');
  await dialog.getByRole('button', { name: 'Check' }).click();
  await expect(dialog).toContainText("The outline isn't valid JSON");
  await dialog.getByRole('button', { name: 'Close' }).first().click();

  // Session 3: an outline that changes nothing says so, in words.
  await menu(page, 'Export as outline…');
  const exportDialog = page.getByRole('dialog', { name: 'The course as an outline' });
  const exported = await exportDialog.getByRole('textbox').inputValue();
  await exportDialog.getByRole('button', { name: 'Close' }).first().click();
  await menu(page, 'Import outline…');
  await dialog.getByLabel('The outline').fill(exported);
  await dialog.getByRole('button', { name: 'Check' }).click();
  await expect(dialog.getByRole('status')).toHaveText(
    'Nothing to build: the outline leaves every slide as it is.',
  );
  await expect(dialog.getByRole('button', { name: /^Build/ })).toBeDisabled();
});

test('Open a file… uses the app’s own open dialog (stage AC)', async ({ page }) => {
  await scriptedCourse(page);
  const path = `${PROJECTS}\\outline.json`;
  const outline = '{"format":"haoua-outline","version":1,"slides":[]}';
  await page.evaluate(
    ({ path, outline }) => (window as unknown as TestWindow).haouaTest.addFile(path, btoa(outline)),
    { path, outline },
  );
  await menu(page, 'Import outline…');
  const dialog = page.getByRole('dialog', { name: 'Import an outline' });
  await answerDialogs(page, path);
  await dialog.getByRole('button', { name: 'Open a file…' }).click();
  await expect(dialog.getByLabel('The outline')).toHaveValue(outline);
  // Anything but an outline's .json is refused, with a reason.
  await answerDialogs(page, `${PROJECTS}\\notes.txt`);
  await dialog.getByRole('button', { name: 'Open a file…' }).click();
  await expect(page.getByText(/can’t read notes\.txt as an outline/)).toBeVisible();
});

test('the AI authoring guide, with the confidentiality note, saved as Markdown', async ({
  page,
}) => {
  await scriptedCourse(page);
  await menu(page, 'AI authoring guide…');
  const dialog = page.getByRole('dialog', { name: 'AI authoring guide' });
  const guide = await dialog.getByRole('textbox').inputValue();
  expect(guide).toContain('## Keep client material confidential');
  expect(guide).toContain('1. **Copy on-screen text from the script, word for word.**');
  const file = `${PROJECTS}\\Passwords - AI authoring guide.md`;
  await answerDialogs(page, file);
  await dialog.getByRole('button', { name: 'Save as a file…' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved the guide' })).toBeVisible();
  const saved = await page.evaluate(
    (path) => (window as unknown as Texts).haouaTest.texts.get(path),
    file,
  );
  expect(saved).toBe(guide);
});

// Stage AD (ADR 0044): an outline marks a question on a content slide, every word the script's.
// The script states no right answer, so the author confirms it before Build.
test('an outline’s question: confirmed by the author, built in place from the script’s words', async ({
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
  const exported = async () => {
    await menu(page, 'Export as outline…');
    const exportDialog = page.getByRole('dialog', { name: 'The course as an outline' });
    const value = JSON.parse(await exportDialog.getByRole('textbox').inputValue()) as {
      slides: ExportedSlide[];
    };
    await exportDialog.getByRole('button', { name: 'Close' }).first().click();
    return value.slides.find((slide) => slide.script?.[0]?.code === 'S01_01');
  };
  const slideId = (await exported())?.id ?? '';
  const outline = {
    format: 'haoua-outline',
    version: 1,
    slides: [
      {
        id: slideId,
        layout: 'custom',
        question: {
          type: 'multipleChoice',
          prompt: { en: 'Who may ask for your password?', ar: 'من يحق له أن يطلب كلمة مرورك؟' },
          // Neither the script nor the author says which is right: no "right" (Session 3).
          choices: [
            { en: 'A. IT support', ar: 'أ- الدعم الفني' },
            { en: 'B. Nobody', ar: 'ب- لا أحد' },
          ],
        },
      },
    ],
  };
  await menu(page, 'Import outline…');
  const dialog = page.getByRole('dialog', { name: 'Import an outline' });
  await dialog.getByLabel('The outline').fill(JSON.stringify(outline));
  await dialog.getByRole('button', { name: 'Check' }).click();
  // Making a question is a change the author approves; Haoua asks for the right answer.
  const changes = dialog.getByRole('region', { name: 'Changes to approve (1)' });
  await expect(changes).toContainText('Made into a question');
  const rights = dialog.getByRole('region', { name: 'Choose the right answers' });
  const question = rights.getByRole('group', { name: 'Slide 1: Who may ask for your password?' });
  // The choices without their letters.
  await expect(question.getByRole('radio')).toHaveCount(2);
  await expect(question).toContainText('IT support');
  await expect(question).not.toContainText('A. IT support');
  const build = dialog.getByRole('button', { name: 'Build 1 slide' });
  await expect(build).toBeDisabled();
  await changes.getByRole('checkbox').check();
  await expect(build).toBeDisabled();
  await question.getByRole('radio', { name: /Nobody/ }).check();
  await build.click();
  const review = page.getByRole('dialog', { name: 'Check the text against the script' });
  await review.getByRole('button', { name: 'Close' }).last().click();
  // The same slide, a question now, exported in full with the script's words on it.
  const after = await exported();
  expect(after?.id).toBe(slideId);
  expect(after?.kind).toBe('question');
  expect(after?.question).toMatchObject({
    type: 'multipleChoice',
    prompt: { en: 'Who may ask for your password?' },
    choices: [
      { en: 'IT support', ar: 'الدعم الفني' },
      { en: 'Nobody', ar: 'لا أحد', right: true },
    ],
  });
  const stage = page.locator('.haoua-editor-stage');
  await expect(stage).toContainText('Who may ask for your password?');
  await expect(stage).toContainText('Nobody');
});

test('long points fit their layout in both languages, and what can’t fit is said before Build (Session 3)', async ({
  page,
}) => {
  await scriptedCourse(page);
  await menu(page, 'Export as outline…');
  const exportDialog = page.getByRole('dialog', { name: 'The course as an outline' });
  const exported = JSON.parse(await exportDialog.getByRole('textbox').inputValue()) as {
    slides: ExportedSlide[];
  };
  await exportDialog.getByRole('button', { name: 'Close' }).first().click();
  const slide = exported.slides.find((s) => s.script?.[0]?.code === 'S01_01');
  if (!slide) throw new Error('no scripted slide');
  // A heading and a paragraph in each point, longer in Arabic: words the author asked for.
  const point = (n: number) => ({
    en: `Point ${n}: check before you click. Look at the whole address, then hover over the link to see where it goes.`,
    ar: `النقطة ${n}: تحقّق قبل أن تنقر. انظر إلى العنوان كاملاً، ثم مرّر المؤشر فوق الرابط لترى إلى أين يأخذك، وإن شككت فاسأل فريق الدعم الفني قبل أن تفعل أي شيء.`,
    icon: 'lock',
    edited: true,
  });
  Object.assign(slide, {
    layout: 'titleTwoColumns',
    points: [point(1), point(2), point(3)],
    secondColumn: [point(4), point(5)],
  });
  const build = async (outline: unknown) => {
    await menu(page, 'Import outline…');
    const dialog = page.getByRole('dialog', { name: 'Import an outline' });
    await dialog.getByLabel('The outline').fill(JSON.stringify(outline));
    await dialog.getByRole('button', { name: 'Check' }).click();
    return dialog;
  };
  const dialog = await build(exported);
  await expect(dialog.getByRole('status')).toHaveText('Ready to build 1 slide.');
  for (const box of await dialog.getByRole('checkbox').all()) await box.check();
  await dialog.getByRole('button', { name: 'Build 1 slide' }).click();
  await page
    .getByRole('dialog', { name: 'Check the text against the script' })
    .getByRole('button', { name: 'Close' })
    .last()
    .click();

  // In each language: no text runs out of its box, and each column's rows don't overlap.
  const stage = page.locator('.haoua-editor-stage');
  const outlined = page.locator('[role="application"]').locator('..').locator('[data-overflow]');
  for (const words of ['Point', 'النقطة']) {
    await expect(stage).toContainText(`${words} 1`);
    await expect(outlined).toHaveCount(0);
    for (const column of [
      [1, 2, 3],
      [4, 5],
    ]) {
      const boxes = [];
      for (const n of column) {
        const row = stage
          .locator('[data-object-id]')
          .filter({ hasText: `${words} ${n}:` })
          .last();
        boxes.push(await row.boundingBox());
      }
      for (let i = 1; i < boxes.length; i++) {
        const above = boxes[i - 1];
        if (!above || !boxes[i]) throw new Error('a row is missing');
        expect(boxes[i]?.y ?? 0).toBeGreaterThanOrEqual(above.y + above.height - 1);
      }
    }
    await page.keyboard.press('F8');
  }

  // Too much for the layout even at the smallest size: said before Build, per language.
  const crowded = structuredClone(exported);
  const again = crowded.slides.find((s) => s.id === slide.id);
  delete again?.secondColumn;
  Object.assign(again ?? {}, {
    layout: 'titleAndBody',
    points: Array.from({ length: 8 }, (_, index) => ({
      ...point(index + 1),
      en: point(index + 1).en.repeat(3),
      ar: point(index + 1).ar.repeat(3),
    })),
  });
  const second = await build(crowded);
  await expect(second).toContainText(
    "the points don't fit in Arabic, even at the smallest size. Use fewer or shorter points, or move details to reveal layers.",
  );
});
