import { expect, type Page, test } from '../test';

// Timelines and animations in the player (stage L, ADR 0018), in every browser: an object
// appears at its time, flies in from the start side (the left in English, the right in Arabic),
// without movement when the learner asks for reduced motion, and a cue point runs its trigger.

interface Course {
  slides: Array<{
    durationMs: number;
    base: {
      objects: Array<{ id: string; timeline: unknown; animations: unknown[] }>;
      triggers: unknown[];
      cuePoints?: unknown[];
    };
    layers: Array<{ id: string }>;
  }>;
}

/**
 * The sample, with the second slide's first object flying in after 0.8 s. The fly-in is long, so
 * it is surely still running when a test looks at it, even on a slow runner (CI, 14 and 15 Nov:
 * Firefox drew the object seconds late). The object's ID comes from the course as it is served,
 * not from a second request.
 */
async function timedSample(page: Page, change?: (course: Course) => void) {
  let objectId = '';
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const object = slide?.base.objects[0];
    if (!slide || !object) throw new Error('the sample changed');
    slide.durationMs = 60_000;
    object.timeline = { startMs: 800, endMs: null };
    object.animations = [
      { kind: 'entrance', effect: 'fly', direction: 'start', durationMs: 30_000 },
    ];
    change?.(course);
    objectId = course.slides[1]?.base.objects[0]?.id ?? '';
    await route.fulfill({ response, json: course });
  });
  return async () => {
    await expect.poll(() => objectId).not.toBe('');
    return objectId;
  };
}

// Animations as the course asks for them, whatever the machine's own setting; the tests of
// reduced motion ask for it themselves.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
});

/** The first keyframe of the object's running animation: where it flies in from. */
function firstFrame(page: Page, id: string) {
  return page.evaluate((objectId) => {
    const element = document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`);
    const effect = element?.getAnimations()[0]?.effect as KeyframeEffect | null | undefined;
    return effect ? String(effect.getKeyframes()[0]?.transform ?? '') : null;
  }, id);
}

const object = (page: Page, id: string) => page.locator(`[data-object-id="${id}"]`);

test('an object appears at its time and flies in from the start side', async ({ page }) => {
  const objectId = await timedSample(page);
  await page.goto('/dev/index.html?slide=2');
  const id = await objectId();
  await expect(object(page, id)).toBeAttached();
  // Its time is 0.8 s into the slide. The slide's position and whether the object shows are read
  // together until it shows, so a slow browser can't make either look wrong: hidden whenever the
  // slide is before its time, shown only once the slide is at it (Firefox in pnpm verify, 7 Dec
  // 2026, had passed 0.8 s before a separate look for "hidden").
  const samples: Array<{ atMs: number; shown: boolean }> = [];
  await expect
    .poll(
      async () => {
        const sample = await page.evaluate((objectId) => {
          const player = (window as unknown as { player: { slidePosition: { atMs: number } } })
            .player;
          const element = document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`);
          const style = element ? getComputedStyle(element) : null;
          const shown =
            !!element &&
            style?.display !== 'none' &&
            style?.visibility !== 'hidden' &&
            element.getBoundingClientRect().width > 0;
          return { atMs: player.slidePosition.atMs, shown };
        }, id);
        samples.push(sample);
        return sample.shown;
      },
      { timeout: 15_000, intervals: [50] },
    )
    .toBe(true);
  expect(samples.filter((sample) => sample.atMs < 750 && sample.shown)).toEqual([]);
  expect(samples.find((sample) => sample.shown)?.atMs ?? 0).toBeGreaterThanOrEqual(750);
  // From the left in English: a negative offset.
  await expect.poll(() => firstFrame(page, id)).toMatch(/translate\(-\d/);
});

test('in Arabic the start side is the right', async ({ page }) => {
  const objectId = await timedSample(page);
  await page.goto('/dev/index.html?slide=2&lang=ar');
  const id = await objectId();
  await expect(object(page, id)).toBeVisible();
  await expect.poll(() => firstFrame(page, id)).toMatch(/translate\(\d/);
});

test('with reduced motion, it fades in without moving', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const objectId = await timedSample(page);
  await page.goto('/dev/index.html?slide=2');
  const id = await objectId();
  await expect(object(page, id)).toBeVisible();
  await expect.poll(() => firstFrame(page, id)).toBe('none');
});

test('a cue point runs its trigger', async ({ page }) => {
  let layerId = '';
  const objectId = await timedSample(page, (course) => {
    const slide = course.slides[1];
    const layer = slide?.layers[0];
    if (!slide || !layer) throw new Error('the sample changed');
    layerId = layer.id;
    slide.base.cuePoints = [{ id: 'cue000000001', name: 'Open', atMs: 1000 }];
    slide.base.triggers.push({
      id: 'cuetrigger01',
      enabled: true,
      event: { type: 'cuePoint', cuePointId: 'cue000000001' },
      conditions: [],
      actions: [{ type: 'showLayer', layerId: layer.id }],
    });
  });
  await page.goto('/dev/index.html?slide=2');
  await objectId();
  // The page can finish loading before the course is fetched: wait for the layer's ID.
  await expect.poll(() => layerId).not.toBe('');
  await expect(page.locator(`[data-layer-id="${layerId}"]`)).toBeVisible({ timeout: 10_000 });
});
