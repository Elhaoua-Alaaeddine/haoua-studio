import { expect, type Page, type Route, test } from '../test';

// Stage 4E (ADR 0039): "Also send detailed tracking to an LRS" with a SCORM 2004 package. The
// packaged sample in the SCORM test LMS, its course.json given the tracking section Publish
// would write; the client's LRS played by a route. SCORM gets what it always did; the LRS gets
// the detailed statements, as the LMS's learner ID, and copies of the result marked as copies
// (24 Nov); an LRS that can't be reached changes nothing for the learner, and what it missed is
// sent on the next visit.

const LMS = 'http://127.0.0.1:5175/harness/harness.html';
const LRS = 'https://lrs.client.example/xapi/';
const AUTH = 'Basic d3JpdGUtb25seS1rZXk6aXRzLXNlY3JldA==';

interface Statement {
  actor: { account: { homePage: string; name: string }; name?: string; mbox?: string };
  verb: { id: string };
  object: { id: string };
  result?: Record<string, unknown>;
  context?: { contextActivities?: { category?: Array<{ id: string }> } };
}

type HarnessWindow = Window & { harness: { cmi(): Record<string, unknown>; close(): void } };

async function withTracking(page: Page, extra: Record<string, unknown> = {}) {
  await page.route('**/package/course.json', async (route) => {
    const response = await route.fetch();
    const course = await response.json();
    course.tracking = {
      courseIri: `https://training.example/xapi/courses/${course.id}`,
      level: 'standard',
      lrs: { endpoint: LRS, authorization: AUTH, homePage: 'https://lms.client.example', ...extra },
    };
    await route.fulfill({ response, json: course });
  });
}

/** The client's LRS: stores what it gets with the right key, or is unreachable. */
async function clientLrs(page: Page) {
  const received: Statement[] = [];
  let down = false;
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Experience-API-Version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  await page.context().route(`${LRS}**`, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (down) return route.abort('internetdisconnected');
    if (request.headers().authorization !== AUTH)
      return route.fulfill({ status: 401, headers: cors });
    received.push(...(JSON.parse(request.postData() ?? '[]') as Statement[]));
    return route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: '[]',
    });
  });
  return {
    received,
    verbs: () => received.map((s) => s.verb.id.split('/').pop()),
    setDown(value: boolean) {
      down = value;
    },
  };
}

async function launch(page: Page) {
  const cmi = { 'cmi.learner_id': 'emp-1043' };
  await page.goto(`${LMS}?cmi=${encodeURIComponent(JSON.stringify(cmi))}`);
  const course = page.frameLocator('iframe');
  await expect(course.locator('.haoua-bar')).toBeVisible();
  return course;
}

test('the LRS gets the detailed statements as the LMS learner; SCORM gets its result as always', async ({
  page,
}) => {
  const lrs = await clientLrs(page);
  await withTracking(page);
  const course = await launch(page);
  await course.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('radio', { name: /Report the email/ }).check();
  await course.getByRole('button', { name: 'Submit' }).click();
  await course.locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await expect(course.locator('.haoua-stage')).toContainText('Well done, you passed');

  await expect
    .poll(() => lrs.verbs(), { timeout: 15_000 })
    .toEqual(expect.arrayContaining(['experienced', 'answered', 'completed', 'passed']));
  for (const statement of lrs.received) {
    expect(statement.actor.account).toEqual({
      homePage: 'https://lms.client.example',
      name: 'emp-1043',
    });
    expect(statement.actor.name).toBeUndefined();
    expect(statement.actor.mbox).toBeUndefined();
  }
  // Copies of what SCORM was told, marked as copies: the LMS keeps the record.
  const copy = 'https://training.example/xapi/categories/lms-copy';
  const copies = lrs.received.filter((s) =>
    s.context?.contextActivities?.category?.some((c) => c.id === copy),
  );
  expect(copies.map((s) => s.verb.id.split('/').pop())).toEqual(['completed', 'passed']);
  expect(copies[1]?.result).toMatchObject({ success: true, score: { raw: 100, scaled: 1 } });
  await page.evaluate(() => (window as unknown as HarnessWindow).harness.close());
  const cmi = await page.evaluate(() => (window as unknown as HarnessWindow).harness.cmi());
  expect(cmi).toMatchObject({ completion_status: 'completed', success_status: 'passed' });
});

test('with pseudonyms, the LRS gets one in place of the LMS learner ID (24 Nov)', async ({
  page,
}) => {
  const lrs = await clientLrs(page);
  await withTracking(page, { pseudonymSecret: 'e2e-pseudonym-secret' });
  const course = await launch(page);
  await course.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await expect.poll(() => lrs.received.length, { timeout: 15_000 }).toBeGreaterThan(0);
  // HMAC-SHA-256 of emp-1043 with the secret, as Node's crypto works it out.
  for (const statement of lrs.received) {
    expect(statement.actor.account).toEqual({
      homePage: 'https://lms.client.example',
      name: '82a6bd26b4cc9cf9696c1ef9e1123d1c',
    });
  }
  expect(JSON.stringify(lrs.received)).not.toContain('emp-1043');
});

test('while the LRS is down the course carries on, and what it missed goes on the next visit', async ({
  page,
}) => {
  const lrs = await clientLrs(page);
  await withTracking(page);
  lrs.setDown(true);
  const course = await launch(page);
  await course.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await course.getByRole('button', { name: 'Next' }).click();
  await expect(course.getByRole('radio', { name: /Report the email/ })).toBeVisible();
  await page.evaluate(() => (window as unknown as HarnessWindow).harness.close());
  expect(lrs.received).toHaveLength(0);

  // The next visit: the LRS is back, and the kept statements go first.
  lrs.setDown(false);
  await launch(page);
  await expect
    .poll(() => lrs.verbs().filter((verb) => verb === 'experienced').length, {
      timeout: 20_000,
    })
    .toBeGreaterThanOrEqual(2);
});
