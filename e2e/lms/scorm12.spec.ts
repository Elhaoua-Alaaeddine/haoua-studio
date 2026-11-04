import { expect, type FrameLocator, type Page, test } from '@playwright/test';

// The SCORM 1.2 build of the sample (scripts/e2e-global-setup.mjs) in a SCORM 1.2 test LMS made
// of scorm-again (e2e/lms/harness12.html), in both languages.

// A course that once drew nothing in its frame for 5 s (4 Nov) left no clue: keep a trace of
// any failure here, with its network timings, so the next one can be explained.
test.use({ trace: 'retain-on-failure' });

const LMS = 'http://127.0.0.1:5175/harness/harness12.html';

interface Cmi12 {
  core: Record<string, unknown> & { score: Record<string, string> };
  suspend_data: string;
  interactions: Record<string, Record<string, unknown>>;
}

interface Harness {
  rejected: Array<{ element: string; value: string; code: string }>;
  cmi(): Cmi12;
  close(): void;
}

type HarnessWindow = Window & { harness: Harness };

const cmi = (page: Page) => page.evaluate(() => (window as unknown as HarnessWindow).harness.cmi());
const rejected = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).harness.rejected);
const closeCourse = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).harness.close());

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

test('SCORM 1.2, English: a pass reports passed, the score and the answer as a letter', async ({
  page,
}) => {
  const course = await launch(page);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await closeCourse(page);
  const data = await cmi(page);
  expect(data.core).toMatchObject({ lesson_status: 'passed', exit: 'suspend' });
  expect(data.core.score).toMatchObject({ raw: '100', min: '0', max: '100' });
  // The third choice in the authored list is c; SCORM 1.2 choice answers are letters.
  expect(data.interactions['0']).toMatchObject({
    id: 'Q01',
    type: 'choice',
    student_response: 'c',
    result: 'correct',
  });
  expect(await rejected(page)).toEqual([]);
});

test('SCORM 1.2, Arabic: starts in the language the LMS gives; a wrong answer fails and stays open', async ({
  page,
}) => {
  const course = await launch(page, { 'cmi.student_preference.language': 'ar' });
  await expect(course.locator('html')).toHaveAttribute('lang', 'ar');
  await playToResult(course, 'ar', false);
  await closeCourse(page);
  const data = await cmi(page);
  expect(data.core).toMatchObject({ lesson_status: 'failed', exit: 'suspend' });
  expect(data.interactions['0']).toMatchObject({ student_response: 'b', result: 'wrong' });
  expect(data.suspend_data.length).toBeLessThan(4096);
  expect(await rejected(page)).toEqual([]);
});

test('SCORM 1.2: resume, and a held pass is never lowered', async ({ page }) => {
  const first = await launch(page);
  await first.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await first.getByRole('button', { name: 'Next' }).click();
  await closeCourse(page);
  const saved = await cmi(page);

  const second = await launch(page, {
    'cmi.core.entry': 'resume',
    'cmi.suspend_data': saved.suspend_data,
  });
  await second.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  await expect(second.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '3');

  const passed = await launch(page, {
    'cmi.core.lesson_status': 'passed',
    'cmi.core.score.raw': '100',
  });
  await playToResult(passed, 'en', false);
  await closeCourse(page);
  const data = await cmi(page);
  expect(data.core).toMatchObject({ lesson_status: 'passed', exit: 'suspend' });
  expect(data.core.score.raw).toBe('100');
  expect(await rejected(page)).toEqual([]);
});
