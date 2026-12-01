import { expect, test } from '@playwright/test';
import { attempt, exitActivity, launch, login, playToResult } from './moodle';
import { MOODLE_URL, moodleReport, screenshotPath } from './moodle-cli.mjs';

// The SCORM 1.2 build of the sample in the same Moodle (decision 37): the standard Moodle's
// Interactions report reads. Screenshots for the admins to compare with the 2004 ones.

let cmid: number;

test.beforeAll(() => {
  cmid = moodleReport('haoua-scorm12').cmid;
});

const learner = (username: string) => moodleReport('haoua-scorm12').learners[username];

test('SCORM 1.2, English: passed, 100, the answer reported as a letter', async ({ page }) => {
  await login(page, 'en12');
  const course = await launch(page, cmid);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);

  const report = learner('en12');
  const { elements, interactions } = attempt(report);
  expect(elements['cmi.core.lesson_status']).toBe('passed');
  expect(Number(elements['cmi.core.score.raw'])).toBe(100);
  expect(interactions[0]).toMatchObject({ id: 'Q01', student_response: 'c', result: 'correct' });
  expect(report?.completion).toMatch(/^complete/);
  expect(Number(report?.grade)).toBe(100);
});

test('SCORM 1.2, Arabic: a wrong answer, then a pass after Try again', async ({ page }) => {
  await login(page, 'ar12');
  const course = await launch(page, cmid);
  await playToResult(course, 'ar', false);
  await course.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await course.getByRole('radio', { name: /الإبلاغ عن الرسالة/ }).check();
  await course.getByRole('button', { name: 'إرسال' }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: 'متابعة' }).click();
  await expect(course.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  await exitActivity(page);

  const { elements, interactions } = attempt(learner('ar12'));
  expect(elements['cmi.core.lesson_status']).toBe('passed');
  expect(interactions.map((i) => [i?.student_response, i?.result])).toEqual([
    ['b', 'wrong'],
    ['c', 'correct'],
  ]);
});

test('SCORM 1.2: a relaunch after a pass, and a worse retake, keep the pass', async ({ page }) => {
  await login(page, 'rel12');
  let course = await launch(page, cmid);
  await playToResult(course, 'en', true);
  await exitActivity(page);
  course = await launch(page, cmid);
  // Moodle hands SCORM 1.2 courses their data back, so the learner may be asked to continue.
  const startOver = course.getByRole('dialog').getByRole('button', { name: 'Start over' });
  if (await startOver.isVisible({ timeout: 3000 }).catch(() => false)) await startOver.click();
  await playToResult(course, 'en', false);
  await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
  await exitActivity(page);

  const report = learner('rel12');
  const { elements } = attempt(report);
  expect(Object.keys(report?.attempts ?? {})).toEqual(['1']);
  expect(elements['cmi.core.lesson_status']).toBe('passed');
  expect(Number(elements['cmi.core.score.raw'])).toBe(100);
});

test('SCORM 1.2 in Moodle reports: the Interactions report and an attempt', async ({ page }) => {
  const report = moodleReport('haoua-scorm12');
  const ar12 = report.learners.ar12;
  if (!ar12) throw new Error('the Arabic test left no attempt');
  await login(page, 'admin', 'test');
  // Only learners with attempts (attemptsmode=1): the whole class runs past the first page.
  await page.goto(`${MOODLE_URL}/mod/scorm/report.php?id=${cmid}&mode=interactions&attemptsmode=1`);
  // SCORM 1.2 answers fill the report's columns.
  const table = page.locator('table#attempts');
  await expect(table).toContainText('Q01');
  await expect(table).toContainText('correct');
  await page.screenshot({
    path: screenshotPath('scorm12-interactions-report.png'),
    fullPage: true,
  });

  const at = `id=${cmid}&user=${ar12.userid}&scoid=${report.scoid}&attempt=1`;
  await page.goto(
    `${MOODLE_URL}/mod/scorm/report/userreportinteractions.php?${at}&mode=interactions`,
  );
  await page.screenshot({
    path: screenshotPath('scorm12-learner-interactions.png'),
    fullPage: true,
  });
  await page.goto(`${MOODLE_URL}/mod/scorm/report/userreporttracks.php?${at}&mode=interactions`);
  await expect(page.locator('#region-main')).toContainText('cmi.core.lesson_status');
  await page.screenshot({ path: screenshotPath('scorm12-attempt-details.png'), fullPage: true });
});
