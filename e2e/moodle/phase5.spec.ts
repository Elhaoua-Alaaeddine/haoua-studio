import { expect, test } from '@playwright/test';
import { playPhase5 as play, submitAndGo } from '../phase5';
import { ANSWERS, attempt, exitActivity, launch, login, WORDS } from './moodle';
import { MOODLE_URL, moodleReport, screenshotPath } from './moodle-cli.mjs';

// Phase 5's quizzes in Moodle (30 Nov follow-up, ADR 0041): the "phase5" build of the sample
// (scripts/phase5-builds.mjs) with one question of each new kind and a draw from a bank, and
// the "limits" build with two attempts and a ten-minute time limit, in both SCORM versions.
// What Moodle stores for each, in each standard's own format, and its Interactions report.

const words = WORDS.en;

/** An interaction's first right answer, however this Moodle stores its key. */
function pattern(interaction: Record<string, string> | undefined): string | undefined {
  const key = Object.keys(interaction ?? {}).find((name) =>
    /^correct_responses[._]0\.pattern$/.test(name),
  );
  return key ? interaction?.[key] : undefined;
}

test('SCORM 2004: each new kind in its own format, and the drawn question by its own ID', async ({
  page,
}) => {
  await login(page, 'p5x04');
  const course = await launch(page, moodleReport('phase5-2004').cmid);
  await play(page, course);
  await page.screenshot({ path: screenshotPath('phase5-2004-result.png') });
  await exitActivity(page);

  const { elements, interactions } = attempt(moodleReport('phase5-2004').learners.p5x04);
  expect(elements['cmi.success_status']).toBe('passed');
  expect(Number(elements['cmi.score.raw'])).toBe(100);
  const byId = Object.fromEntries(interactions.map((i) => [i?.id, i]));
  const pairs = (q: string) =>
    `${q}_A[.]${q}_2[,]${q}_B[.]${q}_2[,]${q}_C[.]${q}_1[,]${q}_D[.]${q}_2`;
  for (const q of ['Q04', 'Q05']) {
    expect(byId[q]).toMatchObject({
      type: 'matching',
      learner_response: pairs(q),
      result: 'correct',
    });
    expect(pattern(byId[q])).toBe(pairs(q));
  }
  expect(byId.Q06).toMatchObject({
    type: 'sequencing',
    learner_response: 'Q06_A[,]Q06_B[,]Q06_C[,]Q06_D',
    result: 'correct',
  });
  expect(byId.Q07).toMatchObject({
    type: 'fill-in',
    learner_response: '{lang=en}Phishing',
    result: 'correct',
  });
  expect(pattern(byId.Q07)).toBe('{case_matters=false}{lang=en}phishing');
  expect(byId.Q08).toMatchObject({ type: 'numeric', learner_response: '24', result: 'correct' });
  expect(pattern(byId.Q08)).toBe('24[:]24');
  // One of the bank's questions, never both.
  const drawn = interactions.filter((i) => /^B0[12]$/.test(i?.id ?? ''));
  expect(drawn).toHaveLength(1);
  expect(drawn[0]).toMatchObject({ type: 'choice', result: 'correct' });
});

test('SCORM 1.2: single characters for matching and sequencing, typed words and the number', async ({
  page,
}) => {
  await login(page, 'p5x12');
  const course = await launch(page, moodleReport('phase5-12').cmid);
  await play(page, course);
  await exitActivity(page);

  const report = moodleReport('phase5-12');
  const { elements, interactions } = attempt(report.learners.p5x12);
  expect(elements['cmi.core.lesson_status']).toBe('passed');
  const byId = Object.fromEntries(interactions.map((i) => [i?.id, i]));
  for (const q of ['Q04', 'Q05']) {
    expect(byId[q]).toMatchObject({
      type: 'matching',
      student_response: 'a.2,b.2,c.1,d.2',
      result: 'correct',
    });
    expect(pattern(byId[q])).toBe('a.2,b.2,c.1,d.2');
  }
  expect(byId.Q06).toMatchObject({
    type: 'sequencing',
    student_response: 'a,b,c,d',
    result: 'correct',
  });
  expect(pattern(byId.Q06)).toBe('a,b,c,d');
  expect(byId.Q07).toMatchObject({
    type: 'fill-in',
    student_response: 'Phishing',
    result: 'correct',
  });
  expect(byId.Q08).toMatchObject({ type: 'numeric', student_response: '24', result: 'correct' });
  expect(pattern(byId.Q08)).toBe('24');

  // Moodle's Interactions report reads SCORM 1.2's answers into its columns. Only learners
  // with attempts (attemptsmode=1): the whole class runs past the report's first page.
  await login(page, 'admin', 'test');
  await page.goto(
    `${MOODLE_URL}/mod/scorm/report.php?id=${report.cmid}&mode=interactions&attemptsmode=1`,
  );
  const table = page.locator('table#attempts');
  for (const q of ['Q04', 'Q05', 'Q06', 'Q07', 'Q08']) await expect(table).toContainText(q);
  await expect(table).toContainText('a.2,b.2,c.1,d.2');
  await expect(table).toContainText('a,b,c,d');
  await page.screenshot({
    path: screenshotPath('phase5-12-interactions-report.png'),
    fullPage: true,
  });
});

for (const [standard, learner] of [
  ['2004', 'lim04'],
  ['12', 'lim12'],
] as const) {
  test(`SCORM ${standard === '12' ? '1.2' : '2004'}: two attempts and a time limit; the last fail leaves no Try again`, async ({
    page,
  }) => {
    const activity = `limits-${standard}`;
    await login(page, learner);
    const course = await launch(page, moodleReport(activity).cmid);
    await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
    await course.getByRole('button', { name: words.next }).click();
    await course.getByRole('button', { name: words.next }).click();
    await expect(course.locator('.haoua-clock')).toContainText('Time left');
    for (const attemptNumber of [1, 2]) {
      await course.getByRole('radio', { name: ANSWERS.en.wrong }).check();
      await submitAndGo(course);
      await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
      if (attemptNumber === 1) {
        await course.locator('.haoua-stage').getByRole('button', { name: 'Try again' }).click();
      }
    }
    await expect(course.locator('.haoua-no-attempts')).toHaveText('You have no attempts left.');
    await expect(
      course.locator('.haoua-stage').getByRole('button', { name: 'Try again' }),
    ).toBeHidden();
    await page.screenshot({ path: screenshotPath(`limits-${standard}-no-attempts.png`) });
    await exitActivity(page);

    const { elements } = attempt(moodleReport(activity).learners[learner]);
    if (standard === '12') expect(elements['cmi.core.lesson_status']).toBe('failed');
    else expect(elements['cmi.success_status']).toBe('failed');
  });
}
