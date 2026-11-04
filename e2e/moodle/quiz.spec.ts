import { expect, type FrameLocator, test } from '@playwright/test';
import { ANSWERS, attempt, exitActivity, launch, login, WORDS } from './moodle';
import { moodleReport, screenshotPath } from './moodle-cli.mjs';

// Stage V (ADR 0026): the quiz build of the sample (scripts/moodle/moodle.mjs) in both
// standards. "Three warning signs" is a graded slide (Q02, right once the sender's sign is
// opened), and Q03 is multiple response (A, B and D). What Moodle stores for each, in each
// standard's own format: SCORM 2004 choice IDs separated by [,], SCORM 1.2 letters separated by
// commas.

/** Plays the quiz build in English, every answer right. */
async function playQuiz(course: FrameLocator) {
  const words = WORDS.en;
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  // The graded slide: open the sender's sign, then Next grades it.
  await course.getByRole('button', { name: 'Sender address' }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('radio', { name: ANSWERS.en.right }).check();
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
  // Multiple response: three boxes ticked.
  for (const name of [/^Click the link/, /^Reply to the email/, /^Forward the email/]) {
    await course.getByRole('checkbox', { name }).check();
  }
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
}

/** An interaction's first right answer, however this Moodle stores its key. */
function pattern(interaction: Record<string, string> | undefined): string | undefined {
  const key = Object.keys(interaction ?? {}).find((name) =>
    /^correct_responses[._]0\.pattern$/.test(name),
  );
  return key ? interaction?.[key] : undefined;
}

test('SCORM 2004: multiple response as choice IDs separated by [,], and the graded slide', async ({
  page,
}) => {
  const activity = moodleReport('quiz-2004');
  await login(page, 'quiz04');
  const course = await launch(page, activity.cmid);
  await playQuiz(course);
  await page.screenshot({ path: screenshotPath('quiz-2004-result.png') });
  await exitActivity(page);

  const { elements, interactions } = attempt(moodleReport('quiz-2004').learners.quiz04);
  expect(elements['cmi.success_status']).toBe('passed');
  expect(Number(elements['cmi.score.raw'])).toBe(100);
  const byId = Object.fromEntries(interactions.map((i) => [i?.id, i]));
  expect(byId.Q02).toMatchObject({ type: 'choice', learner_response: 'Q02_1', result: 'correct' });
  expect(pattern(byId.Q02)).toBe('Q02_1');
  expect(byId.Q01).toMatchObject({ learner_response: 'Q01_C', result: 'correct' });
  expect(byId.Q03).toMatchObject({
    type: 'choice',
    learner_response: 'Q03_A[,]Q03_B[,]Q03_D',
    result: 'correct',
  });
  expect(pattern(byId.Q03)).toBe('Q03_A[,]Q03_B[,]Q03_D');
});

test('SCORM 1.2: multiple response as letters separated by commas, and the graded slide', async ({
  page,
}) => {
  const activity = moodleReport('quiz-12');
  await login(page, 'quiz12');
  const course = await launch(page, activity.cmid);
  await playQuiz(course);
  await exitActivity(page);

  const { elements, interactions } = attempt(moodleReport('quiz-12').learners.quiz12);
  expect(elements['cmi.core.lesson_status']).toBe('passed');
  const byId = Object.fromEntries(interactions.map((i) => [i?.id, i]));
  expect(byId.Q02).toMatchObject({ type: 'choice', student_response: 'a', result: 'correct' });
  expect(pattern(byId.Q02)).toBe('a');
  expect(byId.Q01).toMatchObject({ student_response: 'c', result: 'correct' });
  expect(byId.Q03).toMatchObject({ type: 'choice', student_response: 'a,b,d', result: 'correct' });
  expect(pattern(byId.Q03)).toBe('a,b,d');
});
