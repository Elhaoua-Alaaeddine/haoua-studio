import { expect, type Page, test } from '@playwright/test';
import { testClip } from '../test-clips';

// Voiceovers and captions in the player (stage N, ADR 0020), in every browser: the Start
// overlay when the browser blocks sound, the clip played at its time, captions under the
// slide with the CC button, in the learner's language. The clips are generated silence and
// tones of known lengths, never speech.

interface Course {
  slides: Array<{ base: { audio?: unknown[] } }>;
}

const clip = (language: 'en' | 'ar', asset: string) => ({
  id: `clip${language}000001`,
  name: `S02_${language}.wav`,
  language,
  asset,
  startMs: 0,
  durationMs: 3000,
  segments: [
    { code: 'S02_01', atMs: 0 },
    { code: 'S02_02', atMs: 1500 },
  ],
  captions:
    language === 'en'
      ? [
          { atMs: 0, endMs: 1500, lines: ['Phishing emails pretend', 'to be someone you trust.'] },
          { atMs: 1500, endMs: 3000, lines: ['Check the sender.'] },
        ]
      : [
          { atMs: 0, endMs: 1500, lines: ['رسائل التصيّد تنتحل صفة جهة تثق بها.'] },
          { atMs: 1500, endMs: 3000, lines: ['تحقّق من المرسل.'] },
        ],
});

/** The sample, with a voiceover in both languages on its second slide. */
async function voicedSample(page: Page, options: { policy?: 'known' | 'unknown' } = {}) {
  await page.route('**/sample/assets/voice-*.wav', (route) =>
    route.fulfill({ body: testClip(3, 'tone'), contentType: 'audio/wav' }),
  );
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const slide = course.slides[1];
    if (!slide) throw new Error('the sample changed');
    slide.base.audio = [clip('en', 'voice-en.wav'), clip('ar', 'voice-ar.wav')];
    await route.fulfill({ response, json: course });
  });
  // A browser that blocks sound until the learner clicks or presses a key, as Chromium,
  // Firefox and Safari do by default (Playwright's browsers allow it, and say so unreliably).
  // It notes what the player asks to play.
  await page.addInitScript(
    ({ policy }) => {
      const played: string[] = [];
      let active = false;
      (window as unknown as { played: string[] }).played = played;
      for (const type of ['pointerdown', 'keydown']) {
        window.addEventListener(type, () => (active = true), { capture: true });
      }
      Object.defineProperty(navigator, 'userActivation', {
        configurable: true,
        get: () => ({ hasBeenActive: active, isActive: active }),
      });
      Object.defineProperty(navigator, 'getAutoplayPolicy', {
        configurable: true,
        // "unknown": no browser hint, so only a refused clip can tell.
        value: policy === 'unknown' ? undefined : () => (active ? 'allowed' : 'disallowed'),
      });
      if (policy === 'unknown') {
        Object.defineProperty(navigator, 'userActivation', {
          configurable: true,
          value: undefined,
        });
      }
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        if (!active) return Promise.reject(new DOMException('No click yet', 'NotAllowedError'));
        played.push(this.src);
        return play.call(this).catch(() => {});
      };
    },
    { policy: options.policy ?? 'known' },
  );
}

const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { played: string[] }).played);

test('the Start overlay waits for the learner, then the voiceover plays', async ({ page }) => {
  await voicedSample(page);
  await page.goto('/dev/index.html?slide=2');
  const start = page.getByRole('button', { name: 'Start', exact: true });
  // The dev server can take a while to serve the page the first time.
  await expect(start).toBeVisible({ timeout: 15_000 });
  await expect(start).toBeFocused();
  // Nothing plays behind it.
  expect(await played(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(start).toBeHidden();
  await expect.poll(() => played(page)).toEqual([expect.stringContaining('voice-en.wav')]);
});

test('where the browser can’t say, the first refused clip brings the overlay', async ({ page }) => {
  await voicedSample(page, { policy: 'unknown' });
  await page.goto('/dev/index.html?slide=2');
  const start = page.getByRole('button', { name: 'Start', exact: true });
  await expect(start).toBeVisible({ timeout: 15_000 });
  await start.click();
  await expect(start).toBeHidden();
  await expect.poll(() => played(page)).toEqual([expect.stringContaining('voice-en.wav')]);
});

test('captions show under the slide with CC, in the learner’s language', async ({ page }) => {
  await voicedSample(page);
  await page.goto('/dev/index.html?slide=2&lang=ar');
  await page.getByRole('button', { name: 'ابدأ' }).click();
  const cc = page.getByRole('button', { name: 'التسميات التوضيحية' });
  await expect(cc).toHaveAttribute('aria-pressed', 'false');
  await cc.click();
  await expect(cc).toHaveAttribute('aria-pressed', 'true');
  const captions = page.locator('.haoua-captions');
  await expect(captions).toBeVisible();
  await expect(captions).toHaveAttribute('dir', 'rtl');
  await expect(captions).toHaveText('رسائل التصيّد تنتحل صفة جهة تثق بها.');
  await expect(captions).toHaveText('تحقّق من المرسل.', { timeout: 5000 });
  await cc.click();
  await expect(captions).toBeHidden();
  expect(await played(page)).toEqual([expect.stringContaining('voice-ar.wav')]);
});

test('a course without voiceovers shows neither the overlay nor CC', async ({ page }) => {
  await page.goto('/dev/index.html?slide=2');
  await expect(page.locator('.haoua-bar')).toBeVisible();
  await expect(page.locator('.haoua-start')).toHaveCount(0);
  await expect(page.locator('.haoua-cc')).toBeHidden();
});
