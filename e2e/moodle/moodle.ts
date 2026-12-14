import { expect, type FrameLocator, type Page } from '@playwright/test';
import { type LearnerReport, MOODLE_URL } from './moodle-cli.mjs';

// What every Moodle spec does as a learner: log in, launch, play, leave, and read results.

export const PASSWORD = 'Learner-1!';
export const WORDS = {
  en: { start: 'English', next: 'Next', submit: 'Submit', go: 'Continue' },
  ar: { start: 'العربية', next: 'التالي', submit: 'إرسال', go: 'متابعة' },
};
export const ANSWERS = {
  en: { right: /Report the email/, wrong: /Reply to the email/ },
  ar: { right: /الإبلاغ عن الرسالة/, wrong: /الرد على الرسالة/ },
};

/**
 * Logs in, waiting for Moodle to leave its login page rather than for a fixed time (Session 3:
 * once on CI the login page came back, with no error, as a slow Moodle can when its login
 * token goes stale). That case is tried again, once, and so is "Invalid login": Moodle says
 * that for a stale token too (the v0.8.4 tag's CI run, for admin, whose password is right), and
 * so is "Your session has timed out", which Moodle 4.5 said once with a fresh session (the
 * v0.8.7 tag's CI run).
 * A wrong password fails the second time as well, and any other message fails at once, with
 * Moodle's own words.
 */
export async function login(page: Page, username: string, password = PASSWORD) {
  await page.context().clearCookies();
  for (let attempt = 1; ; attempt++) {
    await page.goto(`${MOODLE_URL}/login/index.php`, { waitUntil: 'load' });
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await page.locator('#loginbtn').click();
    const left = await page
      .waitForURL((url) => !url.pathname.endsWith('/login/index.php'), { timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (left) return;
    const error = (
      await page.locator('#loginerrormessage, .loginerrors, .alert-danger').allTextContents()
    )
      .join(' ')
      .trim();
    const stale = !error || /invalid login|session has timed out/i.test(error);
    if (!stale || attempt === 2) {
      throw new Error(`Moodle didn't log ${username} in: ${error || 'its login page came back.'}`);
    }
  }
}

/** Opens the activity and presses Enter; returns the course inside Moodle's player frame. */
export async function launch(page: Page, cmid: number): Promise<FrameLocator> {
  await page.goto(`${MOODLE_URL}/mod/scorm/view.php?id=${cmid}`);
  // Enter (mode normal), not Preview (mode browse), which records nothing.
  await page.locator('#scormviewform button[value="normal"]').click();
  const course = page.frameLocator('#scorm_object');
  await expect(course.locator('.haoua-bar')).toBeVisible({ timeout: 30_000 });
  return course;
}

/** Leaves with Moodle's "Exit activity" button, as a learner would. */
export async function exitActivity(page: Page) {
  // 4.5: a button back to the course. 5.3: a link back to the activity's page.
  await page
    .locator('a.btn-secondary[href*="/course/view.php"], a[href*="preventskip=1"]')
    .first()
    // Fails fast if a Moodle version changes the markup again.
    .click({ timeout: 15_000 });
  await page.waitForURL(/\/(course|mod\/scorm)\/view\.php/);
}

export async function playToResult(course: FrameLocator, language: 'en' | 'ar', right: boolean) {
  const words = WORDS[language];
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('button', { name: words.next }).click();
  await answer(course, language, right);
}

export async function answer(course: FrameLocator, language: 'en' | 'ar', right: boolean) {
  const words = WORDS[language];
  await course.getByRole('radio', { name: ANSWERS[language][right ? 'right' : 'wrong'] }).check();
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

/** The learner's elements in one attempt, with interactions as a list. */
export function attempt(report: LearnerReport | undefined, number = 1) {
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
