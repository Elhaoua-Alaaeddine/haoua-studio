import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { AU, CORS, lmsState } from '../lms/fake-cmi5-lms.mjs';

// Generates docs/verification/arabic-labels.html (30 Nov follow-up): every player label and
// message, in English and Arabic, grouped by where it appears, each with a screenshot of it in
// place, in Arabic. The native speaker checks them in one sitting. Only the synthetic sample
// course and generic words: nothing from a company's scripts. `pnpm labels:arabic`.
//
// What screen readers hear but nobody sees is shown in a yellow band at the top of its
// screenshot, and the element it belongs to is outlined in red.
//
// The page lists only labels whose Arabic isn't approved yet (ADR 0043): new ones, and ones whose
// Arabic changed since the native speaker approved it. The approved text is kept in
// docs/verification/arabic-labels-approved.json. The player is still driven into every state, so
// a label that can't be shown fails here even when it is approved.

test.describe.configure({ mode: 'serial' });

/** Node's fs and path, typed by hand: the e2e sources have no Node types. */
const { mkdirSync, readFileSync, rmSync, writeFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(name: string): unknown } }
).process.getBuiltinModule('node:fs') as {
  mkdirSync(path: string, options: { recursive: boolean }): void;
  readFileSync(path: string, encoding: 'utf-8'): string;
  rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  writeFileSync(path: string, data: string): void;
};

const DIR = 'docs/verification/arabic-labels';
const PAGE = 'docs/verification/arabic-labels.html';
const APPROVED = 'docs/verification/arabic-labels-approved.json';
/** The timed labels are shown at each of these, for Arabic's number rules. */
const MINUTES = [1, 2, 5, 11] as const;

type Key = string;
interface Bilingual {
  en: string;
  ar: string;
}
/** The words, read from the dev page, which is built from the packages (see beforeAll). */
let DEFAULT_PLAYER_LABELS: Record<'en' | 'ar', Record<string, string>>;
let PLAYER_LABEL_KEYS: string[];
let LAUNCH_MESSAGES: Record<string, Bilingual>;
let COPY_NAMES: { name: Bilingual; description: Bilingual };
/** Approved Arabic, by entry name. */
let approved: Record<string, Bilingual>;
interface Entry {
  group: string;
  /** What the row is called; for a timed label, with its minutes. */
  name: string;
  /** The name its approval is kept under. */
  key: string;
  /** The text as written, which is what gets approved. */
  template: Bilingual;
  en: string;
  ar: string;
  how: 'Shown' | 'Heard' | 'In a client’s LRS';
  where: string;
  shot?: string;
}
const entries: Entry[] = [];
const label = (key: Key): Bilingual => ({
  en: DEFAULT_PLAYER_LABELS.en[key] ?? '',
  ar: DEFAULT_PLAYER_LABELS.ar[key] ?? '',
});
/** Not approved yet: new, or its Arabic changed since it was approved. */
const pending = (key: string, template: Bilingual) => approved[key]?.ar !== template.ar;

/** Adds a row whose screenshot is taken by `take`, which runs only if the label is pending. */
async function row(
  entry: Omit<Entry, 'shot'>,
  file: string,
  take: (path: string) => Promise<unknown>,
) {
  const keep = pending(entry.key, entry.template);
  if (keep) await take(`${DIR}/${file}`);
  entries.push({ ...entry, ...(keep ? { shot: file } : {}) });
}

/** Marks `target`, shows `heard` in a band when given, and saves a screenshot of `area`. */
async function shot(
  page: Page,
  group: string,
  key: Key,
  where: string,
  target: string,
  options: {
    heard?: string;
    area?: string;
    how?: Entry['how'];
    /** A row of its own for this rendering: its name, file and words. */
    variant?: { name: string; file: string; en: string; ar: string };
  } = {},
) {
  const template = label(key);
  if (!pending(key, template)) {
    entries.push({
      group,
      name: options.variant?.name ?? key,
      key,
      template,
      ...(options.variant ? { en: options.variant.en, ar: options.variant.ar } : template),
      how: options.how ?? (options.heard ? 'Heard' : 'Shown'),
      where,
    });
    return;
  }
  await page.evaluate(() => {
    for (const element of document.querySelectorAll('.labels-target')) {
      element.classList.remove('labels-target');
    }
    document.querySelector('.labels-band')?.remove();
  });
  await page.locator(target).evaluateAll((elements) => {
    for (const element of elements) element.classList.add('labels-target');
  });
  if (options.heard) {
    await page.evaluate((heard) => {
      const band = document.createElement('div');
      band.className = 'labels-band';
      band.dir = 'rtl';
      band.textContent = `🔊 ${heard}`;
      document.body.append(band);
    }, options.heard);
  }
  const file = options.variant?.file ?? `${key}.png`;
  const area = options.area && !options.heard ? page.locator(options.area).first() : page;
  await area.screenshot({ path: `${DIR}/${file}`, animations: 'disabled' });
  entries.push({
    group,
    name: options.variant?.name ?? key,
    key,
    template,
    ...(options.variant ? { en: options.variant.en, ar: options.variant.ar } : template),
    how: options.how ?? (options.heard ? 'Heard' : 'Shown'),
    where,
    shot: file,
  });
}

const STYLE = `
  .labels-target { outline: 4px solid #e11d48 !important; outline-offset: 3px !important; }
  .labels-band { position: fixed; inset-inline: 0; top: 0; z-index: 2147483647; padding: 10px 16px;
    background: #fef08a; color: #111827; font: 600 20px Tahoma, sans-serif; border-bottom: 2px solid #ca8a04; }
`;

async function open(
  page: Page,
  options: {
    slide?: number;
    lang?: 'en' | 'ar';
    change?: (course: CourseJson) => void;
    query?: string;
  } = {},
) {
  if (options.change) {
    const change = options.change;
    await page.route('**/sample/course.json', async (route) => {
      const response = await route.fetch();
      const course = (await response.json()) as CourseJson;
      change(course);
      await route.fulfill({ response, json: course });
    });
  }
  const query = new URLSearchParams();
  if (options.slide) query.set('slide', String(options.slide));
  if ((options.lang ?? 'ar') === 'ar') query.set('lang', 'ar');
  await page.goto(`/dev/index.html?${query}${options.query ?? ''}`);
  await page.addStyleTag({ content: STYLE });
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

// biome-ignore lint/suspicious/noExplicitAny: the course as JSON, changed freely here
type CourseJson = any;

const result = (course: CourseJson) => course.slides.find((slide: CourseJson) => slide.result);
const question = (course: CourseJson) => course.slides.find((slide: CourseJson) => slide.question);

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);

/** A timed label's row at `minutes`: the Arabic as shown in `shown`, the English filled in. */
async function atMinutes(
  page: Page,
  key: Key,
  minutes: number,
  shown: string,
  values: Record<string, string> = {},
) {
  const duration = await page.evaluate(
    (n) =>
      (
        window as unknown as { words: { minutes(language: 'en', n: number): string } }
      ).words.minutes('en', n),
    minutes,
  );
  return {
    name: `${key} (${duration})`,
    file: `${key}-${minutes}.png`,
    en: fill(label(key).en, { ...values, duration, minutes: String(minutes) }),
    ar: (await page.locator(shown).first().textContent()) ?? '',
  };
}

test.beforeAll(async ({ browser }) => {
  // Only the pending labels' screenshots stay.
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  approved = (JSON.parse(readFileSync(APPROVED, 'utf-8')) as { labels: Record<string, Bilingual> })
    .labels;
  const page = await browser.newPage({ baseURL: 'http://127.0.0.1:5174' });
  await page.goto('/dev/index.html');
  const words = await page.evaluate(
    () =>
      (
        window as unknown as {
          words: { labels: never; keys: string[]; launch: never; copies: never };
        }
      ).words,
  );
  DEFAULT_PLAYER_LABELS = words.labels;
  PLAYER_LABEL_KEYS = [...words.keys];
  LAUNCH_MESSAGES = words.launch;
  COPY_NAMES = words.copies;
  await page.close();
});

test('the bar', async ({ page }) => {
  const group = 'The bar under the slide';
  await open(page, { slide: 2 });
  // Shown only in courses with music or captions; their names are set either way.
  await page.addStyleTag({
    content: '.haoua-cc, .haoua-music { display: inline-flex !important; }',
  });
  const bar = '.haoua-bar';
  await shot(page, group, 'previous', 'Button, at the end of the bar', '.haoua-previous', {
    area: bar,
  });
  await shot(page, group, 'next', 'Button, at the end of the bar', '.haoua-next', { area: bar });
  await shot(page, group, 'menu', 'Button, at the start of the bar', '.haoua-menu-button', {
    area: bar,
  });
  await shot(page, group, 'controls', 'The bar’s name', bar, { heard: label('controls').ar });
  await shot(page, group, 'progress', 'The progress bar’s name', '.haoua-progress', {
    heard: label('progress').ar,
  });
  await shot(page, group, 'seekbar', 'The seekbar’s name', '.haoua-seekbar', {
    heard: label('seekbar').ar,
  });
  await shot(page, group, 'volume', 'The volume’s name', '.haoua-volume', {
    heard: label('volume').ar,
  });
  await shot(page, group, 'muteMusic', 'The music button’s name', '.haoua-music', {
    heard: label('muteMusic').ar,
  });
  await shot(page, group, 'captions', 'The CC button’s name: “CC, …”', '.haoua-cc', {
    heard: `CC، ${label('captions').ar}`,
  });
  await shot(page, group, 'pause', 'The play/pause button, while the slide plays', '.haoua-play', {
    heard: label('pause').ar,
  });
  await page.locator('.haoua-play').click();
  await shot(page, group, 'play', 'The play/pause button, while paused', '.haoua-play', {
    heard: label('play').ar,
  });
  await page.locator('.haoua-play').click();
  await page.locator('.haoua-next').click();
  await expect(page.locator('.haoua-announcer')).toContainText('3');
  const announced = (await page.locator('.haoua-announcer').textContent()) ?? '';
  await shot(
    page,
    group,
    'slideOf',
    'Heard when a slide starts; also the progress bar’s value',
    '.haoua-progress',
    {
      heard: announced,
    },
  );
});

test('the language switch, from the English bar', async ({ page }) => {
  await open(page, { slide: 2, lang: 'en' });
  await shot(
    page,
    'The bar under the slide',
    'languageName',
    'The language switch shows the other language by its own name',
    '.haoua-language',
    {
      area: '.haoua-bar',
    },
  );
});

test('the menu and visited buttons', async ({ page }) => {
  const group = 'The menu';
  await open(page, { slide: 2 });
  // The slide's reveal button, opened and closed: its tick.
  await page.locator('.haoua-stage button').filter({ hasText: 'لماذا' }).first().click();
  await page.locator('.haoua-layer:not([hidden]) button').last().click();
  await shot(
    page,
    'On the slide',
    'visited',
    'Heard after a button that opened its layer, with its tick',
    '.haoua-tick',
    {
      heard: label('visited').ar,
    },
  );
  await page.locator('.haoua-menu-button').click();
  await shot(page, group, 'accessibility', 'The last item of the menu', '.haoua-menu-statement');
  await shot(page, group, 'closeMenu', 'The menu’s close button', '.haoua-menu-close', {
    heard: label('closeMenu').ar,
  });
});

test('a question and its marks', async ({ page }) => {
  const group = 'Questions';
  await open(page, { slide: 4 });
  await shot(page, group, 'submit', 'Button in the bar, on a question', '.haoua-submit', {
    area: '.haoua-bar',
  });
  await page.getByRole('radio', { name: /الإبلاغ عن الرسالة/ }).check();
  await page.locator('.haoua-submit').click();
  await shot(
    page,
    group,
    'answerCorrect',
    'Heard with the ✓ on a right answer after Submit',
    '.haoua-choice-mark:not([hidden])',
    {
      heard: label('answerCorrect').ar,
    },
  );
  await open(page, { slide: 4 });
  await page.getByRole('radio', { name: /الرد على الرسالة/ }).check();
  await page.locator('.haoua-submit').click();
  await shot(
    page,
    group,
    'answerIncorrect',
    'Heard with the ✗ on a wrong answer after Submit',
    '.haoua-choice-mark:not([hidden])',
    {
      heard: label('answerIncorrect').ar,
    },
  );
});

/** The sample with every answer failing, its failed layer's button starting review. */
function reviewing(course: CourseJson) {
  course.settings.quiz.passMarkPercent = 101;
  const failed = result(course).layers.find(
    (layer: CourseJson) => layer.id === result(course).result.failedLayerId,
  );
  for (const trigger of failed.triggers) {
    if (trigger.actions.some((action: CourseJson) => action.type === 'retryQuiz')) {
      trigger.actions = [{ type: 'reviewQuiz' }];
    }
  }
}

test('review', async ({ page }) => {
  const group = 'Review quiz';
  for (const [key, answer] of [
    ['reviewCorrect', /الإبلاغ عن الرسالة/],
    ['reviewIncorrect', /الرد على الرسالة/],
    ['reviewUnanswered', null],
  ] as const) {
    await open(page, { slide: answer ? 4 : 5, change: reviewing });
    if (answer) {
      await page.getByRole('radio', { name: answer }).check();
      await page.locator('.haoua-submit').click();
      await page.locator('.haoua-layer:not([hidden]) button').last().click();
    }
    await page.locator('.haoua-layer:not([hidden]) button').last().click();
    await expect(page.locator('.haoua-review')).toBeVisible();
    await shot(page, group, key, 'The line over a question in review', '.haoua-review', {
      area: '.haoua-stage',
    });
    await page.unrouteAll();
  }
});

test('resume', async ({ page }) => {
  const group = 'Coming back to a course';
  await open(page, { slide: 3 });
  // The mock LMS keeps the data; its call log has only the length.
  const resume = await page.evaluate(() =>
    (window as unknown as { lms: { getResume(): string } }).lms.getResume(),
  );
  await page.goto(`/dev/index.html?lang=ar&resume=${encodeURIComponent(resume)}`);
  await page.addStyleTag({ content: STYLE });
  await expect(page.locator('.haoua-resume')).toBeVisible();
  await shot(
    page,
    group,
    'resumeTitle',
    'The question when a learner comes back',
    '.haoua-resume-title',
  );
  await shot(page, group, 'resumeYes', 'Its first button', '.haoua-resume-yes');
  await shot(page, group, 'resumeNo', 'Its second button', '.haoua-resume-no');
});

test('an expired course, and a link', async ({ page }) => {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as CourseJson;
    course.settings.expiresOn = '2020-01-31';
    await route.fulfill({ response, json: course });
  });
  await page.goto('/dev/index.html?lang=ar');
  await page.addStyleTag({ content: STYLE });
  await shot(
    page,
    'Messages instead of the course',
    'expired',
    'Instead of the course, after its last day',
    '[role="alert"]',
  );
  await page.unrouteAll();

  await open(page, {
    slide: 2,
    change: (course) => {
      const text = course.slides[1].base.objects.find(
        (object: CourseJson) => object.type === 'text',
      );
      for (const language of ['en', 'ar']) {
        text.content[language].push({
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: language === 'en' ? 'Read the policy.' : 'اقرأ السياسة.',
              marks: { link: { href: 'https://training.example/policy' } },
            },
          ],
        });
      }
    },
  });
  await shot(
    page,
    'On the slide',
    'opensInNewWindow',
    'Heard after each link in slide text',
    'a.haoua-link',
    {
      heard: `اقرأ السياسة. ${label('opensInNewWindow').ar}`,
    },
  );
});

test('narration: the Start overlay and captions', async ({ page }) => {
  // A browser that blocks sound until the learner clicks, as browsers do by default.
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException('No click yet', 'NotAllowedError'));
    Object.defineProperty(navigator, 'getAutoplayPolicy', {
      configurable: true,
      value: () => 'disallowed',
    });
  });
  await page.route('**/sample/assets/voice-*.wav', (route) =>
    route.fulfill({ body: '', contentType: 'audio/wav' }),
  );
  await open(page, {
    slide: 2,
    change: (course) => {
      course.slides[1].base.audio = ['en', 'ar'].map((language) => ({
        id: `clip${language}000001`,
        name: `S02_${language}.wav`,
        language,
        asset: `voice-${language}.wav`,
        startMs: 0,
        durationMs: 3000,
        segments: [{ code: 'S02_01', atMs: 0 }],
        captions: [
          {
            atMs: 0,
            endMs: 3000,
            lines: [language === 'en' ? 'Check the sender.' : 'تحقّق من المرسل.'],
          },
        ],
      }));
    },
  });
  await expect(page.locator('.haoua-start')).toBeVisible();
  await shot(
    page,
    'On the slide',
    'start',
    'Over the slide when the browser waits for a click to play sound',
    '.haoua-start-button',
  );
  await page.locator('.haoua-start-button').click();
  await page.locator('.haoua-menu-button').click();
  await page.locator('.haoua-menu-statement button').click();
  await shot(
    page,
    'The accessibility statement',
    'statementCaptions',
    'A line of the statement, in a course with captions',
    '.haoua-statement p:nth-of-type(3)',
  );
});

test('a timed quiz', async ({ page }) => {
  const group = 'A timed quiz';
  const timed =
    (minutes: number, moreTime = true) =>
    (course: CourseJson) => {
      result(course).result.timeLimit = moreTime
        ? { minutes, moreTime: true }
        : {
            minutes,
            moreTime: false,
            noMoreTimeReason: { en: 'It is a timed test.', ar: 'إنه اختبار موقوت.' },
          };
    };
  await page.clock.install();
  await open(page, { slide: 4, change: timed(1) });
  await page.clock.runFor(5_000);
  await shot(page, group, 'timeLeft', 'In the bar while the clock runs', '.haoua-clock', {
    area: '.haoua-bar',
  });
  await page.clock.runFor(36_000);
  await expect(page.locator('.haoua-more-time')).toBeVisible();
  await shot(
    page,
    group,
    'moreTimeTitle',
    'The dialog 20 seconds before the end',
    '#haoua-more-time-title',
  );
  await shot(page, group, 'moreTimeYes', 'Its first button', '.haoua-more-time .haoua-resume-yes');
  await shot(page, group, 'moreTimeNo', 'Its second button', '.haoua-more-time .haoua-resume-no');
  await page.keyboard.press('Escape');
  await expect(page.locator('.haoua-more-time')).toHaveCount(0);
  // Its question at each number of minutes in all. The player offers ten times the limit, so
  // the dialog is opened by hand for these.
  for (const minutes of MINUTES) {
    await page.evaluate(
      (n) =>
        (window as unknown as { words: { askMoreTime(n: number): void } }).words.askMoreTime(n),
      minutes,
    );
    await expect(page.locator('#haoua-more-time-text')).toBeVisible();
    await shot(
      page,
      group,
      'moreTimeText',
      `Its question, when the time in all with the extra time is ${minutes} minutes`,
      '#haoua-more-time-text',
      { variant: await atMinutes(page, 'moreTimeText', minutes, '#haoua-more-time-text') },
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('.haoua-more-time')).toHaveCount(0);
  }
  await page.clock.runFor(20_000);
  await expect(page.locator('.haoua-time-up')).toBeVisible();
  await shot(page, group, 'timeUp', 'The line over the result slide', '.haoua-time-up', {
    area: '.haoua-stage',
  });
  await page.unrouteAll();

  for (const [key, minutes] of [
    ['fiveMinutesLeft', 6],
    ['oneMinuteLeft', 2],
  ] as const) {
    await open(page, { slide: 4, change: timed(minutes) });
    await page.clock.runFor(61_000);
    await expect(page.locator('.haoua-announcer')).toHaveText(label(key).ar);
    await shot(page, group, key, 'Heard as the time left passes it', '.haoua-clock', {
      heard: label(key).ar,
    });
    await page.unrouteAll();
  }
});

test('attempts', async ({ page }) => {
  await open(page, {
    slide: 4,
    change: (course) => {
      result(course).result.attempts = 1;
    },
  });
  await page.getByRole('radio', { name: /الرد على الرسالة/ }).check();
  await page.locator('.haoua-submit').click();
  await page.locator('.haoua-layer:not([hidden]) button').last().click();
  await expect(page.locator('.haoua-no-attempts')).toBeVisible();
  await shot(
    page,
    'A quiz’s result',
    'noAttemptsLeft',
    'In place of Try again, after the last attempt',
    '.haoua-no-attempts',
    {
      area: '.haoua-stage',
    },
  );
});

test('the accessibility statement', async ({ page }) => {
  const group = 'The accessibility statement';
  const reason = { en: 'It is a timed test.', ar: 'إنه اختبار موقوت.' };
  let quiz = '';
  const statement = async (minutes: number, moreTime: boolean) => {
    await open(page, {
      slide: 2,
      change: (course) => {
        quiz = result(course).title.en;
        result(course).result.timeLimit = moreTime
          ? { minutes, moreTime: true }
          : { minutes, moreTime: false, noMoreTimeReason: reason };
        delete course.accessibilityContact;
      },
    });
    await page.locator('.haoua-menu-button').click();
    await page.locator('.haoua-menu-statement button').click();
  };
  const line = (text: string) => `.haoua-statement p >> text=${text}`;

  await statement(10, true);
  await shot(page, group, 'statementAim', 'Its first line', line('WCAG'));
  await shot(page, group, 'statementKeyboard', 'Using the course with a keyboard', line('Tab'));
  await shot(page, group, 'statementLanguage', 'In a course in two languages', line('اللغة'));
  await shot(page, group, 'statementZoom', 'Zooming in', line('كبّر'));
  await shot(page, group, 'statementContact', 'Its last line', line('فتواصل'));
  await shot(
    page,
    group,
    'yourAdministrator',
    'Whom it names before a course has a contact',
    line('المسؤول'),
  );
  await shot(page, group, 'close', 'Its button', '.haoua-statement-close');
  await row(
    {
      group,
      name: 'accessibility (title)',
      key: 'accessibility (title)',
      template: label('accessibility'),
      ...label('accessibility'),
      how: 'Shown',
      where: 'The statement’s title, as the menu item',
    },
    'accessibility-title.png',
    (path) => page.locator('.haoua-statement-title').screenshot({ path }),
  );
  await page.unrouteAll();

  // The timed lines at each number of minutes, for Arabic's number rules.
  for (const minutes of MINUTES) {
    for (const moreTime of [true, false]) {
      await statement(minutes, moreTime);
      const key = moreTime ? 'statementTimed' : 'statementNotExtended';
      const target = line(moreTime ? 'وقت إضافي' : 'لا يمكن تمديده');
      await shot(
        page,
        group,
        key,
        moreTime
          ? `For each timed quiz with more time, here ${minutes} minutes long`
          : `For a timed quiz without more time, with the author’s reason, here ${minutes} minutes long`,
        target,
        { variant: await atMinutes(page, key, minutes, target, { quiz, reason: reason.en }) },
      );
      await page.unrouteAll();
    }
  }
});

test('the new kinds of question', async ({ page }) => {
  const group = 'Drag and drop, matching, sequence, text entry and numeric';
  const targets = [
    { id: 'target000001', reportingId: 'Q01_1', text: { en: 'Do this', ar: 'افعل هذا' } },
    {
      id: 'target000002',
      reportingId: 'Q01_2',
      text: { en: 'Never do this', ar: 'لا تفعل هذا أبداً' },
    },
  ];
  const as = (patch: object) => (course: CourseJson) =>
    Object.assign(question(course).question, patch);

  await open(page, {
    slide: 4,
    change: as({ type: 'matching', matchBy: 'dropdown', targets, pairs: {} }),
  });
  await shot(
    page,
    group,
    'chooseOption',
    'The first line of a matching question’s drop-downs',
    '.haoua-match-select',
    {
      area: '.haoua-stage',
    },
  );
  await page.unrouteAll();

  await open(page, {
    slide: 4,
    change: as({ type: 'numeric', choices: [], numeric: { from: 24, to: 24 } }),
  });
  await page.locator('.haoua-answer-input').fill('عشرون');
  await shot(
    page,
    group,
    'typeNumber',
    'Under the box when what is typed isn’t a number',
    '.haoua-answer-hint',
    {
      area: '.haoua-stage',
    },
  );
  await shot(
    page,
    group,
    'yourAnswer',
    'The name of the box learners type in',
    '.haoua-answer-input',
    {
      heard: label('yourAnswer').ar,
    },
  );
  await page.unrouteAll();

  await open(page, { slide: 4, change: as({ type: 'dragDrop', targets, pairs: {} }) });
  await shot(
    page,
    group,
    'itemsToPlace',
    'The name of the list the items start in',
    '.haoua-drag-pool',
    {
      heard: label('itemsToPlace').ar,
    },
  );
  const item = page.locator('.haoua-drag-item').first();
  await item.focus();
  await page.keyboard.press('Space');
  await shot(
    page,
    group,
    'pickedUp',
    'Heard when an item is picked up from the keyboard',
    '.haoua-drag-item.haoua-held',
    {
      heard: (await page.locator('.haoua-announcer').textContent()) ?? '',
    },
  );
  await page.keyboard.press('Enter');
  await shot(
    page,
    group,
    'placedIn',
    'Heard when it is put in a place',
    '.haoua-drop .haoua-drag-item',
    {
      heard: (await page.locator('.haoua-announcer').textContent()) ?? '',
    },
  );
  await item.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await shot(page, group, 'putBack', 'Heard when Escape puts it back', '.haoua-drag-item', {
    heard: (await page.locator('.haoua-announcer').textContent()) ?? '',
  });
  await page.unrouteAll();

  await open(page, { slide: 4, change: as({ type: 'sequence' }) });
  const row = page.locator('.haoua-seq-item').last();
  await row.focus();
  await page.keyboard.press('Space');
  await shot(
    page,
    group,
    'pickedUpInOrder',
    'Heard when a sequence’s item is picked up',
    '.haoua-seq-item.haoua-held',
    {
      heard: (await page.locator('.haoua-announcer').textContent()) ?? '',
    },
  );
  await page.keyboard.press('ArrowUp');
  await shot(page, group, 'movedTo', 'Heard as it moves', '.haoua-seq-item.haoua-held', {
    heard: (await page.locator('.haoua-announcer').textContent()) ?? '',
  });
});

/** The packaged sample as cmi5, with a made-up LMS (as e2e/lms/cmi5.spec.ts). */
async function cmi5(page: Page, context: BrowserContext, options: Record<string, unknown> = {}) {
  const LMS = 'https://lms.example';
  const lms = lmsState(options);
  await context.route(`${LMS}/**`, async (route) => {
    const request = route.request();
    const reply = lms.answer(
      request.method(),
      new URL(request.url()),
      request.headers().authorization,
      request.postData() ?? undefined,
    );
    if (!reply) return route.abort('internetdisconnected');
    return route.fulfill({
      status: reply.status,
      headers: { ...CORS, ...(reply.contentType ? { 'Content-Type': reply.contentType } : {}) },
      ...(reply.body !== undefined ? { body: reply.body } : {}),
    });
  });
  const query = new URLSearchParams({
    endpoint: `${LMS}/xapi/`,
    fetch: `${LMS}/fetch`,
    actor: JSON.stringify({ objectType: 'Agent', account: { homePage: LMS, name: 'learner-42' } }),
    registration: '6fa459ea-ee8a-3ca4-894e-db77e160355e',
    activityId: AU,
  });
  await page.goto(`http://127.0.0.1:5175/package-cmi5/index.html?${query}`);
}

test('cmi5: Exit course, and the message after a reload', async ({ page, context }) => {
  await cmi5(page, context, {
    languagePreference: 'ar-AE',
    returnURL: 'https://lms.example/course/view',
  });
  await page.addStyleTag({ content: STYLE });
  await page.locator('.haoua-menu-button').click();
  await shot(
    page,
    'The menu',
    'exitCourse',
    'The menu’s last item, in a cmi5 course the LMS gave a return address',
    '.haoua-menu-exit',
  );
  await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.addStyleTag({ content: STYLE });
  const words = LAUNCH_MESSAGES.sessionUsed as Bilingual;
  await row(
    {
      group: 'Messages instead of the course',
      name: 'sessionUsed',
      key: 'sessionUsed',
      template: words,
      ...words,
      how: 'Shown',
      where: 'After a cmi5 course’s page is reloaded',
    },
    'sessionUsed.png',
    (path) => page.screenshot({ path }),
  );
});

test('a package that can’t start', async ({ page }) => {
  for (const [name, where, broken] of [
    ['unavailable', 'When the course can’t be loaded', { abort: true }],
    ['tooNew', 'When the course needs a newer player', { abort: false }],
  ] as const) {
    await page.route('**/package/course.json', async (route) => {
      if (broken.abort) return route.abort();
      const response = await route.fetch();
      const course = (await response.json()) as CourseJson;
      course.formatVersion = 999;
      return route.fulfill({ response, json: course });
    });
    await page.goto('http://127.0.0.1:5175/package/index.html');
    await expect(page.getByRole('alert')).toBeVisible();
    const words = LAUNCH_MESSAGES[name] as Bilingual;
    await row(
      {
        group: 'Messages instead of the course',
        name,
        key: name,
        template: words,
        ...words,
        how: 'Shown',
        where,
      },
      `${name}.png`,
      (path) => page.screenshot({ path }),
    );
    await page.unrouteAll();
  }
});

// Stage AJ (ADR 0050): each starter illustration's alt text, which screen readers read out once an
// author makes the illustration meaningful. Shown beside the drawing, in Haoua's default colours.
const ILLUSTRATIONS = 'apps/editor/src/illustrations/starter';
/** Haoua's default colour roles (DEFAULT_PALETTE), as the picker shows the drawings. */
const ROLE_COLOURS: Record<string, string> = {
  primary: '#1E40AF',
  secondary: '#E5E7EB',
  accent: '#B91C1C',
  textAccent: '#1E40AF',
  bodyText: '#1F2937',
  background: '#F8FAFC',
};

test('illustrations: their alt text', async ({ page }) => {
  const group = 'Illustrations: alt text';
  const alts = JSON.parse(readFileSync(`${ILLUSTRATIONS}/alt-text.json`, 'utf-8')) as Record<
    string,
    Bilingual
  >;
  const css = Object.entries(ROLE_COLOURS)
    .map(([role, colour]) => `.role-${role}{fill:${colour}}.role-${role}-stroke{stroke:${colour}}`)
    .join('');
  for (const [id, words] of Object.entries(alts)) {
    const svg = readFileSync(`${ILLUSTRATIONS}/${id}.svg`, 'utf-8').replace(
      /<circle id="pivot-[^"]*"[^>]*\/>/g,
      '',
    );
    await row(
      {
        group,
        name: id,
        key: `illustration:${id}`,
        template: words,
        ...words,
        how: 'Heard',
        where: 'Read out by screen readers when the author makes the illustration meaningful',
      },
      `illustration-${id}.png`,
      async (path) => {
        await page.setViewportSize({ width: 640, height: 560 });
        await page.setContent(
          `<style>${css} body{margin:0;background:${ROLE_COLOURS.background}} svg{width:640px;height:480px;display:block} p{margin:0;padding:12px 16px;background:#fef3c7;font:20px/1.5 Tahoma,sans-serif}</style><p dir="rtl" lang="ar"></p>${svg}`,
        );
        await page.locator('p').evaluate((element, text) => {
          element.textContent = text;
        }, words.ar);
        await page.screenshot({ path });
      },
    );
  }
});

test.afterAll(() => {
  // Every label in the player's list was shown in place.
  const listed = new Set(entries.map((entry) => entry.key));
  const missing = PLAYER_LABEL_KEYS.filter((key) => !listed.has(key));
  if (missing.length) throw new Error(`Not shown in place: ${missing.join(', ')}`);
  for (const [name, words, where] of [
    [
      'LRS copies: name',
      COPY_NAMES.name,
      'The category marking copies of the LMS record, in a client’s LRS. Not in the course.',
    ],
    ['LRS copies: description', COPY_NAMES.description, 'Its description'],
  ] as const) {
    entries.push({
      group: 'In a client’s LRS',
      name,
      key: name,
      template: words,
      ...words,
      how: 'In a client’s LRS',
      where,
    });
  }
  // An approval for a label the player no longer has is out of date.
  const known = new Set(entries.map((entry) => entry.key));
  const stale = Object.keys(approved).filter((key) => !known.has(key));
  if (stale.length) throw new Error(`${APPROVED} names labels that are gone: ${stale.join(', ')}`);
  const shown = entries.filter((entry) => pending(entry.key, entry.template));
  console.log(
    `Arabic labels: ${shown.length} rows to review (${new Set(shown.map((entry) => entry.key)).size} labels); ${Object.keys(approved).length} approved.`,
  );
  const html = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const groups = [...new Set(shown.map((entry) => entry.group))];
  const sections = groups
    .map((group) => {
      const rows = shown
        .filter((entry) => entry.group === group)
        .map(
          (entry) => `<tr>
  <td><code>${html(entry.name)}</code><br><small>${html(entry.how)}: ${html(entry.where)}</small></td>
  <td lang="en">${html(entry.en)}</td>
  <td lang="ar" dir="rtl" class="ar">${html(entry.ar)}</td>
  <td>${entry.shot ? `<a href="arabic-labels/${entry.shot}"><img src="arabic-labels/${entry.shot}" alt="${html(`${entry.name} in place, in Arabic`)}" loading="lazy"></a>` : '<small>No screenshot: not in the course</small>'}</td>
  <td class="check"><label><input type="checkbox"> Right</label></td>
</tr>`,
        )
        .join('\n');
      return `<h2>${html(group)}</h2>
<table>
<thead><tr><th>Label</th><th>English</th><th>Arabic</th><th>In place (Arabic)</th><th>Check</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`;
    })
    .join('\n');
  writeFileSync(
    PAGE,
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Arabic player labels</title>
<style>
  body { font: 15px/1.5 "Segoe UI", Tahoma, sans-serif; margin: 24px; color: #111827; }
  table { border-collapse: collapse; width: 100%; margin-block-end: 32px; }
  th, td { border: 1px solid #d1d5db; padding: 8px; vertical-align: top; text-align: start; }
  td.ar { font: 18px/1.6 Tahoma, sans-serif; }
  img { max-width: 360px; border: 1px solid #e5e7eb; }
  .check { white-space: nowrap; }
</style>
</head>
<body>
<h1>Arabic player labels</h1>
<p>The words the player shows or says whose Arabic a native speaker hasn't approved yet: new ones, and ones changed since they were approved. Each is in English and Arabic, grouped by where it appears, with a screenshot of it in place in Arabic. Labels with a number of minutes are shown at ${MINUTES.join(', ')} minutes. What screen readers hear but nobody sees is in the yellow band at the top of its screenshot; what it belongs to is outlined in red. Generic words only: nothing from a company's scripts. Made by <code>pnpm labels:arabic</code> from the synthetic sample course.</p>
<p>The ${Object.keys(approved).length} approved labels are in <code>arabic-labels-approved.json</code>, with the text approved; once these are approved, they go there too. Note anything to change next to it; a course can override any label (Course settings › Player labels), and Haoua's own wording changes for every course.</p>
${sections || '<p><strong>Every label is approved.</strong></p>'}
</body>
</html>
`,
  );
});
