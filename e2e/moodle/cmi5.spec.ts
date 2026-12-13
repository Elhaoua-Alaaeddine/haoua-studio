import { expect, type Page, test } from '@playwright/test';
import { ANSWERS, login, WORDS } from './moodle';
import { MOODLE_URL, MOODLE_VERSION } from './moodle-cli.mjs';

// Our cmi5 package in Moodle with ADL's cmi5 Launch Link plugin, ADL's cmi5 player and the SQL
// LRS (stage 4D, ADR 0039), on 4.5 and 5.3. The plugin's setup and activity are made by
// scripts/moodle/php/setup.php. What the course sent is read from the LRS; what Moodle made of
// it, from the plugin's own pages.

const LRS = 'http://127.0.0.1:43380/xapi/';
const LRS_AUTH = `Basic ${btoa('haoua-key:haoua-secret')}`;

interface Statement {
  verb: { id: string };
  object: { id: string };
  actor: { account?: { name: string; homePage: string }; name?: string; mbox?: string };
  context?: { language?: string };
}

/**
 * A learner's statements, newest first; since a moment when given. The plugin names learners
 * as accounts on the site, by username.
 */
async function statements(username: string, since?: string): Promise<Statement[]> {
  const agent = JSON.stringify({ account: { homePage: MOODLE_URL, name: username } });
  const query = new URLSearchParams({ agent, limit: '200', ...(since ? { since } : {}) });
  const response = await fetch(`${LRS}statements?${query}`, {
    headers: { Authorization: LRS_AUTH, 'X-Experience-API-Version': '1.0.3' },
  });
  return ((await response.json()) as { statements: Statement[] }).statements;
}

const verbs = (list: Statement[]) => list.map((s) => s.verb.id.split('/').pop());

/** From the course page to the activity, its AU, and a new session: the course plays. */
async function launch(page: Page): Promise<Page> {
  await page.goto(`${MOODLE_URL}/course/view.php?name=HAOUA`);
  await page
    .getByRole('link', { name: /Haoua sample \(cmi5\)/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'view' }).first().click();
  const popup = page
    .context()
    .waitForEvent('page', { timeout: 5000 })
    .catch(() => null);
  await page.getByRole('button', { name: 'Start new session' }).click();
  const course = (await popup) ?? page;
  await expect(course.locator('.haoua-bar')).toBeVisible({ timeout: 30_000 });
  return course;
}

async function playToResult(course: Page, language: 'en' | 'ar', right: boolean) {
  const words = WORDS[language];
  // A learner who has been here before is asked whether to continue: start over.
  const again = course.getByRole('button', { name: /^(Start over|البدء من جديد)$/ });
  if (
    await again.waitFor({ timeout: 3000 }).then(
      () => true,
      () => false,
    )
  )
    await again.click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('button', { name: words.next }).click();
  await course.getByRole('radio', { name: ANSWERS[language][right ? 'right' : 'wrong'] }).check();
  await course.getByRole('button', { name: words.submit }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

test(`cmi5 in Moodle ${MOODLE_VERSION}: a learner passes, the LRS has the statements, Moodle shows it`, async ({
  page,
}) => {
  const since = new Date(Date.now() - 1000).toISOString();
  await login(page, 'cmi5en');
  const course = await launch(page);
  await playToResult(course, 'en', true);
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed');
  // Exit course goes back to Moodle when the plugin gives a return address.
  await course.getByRole('button', { name: 'Menu' }).click();
  const exit = course.getByRole('button', { name: 'Exit course' });
  if (await exit.count()) {
    await exit.click();
    // Back on the plugin's page: wait for it, or a later page.goto races with it (CI, 12 Dec).
    await page.waitForURL(/\/mod\/cmi5launch\/view\.php/, { timeout: 30_000 });
  } else await course.evaluate(() => window.dispatchEvent(new Event('pagehide')));

  await expect
    .poll(async () => verbs(await statements('cmi5en', since)), { timeout: 20_000 })
    .toEqual(
      expect.arrayContaining(['initialized', 'answered', 'completed', 'passed', 'terminated']),
    );
  const stored = await statements('cmi5en', since);
  const answered = stored.find((s) => s.verb.id.endsWith('answered'));
  expect(answered?.object.id).toMatch(
    /^https:\/\/moodle\.haoua\.test\/xapi\/courses\/[^/]+\/questions\//,
  );
  expect(answered?.context?.language).toBe('en');
  // Who the learner is, as the plugin gives it and the course uses it unchanged: the Moodle
  // username on the site's address. No name, and no email, though the learner has one in Moodle
  // and the plugin's "Identify by email" is on (its default): the launch's actor ignores it.
  for (const statement of stored) {
    expect(statement.actor.account).toEqual({ homePage: MOODLE_URL, name: 'cmi5en' });
    expect(statement.actor.name).toBeUndefined();
    expect(statement.actor.mbox).toBeUndefined();
  }

  // What Moodle made of it, on the plugin's own page for the AU.
  await page.goto(`${MOODLE_URL}/course/view.php?name=HAOUA`);
  await page
    .getByRole('link', { name: /Haoua sample \(cmi5\)/ })
    .first()
    .click();
  // The AU's row: satisfied, with the score as its grade.
  const row = page.getByRole('row', { name: /Phishing basics \(sample\)/ });
  await expect(row).toContainText('Satisfied');
  await expect(row.getByRole('cell').nth(2)).toHaveText('100');
});

test(`cmi5 in Moodle ${MOODLE_VERSION}: in Arabic, the answers are reported in Arabic`, async ({
  page,
}) => {
  const since = new Date(Date.now() - 1000).toISOString();
  await login(page, 'cmi5ar');
  const course = await launch(page);
  await playToResult(course, 'ar', true);
  await expect(course.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  await course.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect
    .poll(async () => verbs(await statements('cmi5ar', since)), { timeout: 20_000 })
    .toContain('terminated');
  const answered = (await statements('cmi5ar', since)).find((s) => s.verb.id.endsWith('answered'));
  expect(answered?.context?.language).toBe('ar');
});
