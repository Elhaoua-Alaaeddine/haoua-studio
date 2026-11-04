import { expect, type FrameLocator, type Page, test } from '@playwright/test';

// The packaged sample course (built by scripts/e2e-global-setup.mjs) in a SCORM 2004 test LMS
// made of scorm-again (e2e/lms/harness.html), as a learner would meet it in a real LMS.

// A course that once drew nothing in its frame for 5 s (4 Nov) left no clue: keep a trace of
// any failure here, with its network timings, so the next one can be explained.
test.use({ trace: 'retain-on-failure' });

const LMS = 'http://127.0.0.1:5175/harness/harness.html';

interface Cmi {
  [element: string]: unknown;
  interactions: Record<string, Record<string, unknown>>;
  score: Record<string, string>;
}

interface Harness {
  log: unknown[][];
  rejected: Array<{ element: string; value: string; code: string }>;
  cmi(): Cmi;
  close(): void;
}

type HarnessWindow = Window & { harness: Harness };

const cmi = (page: Page) => page.evaluate(() => (window as unknown as HarnessWindow).harness.cmi());
const rejected = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).harness.rejected);
const terminations = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as HarnessWindow).harness.log.filter((entry) => entry[0] === 'Terminate')
        .length,
  );
const closeCourse = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).harness.close());

/** Opens the course in the test LMS, optionally with an earlier attempt or learner settings. */
async function launch(page: Page, preload: Record<string, string> = {}): Promise<FrameLocator> {
  const query = Object.keys(preload).length
    ? `?cmi=${encodeURIComponent(JSON.stringify(preload))}`
    : '';
  await page.goto(LMS + query);
  const course = page.frameLocator('iframe');
  await expect(course.locator('.haoua-bar')).toBeVisible();
  return course;
}

const WORDS = {
  en: { start: 'English', next: 'Next', submit: 'Submit', go: 'Continue' },
  ar: { start: 'العربية', next: 'التالي', submit: 'إرسال', go: 'متابعة' },
};

/** Plays from the language choice to the result slide. */
async function playToResult(course: FrameLocator, language: 'en' | 'ar', correct: boolean) {
  const words = WORDS[language];
  const choice =
    language === 'en'
      ? correct
        ? /Report the email/
        : /Reply to the email/
      : correct
        ? /الإبلاغ عن الرسالة/
        : /الرد على الرسالة/;
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('radio', { name: choice }).check();
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

test('English: passing reports score, Passed, completion and the interaction', async ({ page }) => {
  const course = await launch(page);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed');
  await closeCourse(page);

  const data = await cmi(page);
  expect(data).toMatchObject({
    completion_status: 'completed',
    success_status: 'passed',
    exit: 'suspend',
    score: { raw: '100', scaled: '1', min: '0', max: '100' },
  });
  expect(data.interactions['0']).toMatchObject({
    id: 'Q01',
    type: 'choice',
    learner_response: 'Q01_C',
    result: 'correct',
    description: expect.stringMatching(/^\{lang=en\}You receive an email/),
    timestamp: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\dZ$/),
  });
  expect(String(data.suspend_data)).toMatch(/^H1[\x21-\x7e]+$/);
  expect(String(data.session_time)).toMatch(/^PT[\d.]+S$/);
  expect(await terminations(page)).toBe(1);
  expect(await rejected(page)).toEqual([]);
});

test('Arabic: starts in the language the LMS gives and reports the answer in Arabic', async ({
  page,
}) => {
  const course = await launch(page, { 'cmi.learner_preference.language': 'ar' });
  await expect(course.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(course.locator('html')).toHaveAttribute('lang', 'ar');
  await playToResult(course, 'ar', true);
  await expect(course.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  await closeCourse(page);

  const data = await cmi(page);
  expect(data.success_status).toBe('passed');
  expect(data.interactions['0']).toMatchObject({
    id: 'Q01',
    learner_response: 'Q01_C',
    description:
      '{lang=ar}تصلك رسالة بريد إلكتروني من «الدعم الفني» تطلب منك تأكيد كلمة المرور عبر رابط خلال 24 ساعة. ماذا يجب أن تفعل؟',
  });
  expect(await rejected(page)).toEqual([]);
});

test('a wrong answer reports Failed and keeps the attempt open for resume', async ({ page }) => {
  const course = await launch(page);
  await playToResult(course, 'en', false);
  await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
  await closeCourse(page);
  const data = await cmi(page);
  expect(data).toMatchObject({
    completion_status: 'completed',
    success_status: 'failed',
    exit: 'suspend',
    score: { raw: '0', scaled: '0' },
  });
  expect(data.interactions['0']).toMatchObject({ result: 'incorrect', learner_response: 'Q01_B' });
  expect(await rejected(page)).toEqual([]);
});

test('an attempt the LMS holds as passed stays passed, with its best score, after a worse retake', async ({
  page,
}) => {
  // As Moodle relaunches with "Force new attempt: No": the same attempt, with no resume entry.
  const course = await launch(page, {
    'cmi.completion_status': 'completed',
    'cmi.success_status': 'passed',
    'cmi.score.raw': '100',
  });
  expect((await cmi(page)).completion_status).toBe('completed');
  await playToResult(course, 'en', false);
  await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
  await closeCourse(page);
  expect(await cmi(page)).toMatchObject({
    completion_status: 'completed',
    success_status: 'passed',
    exit: 'suspend',
    score: { raw: '100' },
  });
  expect(await rejected(page)).toEqual([]);
});

test('a retry adds a new interaction and the later pass is recorded', async ({ page }) => {
  const course = await launch(page);
  await playToResult(course, 'en', false);
  await expect(course.locator('.haoua-stage')).toContainText('You need 80% to pass');
  await course.getByRole('button', { name: 'Try again' }).click();
  await course.getByRole('radio', { name: /Report the email/ }).check();
  await course.getByRole('button', { name: 'Submit' }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed');
  await closeCourse(page);

  const data = await cmi(page);
  // Each answer is its own interaction record, in order: the failed try is kept, not replaced.
  expect(data.interactions['0']).toMatchObject({
    id: 'Q01',
    learner_response: 'Q01_B',
    result: 'incorrect',
  });
  expect(data.interactions['1']).toMatchObject({
    id: 'Q01',
    learner_response: 'Q01_C',
    result: 'correct',
  });
  expect(data.interactions['2']).toBeUndefined();
  expect(data).toMatchObject({
    completion_status: 'completed',
    success_status: 'passed',
    exit: 'suspend',
    score: { raw: '100' },
  });
  expect(await rejected(page)).toEqual([]);
});

test('resume brings the learner back to the same slide, language and open layer', async ({
  page,
}) => {
  const first = await launch(page, { 'cmi.learner_preference.language': 'ar' });
  await first.locator('.haoua-stage').getByRole('button', { name: 'العربية' }).click();
  await first.getByRole('button', { name: 'التالي' }).click();
  await first.getByRole('button', { name: 'عنوان المرسل' }).click();
  await expect(first.locator('.haoua-stage')).toContainText('دقّق جيداً');
  await closeCourse(page);
  const saved = await cmi(page);
  expect(saved.exit).toBe('suspend');

  const second = await launch(page, {
    'cmi.entry': 'resume',
    'cmi.suspend_data': String(saved.suspend_data),
  });
  const prompt = second.getByRole('dialog');
  await expect(prompt).toContainText('هل تريد المتابعة من حيث توقفت؟');
  await prompt.getByRole('button', { name: 'متابعة' }).click();
  await expect(second.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '3');
  await expect(second.locator('.haoua-stage')).toContainText('دقّق جيداً');
  await expect(second.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('starting over from the resume prompt begins at the first slide', async ({ page }) => {
  const first = await launch(page);
  await first.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await first.getByRole('button', { name: 'Next' }).click();
  await closeCourse(page);
  const saved = await cmi(page);

  const second = await launch(page, {
    'cmi.entry': 'resume',
    'cmi.suspend_data': String(saved.suspend_data),
  });
  await second.getByRole('dialog').getByRole('button', { name: 'Start over' }).click();
  await expect(second.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '1');
});

test('answering after switching to Arabic reports the description in Arabic', async ({ page }) => {
  const course = await launch(page);
  await course.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.locator('.haoua-bar').getByRole('button', { name: 'العربية' }).click();
  await course.getByRole('radio', { name: /الإبلاغ عن الرسالة/ }).check();
  await course.getByRole('button', { name: 'إرسال' }).click();
  await closeCourse(page);
  const data = await cmi(page);
  expect(String(data.interactions['0']?.description)).toMatch(/^\{lang=ar\}/);
});

test('the packaged course makes no request outside the LMS', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  const course = await launch(page, { 'cmi.learner_preference.language': 'ar' });
  await playToResult(course, 'ar', true);
  expect(urls.some((url) => url.endsWith('.woff2'))).toBe(true);
  expect(urls.filter((url) => !url.startsWith('http://127.0.0.1:5175/'))).toEqual([]);
});
