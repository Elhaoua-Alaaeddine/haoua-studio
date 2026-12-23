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
 * Logs in, once Moodle's login page is ready for it.
 *
 * The login page (Moodle 4.3 on) gives the password field a show/hide button: its script fetches
 * a template after the page has loaded, then rebuilds the field from the field's HTML, which
 * holds nothing typed. On 23 Dec 2026 that happened between filling the password and clicking
 * Log in, for admin in both versions (CI run 51313327133): its trace kept the form Moodle got,
 * with the password empty, and Moodle said "Invalid login" (4.5) and "Unable to log in" (5.3).
 * The "Invalid login" seen for admin before (the v0.8.4 tag's CI run) was most likely the same.
 * So the fields are filled only once the button is in place, the password is checked before
 * the click, and the form Moodle gets is read back.
 *
 * Moodle's login page coming back with no error, as a slow Moodle can when its login token goes
 * stale (Session 3), or "Your session has timed out" with a fresh session (4.5, the v0.8.7
 * tag's CI run) is tried once more. Anything else fails at once, with Moodle's own words.
 */
export async function login(page: Page, username: string, password = PASSWORD) {
  await page.context().clearCookies();
  for (let attempt = 1; ; attempt++) {
    await page.goto(`${MOODLE_URL}/login/index.php`, { waitUntil: 'load' });
    await passwordFieldReady(page);
    await page.locator('#username').fill(username);
    await page.locator('#password').fill(password);
    await expect(page.locator('#password')).toHaveValue(password);
    const sent = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/login/index.php'),
    );
    await page.locator('#loginbtn').click();
    const form = new URLSearchParams((await sent).postData() ?? '');
    if (form.get('username') !== username || form.get('password') !== password) {
      throw new Error(
        `Moodle's login form sent ${form.get('password') ? 'another password' : 'no password'} for ${form.get('username') || 'no one'}, not what was typed for ${username}: a script on the page changed the form after it was filled.`,
      );
    }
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
    const stale = !error || /session has timed out/i.test(error);
    if (!stale || attempt === 2) {
      throw new Error(`Moodle didn't log ${username} in: ${error || 'its login page came back.'}`);
    }
  }
}

/**
 * Waits until the login page's password field is the one that stays: where the page starts
 * Moodle's show/hide button (core/togglesensitive), until the field sits in the button's wrapper.
 */
async function passwordFieldReady(page: Page) {
  await page.waitForFunction(
    () =>
      ![...document.scripts].some((script) => script.text.includes('core/togglesensitive')) ||
      document.querySelector('.toggle-sensitive-wrapper #password') !== null,
    undefined,
    { timeout: 30_000 },
  );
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
