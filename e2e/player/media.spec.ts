import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';

// Stage U in the player, in every browser: the course's music (started by the first click,
// carried across slides, muted for good), the volume and the seekbar in the bar (mirrored in
// Arabic, read-only until a slide has played), and an expired course's message. The music is
// a generated tone, never real audio.

interface Course {
  settings: {
    music?: unknown;
    expiresOn?: string;
    player: { seekbar?: string };
  };
  slides: Array<{ durationMs: number }>;
}

async function sample(page: Page, change: (course: Course) => void) {
  await page.route('**/sample/assets/music.wav', (route) =>
    route.fulfill({ body: testClip(4, 'tone'), contentType: 'audio/wav' }),
  );
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    change(course);
    await route.fulfill({ response, json: course });
  });
  // A browser that plays sound only after a click or key, noting what is played.
  await page.addInitScript(() => {
    const played: string[] = [];
    let active = false;
    (window as unknown as { played: string[] }).played = played;
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => (active = true), { capture: true });
    }
    Object.defineProperty(navigator, 'getAutoplayPolicy', {
      configurable: true,
      value: () => (active ? 'allowed' : 'disallowed'),
    });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!active) return Promise.reject(new DOMException('No click yet', 'NotAllowedError'));
      played.push(this.src);
      return play.call(this).catch(() => {});
    };
  });
}

const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { played: string[] }).played);

const withMusic = (course: Course) => {
  course.settings.music = { asset: 'music.wav', volume: 0.4, duck: true };
};

test('the music starts with the first click, plays across slides once, and stays muted', async ({
  page,
}) => {
  await sample(page, withMusic);
  await page.goto('/dev/index.html?slide=2');
  const mute = page.getByRole('button', { name: 'Mute music' });
  await expect(mute).toBeVisible();
  expect(await played(page)).toEqual([]);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect
    .poll(async () => (await played(page)).filter((src) => src.endsWith('music.wav')))
    .toHaveLength(1);
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  // The same track carries on: it isn't started again.
  expect((await played(page)).filter((src) => src.endsWith('music.wav'))).toHaveLength(1);
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
});

test('the seekbar is read-only until the slide has played, and runs right to left in Arabic', async ({
  page,
}) => {
  await sample(page, (course) => {
    const slide = course.slides[1];
    if (slide) slide.durationMs = 1500;
  });
  await page.goto('/dev/index.html?slide=2&lang=ar');
  const seekbar = page.getByRole('slider', { name: 'الموضع في الشريحة' });
  await expect(seekbar).toHaveAttribute('aria-readonly', 'true');
  expect(await seekbar.evaluate((element) => getComputedStyle(element).direction)).toBe('rtl');
  await expect(page.getByRole('slider', { name: 'مستوى الصوت' })).toHaveValue('100');
  // Played through once: now it moves.
  await expect(seekbar).toHaveAttribute('aria-readonly', 'false', { timeout: 5000 });
  await seekbar.fill('500');
  await expect.poll(() => seekbar.inputValue().then(Number)).toBeLessThan(1500);
});

test('a free seekbar moves from the start', async ({ page }) => {
  await sample(page, (course) => {
    course.settings.player.seekbar = 'free';
    const slide = course.slides[1];
    if (slide) slide.durationMs = 60_000;
  });
  await page.goto('/dev/index.html?slide=2');
  const seekbar = page.getByRole('slider', { name: 'Position in the slide' });
  await expect(seekbar).toHaveAttribute('aria-readonly', 'false');
  await seekbar.fill('30000');
  await expect.poll(() => seekbar.inputValue().then(Number)).toBeGreaterThanOrEqual(30000);
});

test('an expired course says so in both languages and leaves the LMS alone', async ({ page }) => {
  await sample(page, (course) => {
    course.settings.expiresOn = '2020-01-31';
  });
  await page.goto('/dev/index.html?lang=ar');
  const message = page.getByRole('alert');
  await expect(message).toContainText('هذه الدورة لم تعد متاحة. تواصل مع المسؤول لديك.');
  await expect(message).toContainText(
    'This course is no longer available. Contact your administrator.',
  );
  await expect(page.locator('.haoua-stage')).toHaveCount(0);
  // Readable: dark words on its own light background, whatever is behind the player.
  const colours = await message.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.color, style.backgroundColor];
  });
  expect(colours).toEqual(['rgb(17, 24, 39)', 'rgb(255, 255, 255)']);
  // The dev page's preview LMS: not one call.
  const calls = await page.evaluate(
    () => (window as unknown as { lms: { calls: unknown[] } }).lms.calls,
  );
  expect(calls).toEqual([]);
});
