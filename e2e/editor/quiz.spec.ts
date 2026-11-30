import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Quiz authoring (stage G): question and result slides from the New slide menu, the
// Question and Result forms in the side panel, reporting IDs, and a check in the preview.

const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );
const form = (page: Page) => page.locator('[data-question-panel]');
const choice = (page: Page, letter: string) =>
  form(page).getByRole('group', { name: `Choice ${letter}` });
const player = (page: Page) => page.frameLocator('iframe[title="Course preview"]');
const log = (page: Page) => page.getByRole('complementary', { name: 'LMS log' });

async function newSlide(page: Page, kind: string) {
  await page.getByRole('button', { name: 'More kinds of slide' }).click();
  await page.getByRole('menuitem', { name: kind }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** Types into a field and leaves it, which is when the editor saves it. */
async function type(field: ReturnType<Page['getByLabel']>, text: string) {
  await field.fill(text);
  await field.press('Tab');
}

test('a multiple-choice question: write the choices in both languages and pick the right one', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'Multiple choice question');
  // After the sample's question, with the next reporting ID, open on its form.
  await expect(slides(page)).toHaveCount(6);
  await expect(slides(page).nth(4)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Question', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(form(page).getByRole('group', { name: /^Choice / })).toHaveCount(4);
  // Empty choices say so on the stage, rather than looking broken.
  await expect(page.locator('.haoua-editor-stage .haoua-choice-placeholder').first()).toHaveText(
    'Choice A: type it in the Question tab',
  );
  await expect(form(page)).toContainText('Pick the right answer');

  await type(choice(page, 'A').getByLabel('Text in English'), 'Delete it');
  await type(choice(page, 'A').getByLabel('Text in Arabic'), 'احذفها');
  await type(choice(page, 'B').getByLabel('Text in English'), 'Report it');
  await type(choice(page, 'B').getByLabel('Text in Arabic'), 'أبلغ عنها');
  await choice(page, 'B').getByRole('radio', { name: 'Right answer' }).check();
  await expect(form(page)).not.toContainText('Pick the right answer');
  // Two choices are enough: delete C and D.
  await choice(page, 'D').getByRole('button', { name: 'Delete Choice D' }).click();
  await choice(page, 'C').getByRole('button', { name: 'Delete Choice C' }).click();
  await expect(form(page).getByRole('group', { name: /^Choice / })).toHaveCount(2);
  await expect(choice(page, 'B').getByRole('button', { name: 'Delete Choice B' })).toBeDisabled();
  // The text of each choice, without the hidden words of its ✓/✗ mark.
  await expect(
    page.locator('.haoua-editor-stage .haoua-choice > span:not(.haoua-choice-mark)'),
  ).toHaveText(['Delete it', 'Report it']);

  // In the preview, the right answer is reported by its reporting IDs.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page).getByRole('radio', { name: 'Report it' }).check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await expect(log(page)).toContainText('Answer to Q02: Q02_B, correct (in English)');
  await expect(player(page).locator('.haoua-layer[role="dialog"]')).toContainText('Correct.');
});

test('a multiple response question: tick the right answers; all of them are needed', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'Multiple response question');
  await expect(form(page)).toContainText('Multiple response question');
  await expect(form(page).getByLabel('Right answers')).toHaveValue('multipleResponse');
  await expect(form(page)).toContainText('Tick the right answers');
  for (const [letter, en] of [
    ['A', 'Check the sender'],
    ['B', 'Click the link'],
    ['C', 'Report it'],
  ] as const) {
    await type(choice(page, letter).getByLabel('Text in English'), en);
  }
  await choice(page, 'D').getByRole('button', { name: 'Delete Choice D' }).click();
  await choice(page, 'A').getByRole('checkbox', { name: 'Right answer' }).check();
  await choice(page, 'C').getByRole('checkbox', { name: 'Right answer' }).check();
  await expect(form(page)).not.toContainText('Tick the right answers');

  // Learners tick boxes; both right ones together are reported, separated as SCORM wants.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page).getByRole('checkbox', { name: 'Report it' }).check();
  await player(page).getByRole('checkbox', { name: 'Check the sender' }).check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await expect(log(page)).toContainText('Answer to Q02: Q02_A, Q02_C, correct (in English)');
});

test('a multiple choice question becomes multiple response, keeping its right answer', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'Multiple choice question');
  await choice(page, 'B').getByRole('radio', { name: 'Right answer' }).check();
  await form(page).getByLabel('Right answers').selectOption('multipleResponse');
  await expect(choice(page, 'B').getByRole('checkbox', { name: 'Right answer' })).toBeChecked();
  await expect(choice(page, 'A').getByRole('checkbox', { name: 'Right answer' })).not.toBeChecked();
});

test('a true/false question keeps True and False, reported as true and false', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'True/false question');
  await expect(form(page)).toContainText('True/false question');
  await expect(choice(page, 'A').getByLabel('Text in English')).toHaveValue('True');
  await expect(choice(page, 'B').getByLabel('Text in Arabic')).toHaveValue('خطأ');
  await expect(form(page).getByRole('button', { name: 'Add a choice' })).toHaveCount(0);
  await expect(form(page).getByLabel('Shuffle the choices')).toHaveCount(0);
  await form(page).getByText('Reporting IDs (advanced)').click();
  await expect(form(page).getByLabel('Choice A ID')).toHaveValue('true');
  await expect(form(page).getByLabel('Choice A ID')).toBeDisabled();
});

test('reporting IDs: renaming the question carries its choices; bad IDs are explained', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await page.getByRole('tab', { name: 'Question', exact: true }).click();
  await form(page).getByText('Reporting IDs (advanced)').click();
  const questionId = form(page).getByLabel('Question ID');
  await expect(questionId).toHaveValue('Q01');

  await type(questionId, 'سؤال');
  await expect(form(page).getByRole('alert')).toContainText('Use only letters A to Z');
  await type(questionId, 'PHISH-01');
  await expect(form(page).getByRole('alert')).toHaveCount(0);
  await expect(form(page).getByLabel('Choice C ID')).toHaveValue('PHISH-01_C');

  await type(form(page).getByLabel('Choice A ID'), 'PHISH-01_C');
  await expect(form(page).getByRole('alert')).toContainText('already uses this ID');
});

test('a new question’s ID gets a label from its English text, once', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'Multiple choice question');
  await form(page).getByText('Reporting IDs (advanced)').click();
  const questionId = form(page).getByLabel('Question ID');
  await expect(questionId).toHaveValue('Q02');

  // Write the question in its box on the stage, then leave the box.
  const stage = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!stage) throw new Error('stage not visible');
  const scale = stage.width / 1280;
  await page.mouse.dblclick(stage.x + 300 * scale, stage.y + 120 * scale);
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await page.keyboard.type('You receive an email from Technical support. What do you do?');
  await page.keyboard.press('Escape');
  await expect(questionId).toHaveValue('Q02_receive_email_technical');
  await expect(form(page).getByLabel('Choice A ID')).toHaveValue('Q02_A');

  // Changing the text later keeps the ID.
  await page.mouse.dblclick(stage.x + 300 * scale, stage.y + 120 * scale);
  await expect(page.locator('[data-text-editor] .ProseMirror')).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Which link is safe?');
  await page.keyboard.press('Escape');
  await expect(questionId).toHaveValue('Q02_receive_email_technical');
});

test('feedback layers are picked from the slide, and a deleted one is forgotten', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await page.getByRole('tab', { name: 'Question', exact: true }).click();
  const whenRight = form(page).getByLabel('When the answer is right, show');
  await expect(whenRight.locator('option:checked')).toHaveText('Correct');
  await page.getByRole('option', { name: /^Correct,/ }).click();
  await page.getByRole('button', { name: 'Delete layer' }).click();
  await expect(whenRight.locator('option:checked')).toHaveText('No layer');
  await page.keyboard.press('Control+z');
  await expect(whenRight.locator('option:checked')).toHaveText('Correct');
});

test('a result slide: its questions, its pass mark and its layers', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(4).click();
  await page.getByRole('tab', { name: 'Result' }).click();
  const panel = page.locator('[data-result-panel]');
  await expect(panel).toContainText('Questions it scores: 1.');
  await expect(panel.getByRole('checkbox', { name: /^Slide 4: / })).toBeChecked();
  await expect(
    panel.getByLabel('When the learner fails, show').locator('option:checked'),
  ).toHaveText('Failed');

  // Delete it, and a new one can be added, with the Passed and Failed layers made for it.
  await slides(page).nth(4).focus();
  await page.keyboard.press('Delete');
  await expect(slides(page)).toHaveCount(4);
  await slides(page).nth(3).click();
  await newSlide(page, 'Result slide');
  await expect(slides(page)).toHaveCount(5);
  await expect(page.getByRole('tab', { name: 'Result' })).toHaveAttribute('aria-selected', 'true');
  await expect(
    page
      .locator('[data-result-panel]')
      .getByLabel('When the learner passes, show')
      .locator('option:checked'),
  ).toHaveText('Passed');
  await expect(page.locator('.haoua-editor-stage')).toContainText('Your score:');
});

test('several result slides: each scores its own questions, and one reports to the LMS', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // A question and a result slide of its own before the sample's question.
  await slides(page).nth(2).click();
  await newSlide(page, 'True/false question');
  await newSlide(page, 'Result slide');
  await expect(slides(page)).toHaveCount(7);
  const panel = page.locator('[data-result-panel]');
  await expect(panel.getByRole('checkbox', { name: /^Slide 4: / })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: /^Slide 6: / })).not.toBeChecked();
  await expect(panel).toContainText('another result slide reports to the LMS');

  // The last one scores only the question after the new result slide.
  await slides(page).nth(6).click();
  await page.getByRole('tab', { name: 'Result' }).click();
  await expect(panel.getByRole('checkbox', { name: /^Slide 4: / })).not.toBeChecked();
  await expect(panel.getByRole('checkbox', { name: /^Slide 6: / })).toBeChecked();
  await expect(panel).toContainText('Its result goes to the LMS');
  // A chosen set, and back to the default.
  await panel.getByRole('checkbox', { name: /^Slide 4: / }).check();
  await expect(panel).toContainText('Questions it scores: 2.');
  await panel
    .getByRole('button', { name: 'Score the questions since the last result slide' })
    .click();
  await expect(panel).toContainText('Questions it scores: 1.');

  // Course settings choose which result reports.
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings.getByRole('tab', { name: 'Quiz' }).click();
  const reported = settings.getByLabel('Result reported to the LMS');
  await expect(reported.locator('option:checked')).toHaveText('The last result slide');
  await reported.selectOption({ label: 'Slide 5: Your result' });
  await page.keyboard.press('Escape');
  await expect(panel).toContainText('another result slide reports to the LMS');
});

test('Review quiz on a result slide goes through the answers, right ones marked', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // A new result slide, with its Review quiz button, right after the sample's question.
  await slides(page).nth(3).click();
  await newSlide(page, 'Result slide');
  await expect(page.locator('.haoua-editor-stage')).toContainText('Review quiz');
  await slides(page).nth(3).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page)
    .getByRole('radio', { name: /^Click the link/ })
    .check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await player(page).locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await player(page).getByRole('button', { name: 'Review quiz' }).click();

  const review = player(page).getByRole('status').filter({ hasText: 'incorrect' });
  await expect(review).toHaveText('Your answer to this question was incorrect.');
  await expect(player(page).getByRole('radio', { name: /^Click the link/ })).toBeChecked();
  await expect(player(page).getByRole('radio', { name: /^Click the link/ })).toBeDisabled();
  // The right answer is marked too (Show the right answers in review is on by default).
  await expect(
    player(page).locator('.haoua-choice[data-result="right"]', { hasText: 'Report the email' }),
  ).toBeVisible();
  await expect(player(page).getByRole('button', { name: 'Submit' })).toBeHidden();
  await player(page).getByRole('button', { name: 'Next' }).click();
  await expect(player(page).getByRole('button', { name: 'Review quiz' })).toBeVisible();
  await expect(review).toHaveCount(0);
});

test('a graded slide: any slide scored by conditions, reported by the ones that held', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(2).click();
  await page.getByRole('tab', { name: 'Properties' }).click();
  await page.getByRole('button', { name: 'Grade this slide as a question' }).click();
  const graded = page.locator('[data-graded]');
  await expect(graded).toContainText('Graded slide');
  await expect(graded).toContainText('Add a condition');
  await graded.getByRole('button', { name: 'Add a condition' }).click();
  await graded.getByLabel('What condition 1 tests').selectOption({ label: 'Sender hotspot' });
  await graded.getByLabel('Value for condition 1').selectOption({ label: 'Visited' });
  await expect(graded).not.toContainText('Add a condition:');
  await graded.getByText('Reporting IDs (advanced)').click();
  await expect(graded.locator('[data-condition-ids]')).toContainText('Q02_1');

  // Next grades the slide before going on.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page).getByRole('button', { name: 'Sender address' }).click();
  await player(page).getByRole('button', { name: 'Next' }).click();
  await expect(log(page)).toContainText('Answer to Q02: Q02_1, correct (in English)');
  await page.getByRole('button', { name: 'Close preview' }).click();

  // And back to a plain slide.
  await graded.getByRole('button', { name: 'Stop grading this slide' }).click();
  await expect(page.getByRole('tab', { name: 'Question', exact: true })).toHaveCount(0);
});

test('attempts allowed: after the last failed attempt, no Try again (Phase 5)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(4).click();
  await page.getByRole('tab', { name: 'Result', exact: true }).click();
  await page.locator('[data-result-panel]').getByLabel('Attempts allowed').selectOption('1');

  await slides(page).nth(3).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page)
    .getByRole('radio', { name: /Reply to the email/ })
    .check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await player(page).locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  const stage = player(page).locator('.haoua-stage');
  await expect(stage.locator('.haoua-no-attempts')).toBeVisible();
  await expect(stage.locator('.haoua-no-attempts')).toHaveText('You have no attempts left.');
  await expect(stage.getByRole('button', { name: 'Try again' })).toBeHidden();
  await expect(log(page)).toContainText('failed');
});

test('a time limit without more time needs a reason in both languages (Phase 5)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(4).click();
  await page.getByRole('tab', { name: 'Result', exact: true }).click();
  const panel = page.locator('[data-result-panel]');
  await panel.getByLabel('This quiz has a time limit').check();
  await expect(panel.getByLabel('Minutes')).toHaveValue('10');
  await expect(panel.getByLabel('Let learners ask for more time')).toBeChecked();
  await panel.getByLabel('Let learners ask for more time').uncheck();
  await type(panel.getByLabel('Why it can’t be extended, in English'), 'It is a timed test.');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const errors = page.getByRole('dialog').locator('[data-issues="error"]');
  await expect(errors).toContainText('doesn’t say why in Arabic');
});

test('a drag and drop question: places and items in the Question tab, answered by keyboard (Phase 5)', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await slides(page).nth(3).click();
  await newSlide(page, 'Drag and drop question');
  const panel = form(page);
  await expect(panel).toContainText('Drag and drop question');
  const place = (n: number) => panel.getByRole('group', { name: `Place ${n}` });
  const item = (n: number) => panel.getByRole('group', { name: `Item ${n}` });
  await type(place(1).getByLabel('Text in English'), 'Report');
  await type(place(1).getByLabel('Text in Arabic'), 'إبلاغ');
  await type(place(2).getByLabel('Text in English'), 'Delete');
  await type(place(2).getByLabel('Text in Arabic'), 'حذف');
  for (const [n, en, ar] of [
    [1, 'Prize email', 'رسالة جائزة'],
    [2, 'Invoice from a stranger', 'فاتورة من مجهول'],
    [3, 'Team lunch', 'غداء الفريق'],
  ] as const) {
    await type(item(n).getByLabel('Text in English'), en);
    await type(item(n).getByLabel('Text in Arabic'), ar);
  }
  await item(1).getByLabel('Goes in').selectOption({ label: 'Report' });
  await item(2).getByLabel('Goes in').selectOption({ label: 'Report' });

  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const frame = player(page);
  for (const name of ['Prize email', 'Invoice from a stranger']) {
    await frame.getByRole('button', { name }).focus();
    // Picked up, the first place (Report) has focus; Enter puts it there.
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
  }
  await frame.getByRole('button', { name: 'Submit' }).click();
  await expect(log(page)).toContainText(/Answer to Q02: .*correct/);
});
