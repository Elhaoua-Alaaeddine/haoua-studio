import { expect, type Page, test } from '@playwright/test';

// Icons and illustrations in the player (stage M, ADR 0019), in every browser: drawn as inline
// SVG in the course's colours; an icon sways and a swap turns it into another; an
// illustration's part draws on around its pivot; with reduced motion nothing moves, and the
// swap still happens.

interface Course {
  slides: Array<{ base: { objects: Array<Record<string, unknown>> } }>;
}

const square = (d: string) => ({
  viewBox: [0, 0, 256, 256],
  nodes: [{ tag: 'path', attrs: { d } }],
});

async function withDrawings(page: Page) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    const model = slide?.base.objects[0];
    if (!slide || !model) throw new Error('the sample changed');
    const common = {
      ...model,
      timeline: { startMs: 0, endMs: null },
      animations: [],
      hiddenAtStart: false,
      decorative: false,
    };
    const at = (x: number) => ({ base: { x, y: 500, width: 96, height: 96, rotation: 0 } });
    slide.base.objects.push(
      {
        ...common,
        id: 'iconSway0001',
        type: 'icon',
        name: 'Bell',
        geometry: at(40),
        altText: { en: 'A bell', ar: 'جرس' },
        glyph: { name: 'bell', weight: 'regular', drawing: square('M0 0 H256 V256 Z') },
        colour: '#B91C1C',
        motion: { preset: 'sway', durationMs: 2000, delayMs: 0, loop: true },
        swapTo: null,
      },
      {
        ...common,
        id: 'iconSwap0001',
        type: 'icon',
        name: 'Lock',
        geometry: at(160),
        altText: { en: 'Unlocked', ar: 'مفتوح' },
        glyph: { name: 'lock', weight: 'regular', drawing: square('M0 0 H256 V256 Z') },
        colour: '#1E40AF',
        motion: { preset: 'swap', durationMs: 600, delayMs: 300, loop: false },
        swapTo: { name: 'lock-open', weight: 'regular', drawing: square('M0 0 H128 V256 Z') },
      },
      {
        ...common,
        id: 'drawing0001',
        type: 'illustration',
        name: 'Idea',
        geometry: { base: { x: 300, y: 380, width: 320, height: 240, rotation: 0 } },
        altText: { en: 'An idea', ar: 'فكرة' },
        illustration: {
          id: 'placeholder-idea',
          placeholder: true,
          drawing: {
            viewBox: [0, 0, 800, 600],
            nodes: [
              {
                tag: 'g',
                part: 'rays',
                attrs: {},
                children: [
                  {
                    tag: 'path',
                    attrs: {
                      d: 'M400 60 V110',
                      fill: 'none',
                      stroke: '#B91C1C',
                      'stroke-width': '12',
                    },
                  },
                  { tag: 'circle', attrs: { cx: '400', cy: '270', r: '110', fill: '#1E40AF' } },
                ],
              },
            ],
          },
        },
        parts: [
          {
            name: 'rays',
            pivot: [400, 480],
            motion: { preset: 'drawOn', durationMs: 4000, delayMs: 0, loop: false },
          },
        ],
      },
    );
    await route.fulfill({ response, json: course });
  });
}

/** The running animations inside an object (not the object's own entrance). */
function animations(page: Page, id: string, selector: string) {
  return page.evaluate(
    ([objectId, inner]) => {
      const element = document.querySelector(`[data-object-id="${objectId}"] ${inner}`);
      return (element?.getAnimations() ?? []).map((animation) => ({
        iterations: (animation.effect as KeyframeEffect).getTiming().iterations,
        frames: (animation.effect as KeyframeEffect).getKeyframes().length,
      }));
    },
    [id, selector] as const,
  );
}

test('icons and illustrations draw as pictures with their alt text', async ({ page }) => {
  await withDrawings(page);
  await page.goto('/dev/index.html?slide=2&lang=ar');
  const bell = page.getByRole('img', { name: 'جرس' });
  await expect(bell).toBeVisible();
  await expect(bell.locator('svg path')).toHaveCount(1);
  expect(await bell.evaluate((element) => getComputedStyle(element).color)).toBe(
    'rgb(185, 28, 28)',
  );
  await expect(page.getByRole('img', { name: 'فكرة' })).toBeVisible();
});

test('an icon sways while it shows, and a part draws on around its pivot', async ({ page }) => {
  await withDrawings(page);
  await page.goto('/dev/index.html?slide=2');
  await expect(page.getByRole('img', { name: 'A bell' })).toBeVisible();
  await expect
    .poll(() => animations(page, 'iconSway0001', '.haoua-motion'))
    .toEqual([{ iterations: Number.POSITIVE_INFINITY, frames: 17 }]);
  await expect.poll(async () => (await animations(page, 'drawing0001', 'path')).length).toBe(1);
  const path = page.locator('[data-object-id="drawing0001"] path');
  await expect(path).toHaveAttribute('pathLength', '1');
  await expect(page.locator('[data-object-id="drawing0001"] [data-part="rays"]')).toHaveCSS(
    'transform-origin',
    '400px 480px',
  );
  // The swap's second icon comes in.
  await expect
    .poll(() =>
      page
        .locator('[data-object-id="iconSwap0001"] .haoua-glyph-swap')
        .evaluate((g) => getComputedStyle(g).opacity),
    )
    .toBe('1');
});

test('with reduced motion nothing moves, but the swap still happens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withDrawings(page);
  await page.goto('/dev/index.html?slide=2');
  await expect(page.getByRole('img', { name: 'A bell' })).toBeVisible();
  expect(await animations(page, 'iconSway0001', '.haoua-motion')).toEqual([]);
  expect(await animations(page, 'drawing0001', 'path')).toEqual([]);
  await expect
    .poll(() =>
      page
        .locator('[data-object-id="iconSwap0001"] .haoua-glyph-swap')
        .evaluate((g) => getComputedStyle(g).opacity),
    )
    .toBe('1');
});
