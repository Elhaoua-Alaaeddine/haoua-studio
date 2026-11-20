import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';
import { testVideo } from '../test-video';

// Video in the player (stage Y, ADR 0030): a real MP4 (the generated three-second clip of
// e2e/test-video.ts) plays with the slide's timeline, follows the seekbar and the play/pause
// button, shows its captions in the caption strip in both languages, and can be played and
// stopped by triggers. Playwright's WebKit on Windows can't decode MP4, so these run in
// Chromium and Firefox; Safari on a real Apple device is in Before team rollout.

interface Course {
  settings: { player: { seekbar?: string } };
  assets: unknown[];
  slides: Array<{
    durationMs: number;
    base: { objects: Array<Record<string, unknown>>; triggers: unknown[] };
  }>;
}

test.skip(({ browserName }) => browserName === 'webkit', 'this WebKit build has no MP4 decoder');

/** The sample with a silent video on its second slide; `change` adjusts it. */
async function withVideo(
  page: Page,
  change: (video: Record<string, unknown>) => void = () => {},
  changeCourse: (course: Course) => void = () => {},
) {
  // Served as a web server serves video: in byte ranges, so the browser can move through it.
  await page.route('**/sample/assets/test-video.mp4', (route) => {
    const bytes = testVideo();
    const range = /^bytes=(d+)-(d*)$/.exec(route.request().headers().range ?? '');
    if (!range) {
      return route.fulfill({
        body: bytes,
        contentType: 'video/mp4',
        headers: { 'Accept-Ranges': 'bytes' },
      });
    }
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
    return route.fulfill({
      status: 206,
      body: bytes.subarray(start, end + 1) as typeof bytes,
      contentType: 'video/mp4',
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
      },
    });
  });
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const model = slide?.base.objects[0];
    if (!slide || !model) throw new Error('the sample changed');
    course.settings.player.seekbar = 'free';
    slide.durationMs = 8000;
    course.assets.push({
      key: 'test-video.mp4',
      sha256: 'test',
      ext: 'mp4',
      mime: 'video/mp4',
      bytes: 42_000,
      name: 'Welcome.mp4',
      width: 160,
      height: 90,
      durationMs: 3000,
    });
    const video: Record<string, unknown> = {
      id: 'video0000001',
      name: 'Welcome',
      type: 'video',
      geometry: { base: { x: 800, y: 420, width: 320, height: 180, rotation: 0 } },
      altText: { en: 'A bar moves across the screen', ar: 'شريط يتحرك عبر الشاشة' },
      decorative: false,
      tabOrder: null,
      timeline: { startMs: 0, endMs: null },
      animations: [],
      hiddenAtStart: false,
      media: { base: 'test-video.mp4' },
      poster: { base: null },
      fit: 'contain',
      start: 'timeline',
      muted: true,
      captions: {
        en: [
          { atMs: 0, endMs: 1400, lines: ['Welcome to the course.'] },
          { atMs: 1400, endMs: 3000, lines: ['Let us begin.'] },
        ],
        ar: [{ atMs: 0, endMs: 3000, lines: ['مرحباً بك في الدورة.'] }],
      },
    };
    change(video);
    slide.base.objects.push(video);
    if (video.start === 'trigger') {
      // The sample's "Why it matters" button plays it; a second click of it stops it.
      const button = slide.base.objects.find((object) => object.type === 'button');
      slide.base.triggers = [
        {
          id: 'trigger0play',
          enabled: true,
          event: { type: 'click', target: { kind: 'object', objectId: button?.id } },
          conditions: [],
          actions: [{ type: 'playMedia', objectId: 'video0000001' }],
        },
        {
          id: 'trigger0stop',
          enabled: true,
          event: { type: 'click', target: { kind: 'player', button: 'previous' } },
          conditions: [],
          actions: [{ type: 'stopMedia', objectId: 'video0000001' }],
        },
      ];
    }
    changeCourse(course);
    await route.fulfill({ response, json: course });
  });
}

async function open(page: Page, language: 'en' | 'ar' = 'en') {
  await page.goto(`/dev/index.html?slide=2&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

const video = (page: Page) => page.locator('.haoua-stage video');
const state = (page: Page) =>
  video(page).evaluate((element: HTMLVideoElement) => ({
    at: element.currentTime,
    paused: element.paused,
    width: element.videoWidth,
  }));
const bar = (page: Page) => page.locator('.haoua-bar');

test('plays with the slide, and the bar’s pause and seekbar work it', async ({
  page,
  browserName,
}) => {
  // Nothing here races the clock (CI, 19 Nov: on a slow runner the 3 s clip had played to its
  // end before Pause was pressed): the video starts 20 s into a 30 s slide, the test pauses at
  // once and moves to the video's start, and only Play sets it going.
  await withVideo(
    page,
    (video) => {
      video.timeline = { startMs: 20_000, endMs: null };
    },
    (course) => {
      (course.slides[1] as { durationMs: number }).durationMs = 30_000;
    },
  );
  await open(page);
  await bar(page).getByRole('button', { name: 'Pause' }).click();
  const play = bar(page).getByRole('button', { name: 'Play' });
  await expect(play).toBeVisible();
  const seekbar = page.getByRole('slider', { name: 'Position in the slide' });
  await seekbar.fill('20000');
  await expect(video(page)).toHaveAttribute('aria-label', 'A bar moves across the screen');
  await expect(video(page)).not.toHaveAttribute('controls', '');
  await expect.poll(async () => (await state(page)).width).toBe(160);
  expect((await state(page)).paused).toBe(true);
  // Held: it doesn't move while paused.
  const start = (await state(page)).at;
  await page.waitForTimeout(700);
  expect((await state(page)).at).toBe(start);

  // The seekbar moves it while paused. (Chromium only: the generated clip has no length in its
  // header, which Firefox needs to move through it.)
  if (browserName === 'chromium') {
    await seekbar.fill('22000');
    await expect.poll(async () => (await state(page)).at).toBeCloseTo(2, 1);
    expect((await state(page)).paused).toBe(true);
  }
  const held = (await state(page)).at;
  // Play carries on from there, with the slide.
  await play.click();
  await expect.poll(async () => (await state(page)).at).toBeGreaterThan(held);
  expect(describe(await axe(page))).toEqual([]);
});

for (const language of ['en', 'ar'] as const) {
  test(`its captions show in the caption strip with CC, in ${language === 'en' ? 'English' : 'Arabic'}`, async ({
    page,
    browserName,
  }) => {
    await withVideo(page);
    await open(page, language);
    const cc = bar(page).getByRole('button', {
      name: language === 'en' ? 'Captions' : 'التسميات التوضيحية',
    });
    await expect(cc).toBeVisible();
    await cc.click();
    await expect(page.locator('.haoua-captions')).toHaveText(
      language === 'en' ? /Welcome to the course\.|Let us begin\./ : 'مرحباً بك في الدورة.',
    );
    // The generated clip has no length in its header, which Firefox needs to move through
    // it; an ordinary MP4 in Firefox is in Before team rollout.
    if (language === 'en' && browserName === 'chromium') {
      await page.getByRole('slider', { name: 'Position in the slide' }).fill('2000');
      await expect(page.locator('.haoua-captions')).toHaveText('Let us begin.');
    }
  });
}

test('when it finishes, a trigger takes the learner to the next slide', async ({ page }) => {
  await withVideo(
    page,
    () => {},
    (course) => {
      course.slides[1]?.base.triggers.push({
        id: 'trigger0ended',
        enabled: true,
        event: { type: 'mediaEnd', objectId: 'video0000001' },
        conditions: [],
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      });
    },
  );
  await open(page);
  // The three-second video ends, and the slide moves on (the slide itself is 8 s long).
  await expect(page.locator('.haoua-announcer')).toHaveText(/^Slide 3 of 5/, { timeout: 7000 });
});

test('a video that waits for a trigger plays when asked, and stops back at its start', async ({
  page,
}) => {
  await withVideo(page, (video) => {
    video.start = 'trigger';
  });
  await open(page);
  await page.waitForTimeout(600);
  expect(await state(page)).toMatchObject({ at: 0, paused: true });
  await page.getByRole('button', { name: 'Why it matters' }).click();
  await expect.poll(async () => (await state(page)).at).toBeGreaterThan(0.3);
  // The learner's pause holds it too.
  await bar(page).getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await bar(page).getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  await bar(page).getByRole('button', { name: 'Previous' }).click();
  await expect.poll(async () => state(page)).toMatchObject({ at: 0, paused: true });
});
