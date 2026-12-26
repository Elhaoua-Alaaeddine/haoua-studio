import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Question banks and draw slides (Phase 5, stage 5B1, ADR 0041): banks in a tab beside the
// slide list, questions written there as anywhere, and a draw slide that asks some of them.

const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );
const form = (page: Page) => page.locator('[data-question-panel]');
const choice = (page: Page, letter: string) =>
  form(page).getByRole('group', { name: `Choice ${letter}` });
const player = (page: Page) => page.frameLocator('iframe[title="Course preview"]');
const log = (page: Page) => page.getByRole('complementary', { name: 'LMS log' });
const bank = (page: Page) => page.getByRole('region', { name: /^Question bank / });

async function type(field: ReturnType<Page['getByLabel']>, text: string) {
  await field.fill(text);
  await field.press('Tab');
}

/** A question in the bank, its right answer "Report it". */
async function addQuestion(page: Page) {
  await bank(page).getByRole('button', { name: 'Multiple choice' }).click();
  await expect(page.getByRole('tab', { name: 'Question', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await type(choice(page, 'A').getByLabel('Text in English', { exact: true }), 'Delete it');
  await type(choice(page, 'B').getByLabel('Text in English', { exact: true }), 'Report it');
  await choice(page, 'B').getByRole('radio', { name: 'Right answer' }).check();
  await choice(page, 'D').getByRole('button', { name: 'Delete Choice D' }).click();
  await choice(page, 'C').getByRole('button', { name: 'Delete Choice C' }).click();
}

test('a bank’s questions stay out of the slide list; a draw slide asks them in its place', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await expect(slides(page)).toHaveCount(5);
  await page.getByRole('tab', { name: 'Question banks' }).click();
  await expect(page.locator('[data-bank-panel]')).toContainText('No question banks yet');
  await page.getByRole('button', { name: 'New bank' }).click();
  await expect(bank(page)).toHaveCount(1);
  await type(bank(page).getByLabel('Bank name', { exact: true }), 'Phishing basics');
  await expect(bank(page)).toHaveAccessibleName('Question bank Phishing basics');

  await addQuestion(page);
  await addQuestion(page);
  await expect(bank(page)).toContainText('2 questions');

  // Back in the slide list, the bank's questions aren't there.
  await page.getByRole('tab', { name: 'Slides', exact: true }).click();
  await expect(slides(page)).toHaveCount(5);
  await slides(page).nth(0).click();
  await page.getByRole('button', { name: 'More slide types' }).click();
  await page.getByRole('menuitem', { name: 'Bank questions' }).click();
  await expect(slides(page)).toHaveCount(6);
  await expect(page.getByRole('tab', { name: 'Draw' })).toHaveAttribute('aria-selected', 'true');
  const draw = page.locator('[data-draw-panel]');
  await expect(draw).toContainText('Learners get 2 questions here');
  await expect(draw.getByLabel('From the bank', { exact: true })).toHaveValue(/.+/);
  await expect(page.locator('[data-draw-banner]')).toContainText(
    'Learners get 2 drawn questions here',
  );

  // Ask one of the two.
  await draw.getByLabel('How many (of 2)', { exact: true }).fill('1');
  await draw.getByLabel('How many (of 2)', { exact: true }).press('Tab');
  await expect(draw).toContainText('Learners get 1 question here');

  // In the preview, one of the bank's questions, drawn at random, plays in the draw slide's
  // place.
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(player(page).getByRole('radio', { name: 'Report it' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText(/Slide [12] of the bank “Phishing basics”/);
  await player(page).getByRole('radio', { name: 'Report it' }).check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await expect(log(page)).toContainText(/Answer to Q0\d: Q0\d_B, correct/);
});

test('a question moves into a bank from the slide list and back, and a bank can be copied', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('tab', { name: 'Question banks' }).click();
  await page.getByRole('button', { name: 'New bank' }).click();
  await type(bank(page).getByLabel('Bank name', { exact: true }), 'Basics');
  await page.getByRole('tab', { name: 'Slides', exact: true }).click();

  // The sample's question slide is the fourth.
  await slides(page).nth(3).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to “Basics”' }).click();
  // The question is selected, now in the bank, so the banks show.
  await expect(page.getByRole('tab', { name: 'Question banks' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(bank(page)).toContainText('1 question');

  await page.getByRole('tab', { name: 'Slides', exact: true }).click();
  await expect(slides(page)).toHaveCount(4);
  await page.getByRole('tab', { name: 'Question banks' }).click();
  await bank(page).getByRole('button', { name: 'Copy bank' }).click();
  await page.getByRole('button', { name: 'Paste as bank' }).click();
  await expect(bank(page)).toHaveCount(2);
  await expect(bank(page).nth(1).getByLabel('Bank name', { exact: true })).toHaveValue('Basics');

  await bank(page)
    .first()
    .getByRole('button', { name: 'Move question 1 to the slide list' })
    .click();
  await page.getByRole('tab', { name: 'Slides', exact: true }).click();
  await expect(slides(page)).toHaveCount(5);
  await expect(bank(page)).toHaveCount(0);
});
