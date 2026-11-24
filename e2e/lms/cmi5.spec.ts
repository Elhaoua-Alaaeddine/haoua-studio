import { type BrowserContext, expect, type Page, type Route, test } from '../test';

// Stage 4B (ADR 0039): the packaged sample as cmi5 (built by scripts/e2e-global-setup.mjs),
// launched as a cmi5 LMS launches it, with the LMS and its LRS played by Playwright's routes:
// the one-time fetch URL, the launch data, learner preferences, the State API and statements.

test.use({ trace: 'retain-on-failure' });

const LMS = 'https://lms.example';
const ENDPOINT = `${LMS}/xapi/`;
const TOKEN = 'dG9rZW46c2VjcmV0';
const AU = 'https://training.example/xapi/courses/course000001/au';
const ACTOR = { objectType: 'Agent', account: { homePage: LMS, name: 'learner-42' } };
const RETURN = `${LMS}/course/view`;

interface FakeOptions {
  languagePreference?: string;
  returnURL?: string;
  saved?: unknown;
}

type Statement = {
  id: string;
  verb: { id: string };
  object: { id: string };
  context?: { language?: string };
  result?: Record<string, unknown>;
};

/** The LMS and LRS, as routes on the browser context so requests sent on close still arrive. */
async function fakeLms(context: BrowserContext, options: FakeOptions = {}) {
  const statements: Statement[] = [];
  const state = new Map<string, string>();
  if (options.saved) state.set('haoua.resume', JSON.stringify(options.saved));
  let tokenGiven = false;
  let offline = false;
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Experience-API-Version',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  };
  const json = (route: Route, value: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  await context.route(`${LMS}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/course/view') {
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<h1>Back in the LMS</h1>',
      });
    }
    if (offline && url.pathname.startsWith('/xapi/')) return route.abort('internetdisconnected');
    if (url.pathname === '/fetch') {
      if (tokenGiven) return json(route, { 'error-code': '1', 'error-text': 'Already used.' });
      tokenGiven = true;
      return json(route, { 'auth-token': TOKEN });
    }
    if (request.headers().authorization !== `Basic ${TOKEN}`)
      return route.fulfill({ status: 401, headers: cors });
    const path = url.pathname.slice('/xapi/'.length);
    if (path === 'statements' && request.method() === 'POST') {
      statements.push(...(JSON.parse(request.postData() ?? '[]') as Statement[]));
      return json(route, []);
    }
    if (path === 'activities/state') {
      const id = url.searchParams.get('stateId') ?? '';
      if (id === 'LMS.LaunchData') {
        return json(route, {
          contextTemplate: {
            contextActivities: { grouping: [{ id: AU }] },
            extensions: { 'https://w3id.org/xapi/cmi5/context/extensions/sessionid': 'session-1' },
          },
          launchMode: 'Normal',
          moveOn: 'CompletedAndPassed',
          masteryScore: 0.8,
          ...(options.returnURL ? { returnURL: options.returnURL } : {}),
        });
      }
      if (request.method() === 'PUT') {
        state.set(id, request.postData() ?? '');
        return route.fulfill({ status: 204, headers: cors });
      }
      const saved = state.get(id);
      return saved === undefined
        ? route.fulfill({ status: 404, headers: cors })
        : route.fulfill({ status: 200, headers: cors, body: saved });
    }
    if (path === 'agents/profile') {
      return options.languagePreference
        ? json(route, { languagePreference: options.languagePreference, audioPreference: 'on' })
        : route.fulfill({ status: 404, headers: cors });
    }
    return route.fulfill({ status: 404, headers: cors });
  });
  return {
    statements,
    state,
    verbs: () => statements.map((s) => s.verb.id.split('/').pop()),
    setOffline: (value: boolean) => {
      offline = value;
    },
  };
}

function launchUrl(): string {
  const query = new URLSearchParams({
    endpoint: ENDPOINT,
    fetch: `${LMS}/fetch`,
    actor: JSON.stringify(ACTOR),
    registration: '6fa459ea-ee8a-3ca4-894e-db77e160355e',
    activityId: AU,
  });
  return `http://127.0.0.1:5175/package-cmi5/index.html?${query}`;
}

const WORDS = {
  en: {
    start: 'English',
    next: 'Next',
    submit: 'Submit',
    go: 'Continue',
    right: /Report the email/,
  },
  ar: {
    start: 'العربية',
    next: 'التالي',
    submit: 'إرسال',
    go: 'متابعة',
    right: /الإبلاغ عن الرسالة/,
  },
};

async function playToResult(page: Page, language: 'en' | 'ar') {
  const words = WORDS[language];
  await page.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await page.getByRole('button', { name: words.next }).click();
  await page.getByRole('button', { name: words.next }).click();
  await page.getByRole('radio', { name: words.right }).check();
  await page.getByRole('button', { name: words.submit }).click();
  await page.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

test('a cmi5 launch: Arabic preference, an answer in both languages, completed and passed, then Exit course', async ({
  page,
  context,
}) => {
  const lms = await fakeLms(context, { languagePreference: 'ar-AE', returnURL: RETURN });
  await page.goto(launchUrl());
  await expect(page.locator('.haoua-bar')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await playToResult(page, 'ar');
  await expect(page.locator('.haoua-stage')).toContainText('أحسنت، لقد نجحت');
  await expect
    .poll(() => lms.verbs())
    .toEqual(expect.arrayContaining(['initialized', 'completed', 'passed']));
  const answered = lms.statements.find((s) => s.verb.id.endsWith('answered'));
  expect(answered?.context?.language).toBe('ar');
  expect(answered?.result).toMatchObject({ success: true, response: 'Q01_C' });

  // Exit course: in the menu only because the LMS gave a return address.
  await page.getByRole('button', { name: 'القائمة' }).click();
  await page.getByRole('button', { name: 'الخروج من الدورة' }).click();
  await expect(page.getByRole('heading', { name: 'Back in the LMS' })).toBeVisible();
  expect(lms.verbs().at(-1)).toBe('terminated');
  expect(lms.verbs()[0]).toBe('initialized');
  expect(JSON.parse(lms.state.get('haoua.resume') ?? '{}')).toMatchObject({
    completed: true,
    passed: true,
    score: 100,
  });
});

test('no Exit course without a return address', async ({ page, context }) => {
  await fakeLms(context);
  await page.goto(launchUrl());
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('button', { name: 'Exit course' })).toHaveCount(0);
});

test('a reload asks the learner to open the course again from the LMS, in both languages', async ({
  page,
  context,
}) => {
  await fakeLms(context);
  await page.goto(launchUrl());
  await expect(page.locator('.haoua-bar')).toBeVisible();
  await page.reload();
  const message = page.getByRole('alert');
  await expect(message).toContainText('open the course again from your LMS');
  await expect(message).toContainText('افتح الدورة مرة أخرى');
});

test('statements wait while the connection is down, and arrive when it comes back', async ({
  page,
  context,
}) => {
  const lms = await fakeLms(context);
  await page.goto(launchUrl());
  await expect.poll(() => lms.verbs()).toContain('initialized');
  lms.setOffline(true);
  await playToResult(page, 'en');
  await expect(page.locator('.haoua-stage')).toContainText('Well done, you passed');
  expect(lms.verbs()).not.toContain('passed');
  lms.setOffline(false);
  await expect
    .poll(() => lms.verbs(), { timeout: 20_000 })
    .toEqual(expect.arrayContaining(['completed', 'passed']));
  const ids = lms.statements.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('when the page goes away, what is left and terminated are sent', async ({ page, context }) => {
  const lms = await fakeLms(context);
  await page.goto(launchUrl());
  await expect.poll(() => lms.verbs()).toContain('initialized');
  await page.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  // What the browser does as the page closes. (Playwright can't see requests from a page that
  // has already gone, so the page stays; the player's keepalive requests are the same.)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => lms.verbs().at(-1), { timeout: 10_000 }).toBe('terminated');
  expect(lms.verbs().filter((verb) => verb === 'terminated')).toHaveLength(1);
});

test('resumes where the learner left off, from the State API', async ({ page, context }) => {
  // First visit: to the question slide, then away.
  const first = await fakeLms(context);
  await page.goto(launchUrl());
  await page.locator('.haoua-stage').getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect.poll(() => first.state.get('haoua.resume') ?? '').toContain('H1');
  const saved = JSON.parse(first.state.get('haoua.resume') ?? '{}');
  await page.goto('about:blank');
  await context.unroute(`${LMS}/**`);

  // A new launch, as the LMS makes one, with the saved document.
  await fakeLms(context, { saved });
  await page.goto(launchUrl());
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('radio', { name: /Report the email/ })).toBeVisible();
});

test('Detailed reporting sends each slide seen, with its time, in the learner’s language', async ({
  page,
  context,
}) => {
  const lms = await fakeLms(context);
  // The same package, published at the Detailed level.
  await page.route('**/package-cmi5/course.json', async (route) => {
    const response = await route.fetch();
    const course = await response.json();
    course.tracking.level = 'detailed';
    await route.fulfill({ response, json: course });
  });
  await page.goto(launchUrl());
  await playToResult(page, 'en');
  await expect
    .poll(() => lms.verbs().filter((verb) => verb === 'experienced').length)
    .toBeGreaterThanOrEqual(3);
  const seen = lms.statements.filter((s) => s.verb.id.endsWith('experienced'));
  expect(seen[0]?.object.id).toMatch(
    /^https:\/\/training\.example\/xapi\/courses\/[^/]+\/slides\//,
  );
  expect(seen.every((s) => s.context?.language === 'en')).toBe(true);
  expect(seen.every((s) => /^PT[\d.]+S$/.test(String(s.result?.duration)))).toBe(true);
});
