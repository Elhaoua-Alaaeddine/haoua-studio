import { type APIRequestContext, expect, type Page, request, test } from '@playwright/test';
import { playPhase5 } from '../phase5';

// ADL's cmi5 Content Test Suite (CATAPULT) against our packaged sample (stage 4D, ADR 0039). The
// suite plays the LMS: it launches the course through ADL's cmi5 player and checks every request
// and statement the course makes against the cmi5 specification. Any rule broken is listed in
// the session's violatedReqIds; any statement it refuses is logged. Both must stay empty.

/**
 * The suite behind scripts/cmi5/proxy.mjs, on the same address as the player's courses:
 * cmi5.localhost, which Chromium sends to this computer. Node doesn't resolve it on Windows, so
 * the API calls go to 127.0.0.1 with that name as the Host, and the suite builds its launch
 * addresses on it.
 */
const CTS = 'http://127.0.0.1:63390/api/v1';
const HOST = 'cmi5.localhost:63390';

/** Node's fs, typed by hand: the e2e sources have no Node types. */
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(name: string): unknown } }
).process.getBuiltinModule('node:fs') as { readFileSync(path: string): Uint8Array };

interface Session {
  id: number;
  launchUrl: string;
  metadata: { violatedReqIds: string[] };
}

let api: APIRequestContext;
let courseId: number;

test.beforeAll(async () => {
  api = await request.newContext({ extraHTTPHeaders: { Host: HOST } });
  // The first run on a fresh suite makes its user; later runs find it there.
  await api.post(`${CTS}/bootstrap`, {
    data: { firstUser: { username: 'haoua', password: 'haoua-test-only' } },
  });
  const login = await api.post(`${CTS}/login`, {
    data: { username: 'haoua', password: 'haoua-test-only', storeCookie: true },
  });
  expect(login.ok()).toBe(true);
  const upload = await api.post(`${CTS}/courses`, {
    headers: { 'Content-Type': 'application/zip' },
    // Playwright sends bytes as they are.
    data: readFileSync('e2e/.output/sample-cmi5.zip') as never,
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  courseId = (await upload.json()).id;
});

test.afterAll(async () => {
  await api?.dispose();
});

async function newTest(learner: string): Promise<number> {
  const made = await api.post(`${CTS}/tests`, {
    data: { courseId, actor: { account: { name: learner, homePage: 'https://haoua.test' } } },
  });
  expect(made.ok(), await made.text()).toBe(true);
  return (await made.json()).id;
}

async function launch(testId: number, options: Record<string, unknown> = {}): Promise<Session> {
  const made = await api.post(`${CTS}/sessions`, { data: { testId, auIndex: 0, ...options } });
  expect(made.ok(), await made.text()).toBe(true);
  return made.json();
}

/** What the suite found: rules broken, and statements it refused. */
async function verdict(sessionId: number) {
  const session = (await (await api.get(`${CTS}/sessions/${sessionId}`)).json()) as Session;
  const logs = (
    (await (await api.get(`${CTS}/sessions/${sessionId}/logs`)).json()) as Array<{
      metadata: { summary?: string; violatedReqId?: string };
    }>
  ).map((log) => log.metadata);
  return {
    violated: [
      ...session.metadata.violatedReqIds,
      ...logs.flatMap((log) => (log.violatedReqId ? [log.violatedReqId] : [])),
    ],
    rejected: logs.filter((log) => /rejected/i.test(log.summary ?? '')).map((log) => log.summary),
    recorded: logs
      .filter((log) => log.summary?.startsWith('Statement recorded'))
      .map((log) => log.summary?.split('/').pop()),
  };
}

const WORDS = {
  en: {
    start: 'English',
    next: 'Next',
    submit: 'Submit',
    go: 'Continue',
    menu: 'Menu',
    exit: 'Exit course',
  },
  ar: {
    start: 'العربية',
    next: 'التالي',
    submit: 'إرسال',
    go: 'متابعة',
    menu: 'القائمة',
    exit: 'الخروج من الدورة',
  },
};

async function play(page: Page, language: 'en' | 'ar', correct: boolean) {
  const words = WORDS[language];
  const choice = {
    en: [/Reply to the email/, /Report the email/],
    ar: [/الرد على الرسالة/, /الإبلاغ عن الرسالة/],
  }[language][correct ? 1 : 0] as RegExp;
  await page.locator('.haoua-stage').getByRole('button', { name: words.start }).click();
  await page.getByRole('button', { name: words.next }).click();
  await page.getByRole('button', { name: words.next }).click();
  await page.getByRole('radio', { name: choice }).check();
  await page.getByRole('button', { name: words.submit }).click();
  await page.locator('.haoua-stage').getByRole('button', { name: words.go }).click();
}

/** Leaves through Exit course when the suite gave a return address, else as the page closes. */
async function leave(page: Page, language: 'en' | 'ar') {
  const words = WORDS[language];
  await page.getByRole('button', { name: words.menu }).click();
  const exit = page.getByRole('button', { name: words.exit });
  if (await exit.count()) {
    await exit.click();
    await page.waitForURL((url) => !url.pathname.endsWith('/index.html'));
  } else {
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  }
}

test('a learner who passes: no cmi5 rule broken, every statement accepted', async ({ page }) => {
  const testId = await newTest('learner-pass');
  const session = await launch(testId);
  await page.goto(session.launchUrl);
  await play(page, 'en', true);
  await expect(page.locator('.haoua-stage')).toContainText('Well done, you passed');
  await leave(page, 'en');
  await expect.poll(async () => (await verdict(session.id)).recorded).toContain('terminated');
  const found = await verdict(session.id);
  expect(found.violated).toEqual([]);
  expect(found.rejected).toEqual([]);
  expect(found.recorded).toEqual(
    expect.arrayContaining(['initialized', 'completed', 'passed', 'terminated']),
  );
});

test('a learner who fails, then passes in a new session, in Arabic', async ({ page }) => {
  const testId = await newTest('learner-retry');
  await api.post(`${CTS}/tests/${testId}/learner-prefs`, {
    data: { languagePreference: 'ar-AE', audioPreference: 'on' },
  });
  const first = await launch(testId);
  await page.goto(first.launchUrl);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await play(page, 'ar', false);
  await leave(page, 'ar');
  await expect.poll(async () => (await verdict(first.id)).recorded).toContain('terminated');
  const failed = await verdict(first.id);
  expect(failed.violated).toEqual([]);
  expect(failed.rejected).toEqual([]);
  expect(failed.recorded).toEqual(expect.arrayContaining(['completed', 'failed']));

  const second = await launch(testId);
  await page.goto(second.launchUrl);
  // Resumed where the learner left off, the result slide: Try again goes back to the question.
  await expect(page.getByText('هل تريد المتابعة من حيث توقفت؟')).toBeVisible();
  await page.getByRole('button', { name: 'متابعة' }).click();
  await page.locator('.haoua-stage').getByRole('button', { name: 'إعادة المحاولة' }).click();
  await page.getByRole('radio', { name: /الإبلاغ عن الرسالة/ }).check();
  await page.getByRole('button', { name: 'إرسال' }).click();
  await page.locator('.haoua-stage').getByRole('button', { name: 'متابعة' }).click();
  await leave(page, 'ar');
  await expect.poll(async () => (await verdict(second.id)).recorded).toContain('terminated');
  const passed = await verdict(second.id);
  expect(passed.violated).toEqual([]);
  expect(passed.rejected).toEqual([]);
  // No second completed in the registration (spec 9.3.3).
  expect(passed.recorded).toContain('passed');
  expect(passed.recorded).not.toContain('completed');
});

test('Review and Browse launches judge nothing and break no rule', async ({ page }) => {
  for (const launchMode of ['Review', 'Browse'] as const) {
    const testId = await newTest(`learner-${launchMode.toLowerCase()}`);
    const session = await launch(testId, { launchMode });
    await page.goto(session.launchUrl);
    await play(page, 'en', true);
    await leave(page, 'en');
    await expect.poll(async () => (await verdict(session.id)).recorded).toContain('terminated');
    const found = await verdict(session.id);
    expect(found.violated).toEqual([]);
    expect(found.rejected).toEqual([]);
    expect(found.recorded).not.toContain('passed');
    expect(found.recorded).not.toContain('completed');
  }
});

test('the LMS’s own masteryScore decides pass or fail', async ({ page }) => {
  const testId = await newTest('learner-mastery');
  // Our pass mark is 80; the LMS makes it 100, which a right answer still reaches.
  const session = await launch(testId, { masteryScore: 1 });
  await page.goto(session.launchUrl);
  await play(page, 'en', true);
  await leave(page, 'en');
  await expect.poll(async () => (await verdict(session.id)).recorded).toContain('terminated');
  const found = await verdict(session.id);
  expect(found.violated).toEqual([]);
  expect(found.recorded).toContain('passed');
});

test('Phase 5: every new kind of question and a bank draw, no cmi5 rule broken', async ({
  page,
}) => {
  // The phase5 build (scripts/phase5-builds.mjs) as a course of its own in the suite.
  const upload = await api.post(`${CTS}/courses`, {
    headers: { 'Content-Type': 'application/zip' },
    data: readFileSync('e2e/.output/phase5-cmi5.zip') as never,
  });
  expect(upload.ok(), await upload.text()).toBe(true);
  const phase5 = (await upload.json()).id;
  const made = await api.post(`${CTS}/tests`, {
    data: {
      courseId: phase5,
      actor: { account: { name: 'learner-phase5', homePage: 'https://haoua.test' } },
    },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const session = await launch((await made.json()).id);
  await page.goto(session.launchUrl);
  await playPhase5(page, page);
  await leave(page, 'en');
  await expect.poll(async () => (await verdict(session.id)).recorded).toContain('terminated');
  const found = await verdict(session.id);
  expect(found.violated).toEqual([]);
  expect(found.rejected).toEqual([]);
  expect(found.recorded).toEqual(
    expect.arrayContaining(['initialized', 'completed', 'passed', 'terminated']),
  );
});
