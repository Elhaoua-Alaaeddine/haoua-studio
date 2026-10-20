import { expect, type FrameLocator, type Page, test } from '@playwright/test';
import {
  type LearnerReport,
  MOODLE_URL,
  MOODLE_VERSION,
  moodleReport,
  screenshotPath,
} from './moodle-cli.mjs';

// Checkpoint scenarios 1 to 7 (docs/verification/scorm-checkpoint.md) and relaunch after a
// pass, in a local Moodle (docs/verification/moodle.md). Each scenario has its own learner,
// so attempts never mix; the results are read back from Moodle's own tables.

// One worker runs them in file order: scenario 6 reads what scenario 2 recorded.

const PASSWORD = 'Learner-1!';
const WORDS = {
  en: { start: 'English', next: 'Next', submit: 'Submit', go: 'Continue' },
  ar: { start: 'العربية', next: 'التالي', submit: 'إرسال', go: 'متابعة' },
};
const ANSWERS = {
  en: { right: /Report the email/, wrong: /Reply to the email/ },
  ar: { right: /الإبلاغ عن الرسالة/, wrong: /الرد على الرسالة/ },
};

let main: number;
let newAttempt: number;

test.beforeAll(() => {
  main = moodleReport('haoua-main').cmid;
  newAttempt = moodleReport('haoua-newattempt').cmid;
});

async function login(page: Page, username: string, password = PASSWORD) {
  await page.context().clearCookies();
  await page.goto(`${MOODLE_URL}/login/index.php`);
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('#loginbtn').click();
  await expect(page.locator('#loginbtn')).toHaveCount(0);
}

/** Opens the activity and presses Enter; returns the course inside Moodle's player frame. */
async function launch(page: Page, cmid: number): Promise<FrameLocator> {
  await page.goto(`${MOODLE_URL}/mod/scorm/view.php?id=${cmid}`);
  // Enter (mode normal), not Preview (mode browse), which records nothing.
  await page.locator('#scormviewform button[value="normal"]').click();
  const course = page.frameLocator('#scorm_object');
  await expect(course.locator('.haoua-bar')).toBeVisible({ timeout: 30_000 });
  return course;
}

/** Leaves with Moodle's "Exit activity" button, as a learner would. */
async function exitActivity(page: Page) {
  // 4.5: a button back to the course. 5.3: a link back to the activity's page.
  await page
    .locator('a.btn-secondary[href*="/course/view.php"], a[href*="preventskip=1"]')
    .first()
    // Fails fast if a Moodle version changes the markup again.
    .click({ timeout: 15_000 });
  await page.waitForURL(/\/(course|mod\/scorm)\/view\.php/);
}

async function playToResult(course: FrameLocator, language: 'en' | 'ar', right: boolean) {
  const words = WORDS[language];
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('button', { name: words.next }).click();
  await answer(course, language, right);
}

async function answer(course: FrameLocator, language: 'en' | 'ar', right: boolean) {
  const words = WORDS[language];
  await course.getByRole('radio', { name: ANSWERS[language][right ? 'right' : 'wrong'] }).check();
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

/** The learner's elements in one attempt, with interactions as a list. */
function attempt(report: LearnerReport | undefined, number = 1) {
  const elements = report?.attempts[String(number)] ?? {};
  const interactions: Array<Record<string, string>> = [];
  for (const [key, value] of Object.entries(elements)) {
    // Moodle stores cmi.interactions.0.id as cmi.interactions_0.id.
    const match = /^cmi\.interactions[._](\d+)\.(.+)$/.exec(key);
    if (match?.[1] && match[2]) {
      const index = Number(match[1]);
      interactions[index] = { ...interactions[index], [match[2]]: value };
    }
  }
  return { elements, interactions };
}

const learner = (cmid: number, username: string) => {
  const report = moodleReport(cmid === main ? 'haoua-main' : 'haoua-newattempt');
  return report.learners[username];
};

test(`1. English, right answer: completed, passed, 100 (Moodle ${MOODLE_VERSION})`, async ({
  page,
}) => {
  await login(page, 'en1');
  const course = await launch(page, main);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);

  const report = learner(main, 'en1');
  const { elements, interactions } = attempt(report);
  expect(elements['cmi.completion_status']).toBe('completed');
  expect(elements['cmi.success_status']).toBe('passed');
  expect(Number(elements['cmi.score.raw'])).toBe(100);
  expect(report?.completion).toMatch(/^complete/);
  expect(Number(report?.grade)).toBe(100);
  expect(interactions[0]).toMatchObject({
    id: 'Q01',
    learner_response: 'Q01_C',
    result: 'correct',
  });
  expect(interactions[0]?.description).toMatch(/^\{lang=en\}You receive an email/);
});

test('2. Arabic chosen in the course: right to left, score in Arabic, Arabic interaction', async ({
  page,
}) => {
  await login(page, 'en2');
  const course = await launch(page, main);
  await course.locator('.haoua-stage').getByRole('button', { name: 'العربية' }).click();
  await expect(course.locator('html')).toHaveAttribute('dir', 'rtl');
  // The bar mirrors: Next is to the left of Previous.
  const next = await course.getByRole('button', { name: 'التالي' }).boundingBox();
  const previous = await course.getByRole('button', { name: 'السابق' }).boundingBox();
  expect((next?.x ?? 0) < (previous?.x ?? 0)).toBe(true);
  await course.getByRole('button', { name: 'التالي' }).click();
  await course.getByRole('button', { name: 'التالي' }).click();
  await answer(course, 'ar', true);
  // The player keeps "100%" in one direction with invisible marks around the sign.
  await expect(course.locator('.haoua-stage')).toContainText(/درجتك: 100[‎‏]*%/);
  await page.screenshot({ path: screenshotPath('scenario-2-arabic-result.png') });
  await exitActivity(page);

  const { elements, interactions } = attempt(learner(main, 'en2'));
  expect(elements['cmi.success_status']).toBe('passed');
  expect(interactions[0]?.description).toMatch(/^\{lang=ar\}تصلك رسالة بريد إلكتروني/);
});

test('3. Wrong answer fails; Try again; a later pass passes, with both answers recorded', async ({
  page,
}) => {
  await login(page, 'en3');
  const course = await launch(page, main);
  await playToResult(course, 'en', false);
  await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
  const failed = attempt(learner(main, 'en3'));
  expect(failed.elements['cmi.success_status']).toBe('failed');
  expect(failed.elements['cmi.completion_status']).toBe('completed');

  await course.getByRole('button', { name: 'Try again' }).click();
  await expect(course.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '4');
  await answer(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);

  const report = learner(main, 'en3');
  const { elements, interactions } = attempt(report);
  expect(elements['cmi.success_status']).toBe('passed');
  expect(interactions.map((i) => [i?.learner_response, i?.result])).toEqual([
    ['Q01_B', 'incorrect'],
    ['Q01_C', 'correct'],
  ]);
  expect(Object.keys(report?.attempts ?? {})).toEqual(['1']);
});

test('4. Resume: asked in Arabic, Continue returns to slide 3 with the tip open; Start over', async ({
  page,
}) => {
  await login(page, 'en4');
  let course = await launch(page, main);
  await course.locator('.haoua-stage').getByRole('button', { name: 'العربية' }).click();
  await course.getByRole('button', { name: 'التالي' }).click();
  await course.getByRole('button', { name: 'عنوان المرسل' }).click();
  await expect(course.locator('.haoua-stage')).toContainText('دقّق جيداً');
  await exitActivity(page);
  expect(attempt(learner(main, 'en4')).elements['cmi.exit']).toBe('suspend');

  course = await launch(page, main);
  const prompt = course.getByRole('dialog');
  await expect(prompt).toContainText('هل تريد المتابعة من حيث توقفت؟');
  await prompt.getByRole('button', { name: 'متابعة' }).click();
  await expect(course.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '3');
  await expect(course.locator('.haoua-stage')).toContainText('دقّق جيداً');
  await exitActivity(page);

  course = await launch(page, main);
  await course.getByRole('dialog').getByRole('button', { name: 'البدء من جديد' }).click();
  await expect(course.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '1');
  await exitActivity(page);
});

test('5. The bar switches language on the same slide, also with feedback open', async ({
  page,
}) => {
  await login(page, 'en5');
  const course = await launch(page, main);
  await course.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await course.locator('.haoua-language').click();
  await expect(course.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(course.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '2');
  await course.locator('.haoua-language').click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('radio', { name: ANSWERS.en.right }).check();
  await course.getByRole('button', { name: 'Submit' }).click();
  await course.locator('.haoua-language').click();
  await expect(course.locator('.haoua-layer[role="dialog"]')).toContainText('إجابة صحيحة');
  await expect(course.getByRole('radio', { name: ANSWERS.ar.right })).toBeChecked();
  await exitActivity(page);
});

test('6. Moodle reports: the Arabic question text is readable in the attempt details', async ({
  page,
}) => {
  const report = moodleReport('haoua-main');
  const en2 = report.learners.en2;
  if (!en2) throw new Error('scenario 2 left no attempt');
  await login(page, 'admin', 'test');

  // The Interactions report, with every column on (setup.php). Moodle fills its interaction
  // columns from SCORM 1.2 element names only (cmi.interactions_N.student_response), so a
  // SCORM 2004 package's answers leave them empty; the screenshot shows what an admin sees.
  await page.goto(`${MOODLE_URL}/mod/scorm/report.php?id=${main}&mode=interactions`);
  await expect(page.locator('table#attempts')).toContainText('en2@example.com');
  await page.screenshot({ path: screenshotPath('interactions-report.png'), fullPage: true });

  // One learner's attempt: the interactions page, then every stored element.
  const attempt = `id=${main}&user=${en2.userid}&scoid=${report.scoid}&attempt=1`;
  await page.goto(
    `${MOODLE_URL}/mod/scorm/report/userreportinteractions.php?${attempt}&mode=interactions`,
  );
  await page.screenshot({ path: screenshotPath('learner-interactions-ar.png'), fullPage: true });
  await page.goto(
    `${MOODLE_URL}/mod/scorm/report/userreporttracks.php?${attempt}&mode=interactions`,
  );
  const tracks = page.locator('#region-main');
  await expect(tracks).toContainText('cmi.interactions.0.description');
  await expect(tracks).toContainText('{lang=ar}تصلك رسالة بريد إلكتروني من «الدعم الفني»');
  await expect(tracks).toContainText('Q01_C');
  await page.screenshot({ path: screenshotPath('attempt-details-ar.png'), fullPage: true });
});

test('7. A learner whose profile language is Arabic starts in Arabic', async ({ page }) => {
  await login(page, 'ar1');
  const course = await launch(page, main);
  // Moodle fills cmi.learner_preference.language only from data the course saved before, not
  // from the profile (mod/scorm/datamodels/scorm_13lib.php). The player then takes the
  // language of Moodle's own page, which follows the profile.
  const preference = await page.evaluate(() => {
    const api = (window as unknown as { API_1484_11?: { GetValue(e: string): string } })
      .API_1484_11;
    return api?.GetValue('cmi.learner_preference.language') ?? null;
  });
  expect(preference).toBe('');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(course.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(course.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.screenshot({ path: screenshotPath('scenario-7-arabic-profile.png') });
  await exitActivity(page);
});

test('Relaunch after a pass, Force new attempt: No: still completed and passed', async ({
  page,
}) => {
  // Found here on 19 Oct: Moodle reopens the same attempt and the player reports "incomplete"
  // over Moodle's "completed". The player now never lowers what the LMS holds (ADR 0006), but
  // after a normal exit Moodle follows SCORM 2004 (RTE 4.2.8) and hands the relaunch a blank
  // data model, so the course can't see the pass. Fixing it means exiting with "suspend" after
  // a pass too, which changes decision 30: waiting for the user. Remove this line once fixed.
  test.fail(true, 'Blocked on decision 30: Moodle hides the held pass after a normal exit');
  await login(page, 'relno');
  let course = await launch(page, main);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);
  course = await launch(page, main);
  await page.screenshot({ path: screenshotPath('relaunch-no-new-attempt.png') });
  await exitActivity(page);

  const report = learner(main, 'relno');
  expect(Object.keys(report?.attempts ?? {})).toEqual(['1']);
  const { elements } = attempt(report);
  expect(elements['cmi.completion_status']).toBe('completed');
  expect(elements['cmi.success_status']).toBe('passed');
  expect(report?.completion).toMatch(/^complete/);
  expect(Number(report?.grade)).toBe(100);
});

test('Relaunch after a pass, Force new attempt: when completed, passed or failed', async ({
  page,
}) => {
  await login(page, 'relnew');
  let course = await launch(page, newAttempt);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);
  course = await launch(page, newAttempt);
  // A new attempt starts fresh, on the language choice.
  await expect(course.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '1');
  await page.screenshot({ path: screenshotPath('relaunch-new-attempt.png') });
  await exitActivity(page);

  const report = learner(newAttempt, 'relnew');
  expect(attempt(report, 1).elements['cmi.success_status']).toBe('passed');
  expect(Object.keys(report?.attempts ?? {})).toContain('2');
  // The pass counts: the activity stays complete and the grade keeps the best attempt.
  expect(report?.completion).toMatch(/^complete/);
  expect(Number(report?.grade)).toBe(100);
});
