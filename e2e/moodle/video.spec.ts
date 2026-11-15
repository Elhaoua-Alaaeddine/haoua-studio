import { expect, type FrameLocator, test } from '@playwright/test';
import { answer, attempt, exitActivity, launch, login, WORDS } from './moodle';
import { moodleReport, screenshotPath } from './moodle-cli.mjs';

// The video build of the sample (stage Y, ADR 0030; scripts/moodle/moodle.mjs) in a real Moodle,
// in each standard: the generated three-second clip plays on the second slide inside Moodle's
// frame, its captions show in the learner's language, and when it finishes the course moves on
// by itself (the user's "when the video ends, jump to the next slide"). The course then reports
// as any other.

const video = (course: FrameLocator) => course.locator('.haoua-stage video');

async function watch(course: FrameLocator, language: 'en' | 'ar') {
  await course.locator('.haoua-stage').getByRole('button', { name: WORDS[language].start }).click();
  await expect(video(course)).toHaveCount(1);
  // Sound: the learner has just clicked, so it plays; a browser that still blocks it shows Start.
  const start = course.getByRole('button', { name: language === 'en' ? 'Start' : 'ابدأ' });
  if (await start.isVisible()) await start.click();
  await course
    .getByRole('button', { name: language === 'en' ? 'CC, Captions' : 'CC, التسميات التوضيحية' })
    .click();
  await expect(course.locator('.haoua-captions')).toHaveText(
    language === 'en'
      ? /^(Welcome to the course\.|Let us begin\.)$/
      : /^(مرحباً بك في الدورة\.|لنبدأ\.)$/,
  );
  await expect
    .poll(() => video(course).evaluate((element: HTMLVideoElement) => element.currentTime))
    .toBeGreaterThan(0.5);
  await course.locator('body').screenshot({ path: screenshotPath(`video-${language}.png`) });
  // The video's end takes the learner to the third slide.
  await expect(course.locator('.haoua-announcer')).toHaveText(
    language === 'en' ? /^Slide 3 of 5:/ : /^الشريحة (3|٣) من (5|٥):/,
    { timeout: 10_000 },
  );
}

test('SCORM 2004, English: the video plays in Moodle’s frame, captioned, and moves the course on', async ({
  page,
}) => {
  await login(page, 'video04');
  const course = await launch(page, moodleReport('video-2004').cmid);
  await watch(course, 'en');
  await course.getByRole('button', { name: WORDS.en.next }).click();
  await answer(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed.');
  await exitActivity(page);
  const { elements } = attempt(moodleReport('video-2004').learners.video04);
  expect(elements['cmi.success_status']).toBe('passed');
  expect(elements['cmi.completion_status']).toBe('completed');
});

test('SCORM 1.2, Arabic: the same, with Arabic captions', async ({ page }) => {
  await login(page, 'video12');
  const course = await launch(page, moodleReport('video-12').cmid);
  await watch(course, 'ar');
  await course.getByRole('button', { name: WORDS.ar.next }).click();
  await answer(course, 'ar', true);
  await expect(course.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  await exitActivity(page);
  const { elements } = attempt(moodleReport('video-12').learners.video12);
  expect(elements['cmi.core.lesson_status']).toBe('passed');
});
