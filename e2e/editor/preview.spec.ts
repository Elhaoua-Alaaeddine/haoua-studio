import { expect, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Preview (stage F16): the published player in a frame, from any slide and in either
// language, with the LMS log beside it. On the sample course.

/**
 * The preview's first load builds the course and loads the player in its frame, which takes
 * longer than a check's 5 s while the pre-push hook runs every test at once (8 Dec 2026).
 */
const FIRST_LOAD = { timeout: 20_000 };
const slides = (page: Page) =>
  page.locator(
    '[role="listbox"][aria-label="Slides in course order"] [role="option"]:not([data-background])',
  );
const preview = (page: Page) => page.getByRole('dialog', { name: 'Preview' });
const player = (page: Page) => page.frameLocator('iframe[title="Course preview"]');
const log = (page: Page) => page.getByRole('complementary', { name: 'LMS log' });

async function openSlide(page: Page, title: string) {
  await openEditor(page, { firstLaunch: true });
  // By the slide's name: thumbnails show slide text too.
  await slides(page)
    .filter({ has: page.locator('.sr-only', { hasText: `: ${title}` }) })
    .click();
}

test('Preview plays the course from this slide and logs what an LMS would get', async ({
  page,
}) => {
  await openSlide(page, 'Spot the phishing email');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(preview(page)).toBeVisible();
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'Spot the phishing email',
    FIRST_LOAD,
  );
  await expect(preview(page)).toContainText('Slide 2: Spot the phishing email');
  await expect(log(page)).toContainText('Session started');
  await expect(log(page)).toContainText(/Resume data saved: \d+ characters/);
  await expect(log(page).locator('[data-preview="resume"]')).toHaveText(
    /^\d+ of 4,096 characters$/,
  );

  await player(page).getByRole('button', { name: 'Next' }).click();
  await expect(preview(page)).toContainText('Slide 3: Three warning signs');
  await expect(log(page)).toContainText('Saved to the LMS');

  // Edit this slide: back to the editor, on the slide the preview showed.
  await page.getByRole('button', { name: 'Edit this slide' }).click();
  await expect(preview(page)).toBeHidden();
  await expect(slides(page).nth(2)).toHaveAttribute('aria-selected', 'true');
});

test('preview in Arabic, switch the start language, F5 from the first slide, Escape closes', async ({
  page,
}) => {
  await openSlide(page, 'Spot the phishing email');
  await page.keyboard.press('F8');
  await page.keyboard.press('Shift+F5');
  await expect(preview(page)).toBeVisible();
  const html = player(page).locator('html');
  await expect(html).toHaveAttribute('lang', 'ar');
  await expect(html).toHaveAttribute('dir', 'rtl');
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'اكتشف رسالة التصيّد الاحتيالي',
    FIRST_LOAD,
  );

  await page.getByRole('button', { name: 'Start in English' }).click();
  await expect(html).toHaveAttribute('lang', 'en');
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'Spot the phishing email',
    FIRST_LOAD,
  );

  // Keys work with focus in the player: F5 starts again from the first slide.
  await player(page).getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('F5');
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'Choose your language',
    FIRST_LOAD,
  );
  await expect(preview(page)).toContainText('Slide 1: Choose your language');

  await player(page).locator('.haoua-stage button').first().focus();
  await page.keyboard.press('Escape');
  await expect(preview(page)).toBeHidden();
  // Nothing changed in the editor: still on slide 2, editing Arabic.
  await expect(slides(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Edit in Arabic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('an answer reaches the log by its reporting IDs, with the score and status', async ({
  page,
}) => {
  await openSlide(page, 'Question');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page)
    .getByRole('radio', { name: /^Report the email/ })
    .check();
  await player(page).getByRole('button', { name: 'Submit' }).click();
  await expect(log(page)).toContainText('Answer to Q01: Q01_C, correct (in English)');
  await expect(log(page)).not.toContainText('Report the email');
  // On to the result slide, which reports the score and the status.
  await player(page).locator('.haoua-stage').getByRole('button', { name: 'Continue' }).click();
  await expect(log(page).locator('[data-preview="score"]')).toHaveText('100 of 100');
  await expect(log(page).locator('[data-preview="status"]')).toHaveText('completed, passed');
});

test('"As a returning learner" starts again with the resume data saved so far', async ({
  page,
}) => {
  await openSlide(page, 'Spot the phishing email');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await player(page).getByRole('button', { name: 'Next' }).click();
  await expect(preview(page)).toContainText('Slide 3: Three warning signs');

  await page.getByRole('button', { name: 'As a returning learner' }).click();
  const question = player(page).getByRole('dialog', {
    name: 'Do you want to continue where you left off?',
  });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Continue' }).click();
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'Three warning signs',
    FIRST_LOAD,
  );
  await expect(log(page)).toContainText('Resume data read');
});

test('the preview runs on an origin of its own, fully sandboxed, and can send nothing', async ({
  page,
}) => {
  await openSlide(page, 'Three warning signs');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(player(page).locator('.haoua-stage')).toContainText(
    'Three warning signs',
    FIRST_LOAD,
  );
  const frame = page.frames().find((candidate) => candidate.url().endsWith('/preview/index.html'));
  if (!frame) throw new Error('preview frame not found');
  const probe = await frame.evaluate(async () => {
    const attempt = async (action: () => unknown) => {
      try {
        await action();
        return 'allowed';
      } catch {
        return 'blocked';
      }
    };
    return {
      origin: self.origin,
      editorPage: await attempt(() => window.parent.document.title),
      storage: await attempt(() => window.localStorage.length),
      request: await attempt(() => fetch('/preview/index.html')),
      appCommands: typeof (window as unknown as { __TAURI_INTERNALS__?: unknown })
        .__TAURI_INTERNALS__,
    };
  });
  expect(probe).toEqual({
    origin: 'null',
    editorPage: 'blocked',
    storage: 'blocked',
    request: 'blocked',
    appCommands: 'undefined',
  });
  // Every course font loads from the preview's own address, despite its opaque origin (the
  // font files carry a CORS header). load() fails if a font file doesn't arrive.
  const fonts = await frame.evaluate(async () => {
    const results: Record<string, string> = {};
    for (const [family, sample] of [
      ['Tajawal', 'ب'],
      ['Raleway', 'a'],
      ['Montserrat', 'a'],
    ] as const) {
      try {
        const faces = await document.fonts.load(`16px "${family}"`, sample);
        results[family] =
          faces.length > 0 && faces.every((face) => face.status === 'loaded') ? 'loaded' : 'none';
      } catch {
        results[family] = 'failed';
      }
    }
    return results;
  });
  expect(fonts).toEqual({ Tajawal: 'loaded', Raleway: 'loaded', Montserrat: 'loaded' });
  // Pictures still arrive: the editor hands them over as files.
  const picture = player(page).locator('.haoua-stage img').first();
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);
});
