import { expect, type Page, test } from '../test';

// Stage R in the player, in every browser: a motion path started when the timeline starts,
// mirrored in Arabic and without movement under reduced motion; a wipe entrance; a fade
// transition between slides. The sample is changed on its way to the page.

interface SampleObject {
  id: string;
  geometry: { base: { x: number }; ar?: { x?: number } };
  timeline: unknown;
  animations: unknown[];
  paths?: unknown[];
}

interface Course {
  slides: Array<{
    durationMs: number;
    transition?: unknown;
    base: { objects: SampleObject[]; triggers: unknown[] };
  }>;
}

const PATH = {
  id: 'path00000001',
  name: 'Line 1',
  shape: 'line',
  dx: 300,
  dy: 100,
  bend: 0,
  durationMs: 1500,
  easing: 'none',
  mirror: true,
};

/** Slide 2's first object with a mirrored Arabic place, changed by `change`. Returns its ID. */
async function changeSample(
  page: Page,
  change: (course: Course, object: SampleObject) => void,
): Promise<() => Promise<string>> {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const object = slide?.base.objects.find((o) => o.geometry.ar?.x !== undefined);
    if (!slide || !object) throw new Error('the sample changed');
    slide.durationMs = 60_000;
    change(course, object);
    await route.fulfill({ response, json: course });
  });
  return async () => {
    const response = await page.request.get('/sample/course.json');
    const course = (await response.json()) as Course;
    return course.slides[1]?.base.objects.find((o) => o.geometry.ar?.x !== undefined)?.id ?? '';
  };
}

function withPath(course: Course, object: SampleObject) {
  object.paths = [PATH];
  course.slides[1]?.base.triggers.push({
    id: 'trigger0path',
    enabled: true,
    event: { type: 'timelineStart' },
    conditions: [],
    actions: [{ type: 'movePath', objectId: object.id, pathId: PATH.id }],
  });
}

const translate = (page: Page, id: string) =>
  page.evaluate((objectId) => {
    const element = document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`);
    return element ? getComputedStyle(element).translate : null;
  }, id);

const running = (page: Page, id: string) =>
  page.evaluate(
    (objectId) =>
      document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`)?.getAnimations()
        .length ?? 0,
    id,
  );

test('an object moves along its path when the timeline starts and stays at the end', async ({
  page,
}) => {
  const objectId = await changeSample(page, withPath);
  await page.goto('/dev/index.html?slide=2');
  const id = await objectId();
  await expect.poll(() => translate(page, id), { timeout: 5000 }).toBe('300px 100px');
  await expect.poll(() => running(page, id)).toBe(0);
});

test('in Arabic the path mirrors with the object’s layout', async ({ page }) => {
  const objectId = await changeSample(page, withPath);
  await page.goto('/dev/index.html?slide=2&lang=ar');
  const id = await objectId();
  await expect.poll(() => translate(page, id), { timeout: 5000 }).toBe('-300px 100px');
});

test('with reduced motion the object is at the end at once, without moving', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const objectId = await changeSample(page, withPath);
  await page.goto('/dev/index.html?slide=2');
  const id = await objectId();
  await expect.poll(() => translate(page, id)).toBe('300px 100px');
  expect(await running(page, id)).toBe(0);
});

test('a wipe enters from the start side, cut off from the other', async ({ page }) => {
  const objectId = await changeSample(page, (_, object) => {
    object.timeline = { startMs: 300, endMs: null };
    object.animations = [
      { kind: 'entrance', effect: 'wipe', direction: 'start', durationMs: 4000 },
    ];
  });
  await page.goto('/dev/index.html?slide=2');
  const id = await objectId();
  const firstClip = () =>
    page.evaluate((objectId) => {
      const element = document.querySelector<HTMLElement>(`[data-object-id="${objectId}"]`);
      const effect = element?.getAnimations()[0]?.effect as KeyframeEffect | null | undefined;
      return effect ? String(effect.getKeyframes()[0]?.clipPath ?? '') : null;
    }, id);
  // English: revealed from the left, so the right is cut off at first.
  await expect
    .poll(firstClip, { timeout: 5000 })
    .toMatch(/^inset\(0(%|px)? 100% 0(%|px)? 0(%|px)?\)$/);
});

test('a slide with a fade comes in over the one before', async ({ page }) => {
  await changeSample(page, (course) => {
    const third = course.slides[2];
    if (third) third.transition = { effect: 'fade', durationMs: 3000 };
  });
  await page.goto('/dev/index.html?slide=2');
  await expect(page.locator('.haoua-slide')).toHaveCount(1);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Both slides while it fades; then only the new one, once the fade has run to its end, however
  // long the browser takes over it (Firefox in CI, 1 Dec: a 3 s fade not over after 6 s).
  await expect(page.locator('.haoua-slide')).toHaveCount(2);
  await page
    .locator('.haoua-slide')
    .last()
    .evaluate((slide) => Promise.all(slide.getAnimations().map((fade) => fade.finished)));
  await expect(page.locator('.haoua-slide')).toHaveCount(1);
});
