import { expect, type Page, test } from '../test';

// Emphasis in the player (stage AA, ADR 0032), in every browser: the sample's "Why it matters"
// button pulses a second after it appears, on top of where it is; with reduced motion it doesn't
// move, while a colour pulse still rings it.

interface Course {
  slides: Array<{ base: { objects: Array<Record<string, unknown>> } }>;
}

async function emphasised(page: Page, emphasis: Record<string, unknown>) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const button = course.slides[1]?.base.objects.find((object) => object.type === 'button');
    if (!button) throw new Error('the sample changed');
    button.emphasis = emphasis;
    await route.fulfill({ response, json: course });
  });
}

/** The emphasis running on the sample's button: its keyframes and how it combines. */
const running = (page: Page) =>
  page.getByRole('button', { name: 'Why it matters' }).evaluate((element) =>
    element.getAnimations().map((animation) => {
      const effect = animation.effect as KeyframeEffect;
      return {
        composite: effect.composite,
        properties: [
          ...new Set(
            effect
              .getKeyframes()
              .flatMap((frame) =>
                Object.keys(frame).filter(
                  (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
                ),
              ),
          ),
        ],
        iterations: effect.getTiming().iterations,
      };
    }),
  );

test('a pulse plays a second after the button appears, added to where it is', async ({ page }) => {
  await emphasised(page, { effect: 'pulse', durationMs: 1500, repeat: 3, atMs: 1000 });
  await page.goto('/dev/index.html?slide=2');
  await expect(page.getByRole('button', { name: 'Why it matters' })).toBeVisible();
  await expect
    .poll(() => running(page), { timeout: 5000 })
    .toContainEqual({ composite: 'add', properties: ['transform'], iterations: 3 });
});

test('with reduced motion, a pulse doesn’t play, and a colour pulse does', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await emphasised(page, { effect: 'pulse', durationMs: 1500, repeat: 3, atMs: 0 });
  await page.goto('/dev/index.html?slide=2');
  await expect(page.getByRole('button', { name: 'Why it matters' })).toBeVisible();
  await page.waitForTimeout(800);
  expect(await running(page)).toEqual([]);

  await page.unrouteAll({ behavior: 'wait' });
  await emphasised(page, {
    effect: 'colourPulse',
    durationMs: 1500,
    repeat: 3,
    atMs: 0,
    colour: '#B91C1C',
  });
  await page.goto('/dev/index.html?slide=2');
  await expect
    .poll(() => running(page), { timeout: 5000 })
    .toContainEqual({ composite: 'replace', properties: ['boxShadow'], iterations: 3 });
});
