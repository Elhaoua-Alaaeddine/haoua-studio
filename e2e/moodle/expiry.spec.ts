import { expect, type Page, test } from '@playwright/test';
import { exitActivity, login } from './moodle';
import { type LearnerReport, MOODLE_URL, moodleReport, screenshotPath } from './moodle-cli.mjs';

// An expired course never contacts the LMS (ADR 0025). The expired build of the sample
// (scripts/moodle/php/setup.php, from out/expired-*.zip) is opened by a learner with progress,
// one who passed and one who never started: Moodle keeps their records as they were, apart
// from the launch time it writes itself, and shows no message of its own.

const ACTIVITIES = ['expired-2004', 'expired-12'];
const LEARNERS = ['exprog', 'exppass', 'expnew'];

/** Moodle's own messages on the page, outside the course: alerts and notifications. */
const messages = (page: Page) =>
  page
    .locator('.alert:visible, .notifyproblem:visible, .notifysuccess:visible, .toast:visible')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent?.replace(/\s+/g, ' ').trim()));

/** A learner's record without Moodle's own launch time, which every launch writes. */
function withoutLaunchTime(learner: LearnerReport | undefined) {
  return Object.fromEntries(
    Object.entries(learner?.attempts ?? {}).map(([attempt, elements]) => [
      attempt,
      Object.fromEntries(Object.entries(elements).filter(([name]) => name !== 'x.start.time')),
    ]),
  );
}

for (const activity of ACTIVITIES) {
  for (const learner of LEARNERS) {
    test(`${activity}: ${learner}`, async ({ page }) => {
      const before = moodleReport(activity);
      const dialogs: string[] = [];
      page.on('dialog', (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });
      await login(page, learner);
      await page.goto(`${MOODLE_URL}/mod/scorm/view.php?id=${before.cmid}`);
      expect(await messages(page)).toEqual([]);
      const enter = page.locator('#scormviewform button[value="normal"]');
      const review = page.locator('#scormviewform button[value="review"]');
      await ((await enter.count()) ? enter : review).click();
      const course = page.frameLocator('#scorm_object');
      await expect(course.getByRole('alert')).toContainText('no longer available', {
        timeout: 30_000,
      });
      expect(await messages(page)).toEqual([]);
      await page.screenshot({ path: screenshotPath(`expiry-${activity}-${learner}.png`) });
      await exitActivity(page);
      expect(await messages(page)).toEqual([]);
      expect(dialogs).toEqual([]);

      const was: LearnerReport | undefined = before.learners[learner];
      const now: LearnerReport | undefined = moodleReport(activity).learners[learner];
      if (was) {
        // The same attempts, elements, completion and grade.
        expect(withoutLaunchTime(now)).toEqual(withoutLaunchTime(was));
        expect([now?.completion, now?.grade]).toEqual([was.completion, was.grade]);
      } else {
        // Moodle opens attempt 1 itself on launch; the course writes nothing into it.
        expect(withoutLaunchTime(now)).toEqual({ 1: {} });
        expect(now?.grade ?? null).toBeNull();
      }
    });
  }
}
