import { expect, type Page, test } from '../test';

// The learner's pause (stage X, ADR 0029; WCAG 2.2.1 and 2.2.2), in every browser: the bar's
// play/pause button and Space hold the slide's timeline, so it doesn't move on, and looping
// motion; Space is left to whatever control has focus.

interface Course {
  settings: { player: { seekbar?: string } };
  slides: Array<{
    durationMs: number;
    base: { objects: Array<Record<string, unknown>>; triggers: unknown[] };
  }>;
}

/**
 * The sample, its second slide moving on at its end, with an icon that sways. The slide is
 * 30 s long with a free seekbar: the test moves to just before its end itself, so nothing
 * depends on how long the page took to load (a 2.5 s slide had moved on before a slow CI
 * runner looked, 14 Nov).
 */
async function movingOn(page: Page) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const model = slide?.base.objects[0];
    if (!slide || !model) throw new Error('the sample changed');
    slide.durationMs = 30_000;
    course.settings.player.seekbar = 'free';
    slide.base.triggers.push({
      id: 'trigger0next',
      enabled: true,
      event: { type: 'timelineEnd' },
      conditions: [],
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    slide.base.objects.push({
      ...model,
      id: 'iconSway0001',
      type: 'icon',
      name: 'Bell',
      geometry: { base: { x: 40, y: 500, width: 96, height: 96, rotation: 0 } },
      altText: { en: 'A bell', ar: 'جرس' },
      timeline: { startMs: 0, endMs: null },
      animations: [],
      hiddenAtStart: false,
      decorative: false,
      glyph: {
        name: 'bell',
        weight: 'regular',
        drawing: {
          viewBox: [0, 0, 256, 256],
          nodes: [{ tag: 'path', attrs: { d: 'M0 0 H256 V256 Z' } }],
        },
      },
      colour: '#B91C1C',
      motion: { preset: 'sway', durationMs: 2000, delayMs: 0, loop: true },
      swapTo: null,
    });
    await route.fulfill({ response, json: course });
  });
}

async function open(page: Page, language: 'en' | 'ar' = 'en') {
  await page.goto(`/dev/index.html?slide=2&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
  await expect(page.locator('.haoua-bar')).toBeVisible();
}

const bar = (page: Page) => page.locator('.haoua-bar');
const position = (page: Page) =>
  page.locator('.haoua-seekbar').evaluate((seekbar) => Number((seekbar as HTMLInputElement).value));

/** How the stage's animations are doing, and where the swaying icon is. */
const motion = (page: Page) =>
  page.evaluate(async () => {
    const stage = document.querySelector('.haoua-stage') as HTMLElement;
    const mover = stage.querySelector('[data-object-id="iconSway0001"] .haoua-motion');
    // A pause takes effect at the next frame; under load a read before then still moves.
    await Promise.all(stage.getAnimations({ subtree: true }).map((animation) => animation.ready));
    const states = stage.getAnimations({ subtree: true }).map((animation) => animation.playState);
    return {
      running: states.filter((state) => state === 'running').length,
      paused: states.filter((state) => state === 'paused').length,
      at: mover ? getComputedStyle(mover).transform : '',
    };
  });

test('Pause holds the slide: it does not move on and nothing sways, until Play', async ({
  page,
}) => {
  await movingOn(page);
  await open(page);
  await expect.poll(async () => (await motion(page)).running).toBeGreaterThan(0);
  await bar(page).getByRole('button', { name: 'Pause' }).click();
  const play = bar(page).getByRole('button', { name: 'Play' });
  await expect(play).toBeVisible();
  const held = await motion(page);
  expect(held.running).toBe(0);
  expect(held.paused).toBeGreaterThan(0);

  // Moved to half a second before the slide's end, it waits there: two seconds later it
  // hasn't moved on, the seekbar hasn't moved and the icon is where it was.
  await page.getByRole('slider', { name: 'Position in the slide' }).fill('29500');
  await page.waitForTimeout(2000);
  await expect(page.locator('.haoua-stage')).toContainText('Spot the phishing email');
  expect(await position(page)).toBe(29_500);
  expect((await motion(page)).at).toBe(held.at);

  await play.click();
  await expect(bar(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.locator('.haoua-announcer')).toHaveText(/^Slide 3 of 5/);
});

test('Space pauses and plays when focus is on no control, and is left to a focused button', async ({
  page,
}) => {
  await open(page);
  await page.locator('body').press(' ');
  await expect(bar(page).getByRole('button', { name: 'Play' })).toBeVisible();
  await page.locator('body').press(' ');
  await expect(bar(page).getByRole('button', { name: 'Pause' })).toBeVisible();

  // On a button, Space presses the button.
  await page.getByRole('button', { name: 'Why it matters' }).press(' ');
  await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(bar(page).getByRole('button', { name: 'Pause' })).toBeVisible();
  // On the play/pause button itself, it presses it once, not twice.
  await bar(page).getByRole('button', { name: 'Pause' }).press(' ');
  await expect(bar(page).getByRole('button', { name: 'Play' })).toBeFocused();
});

test('in Arabic the button is named in Arabic, and a new slide plays', async ({ page }) => {
  await open(page, 'ar');
  await bar(page).getByRole('button', { name: 'إيقاف مؤقت' }).click();
  await expect(bar(page).getByRole('button', { name: 'تشغيل' })).toBeVisible();
  await bar(page).getByRole('button', { name: 'التالي' }).click();
  await expect(bar(page).getByRole('button', { name: 'إيقاف مؤقت' })).toBeVisible();
});
