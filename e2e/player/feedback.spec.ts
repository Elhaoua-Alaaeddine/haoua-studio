import { expect, type Locator, type Page, test } from '@playwright/test';

// Quiz feedback layers on the sample's question (slide 4), in a real browser. The unit tests
// run without layout, so only here can we check what is drawn on top and what gets clicks.

type Language = 'en' | 'ar';
type Verdict = 'correct' | 'incorrect';

const ANSWERS: Record<Language, Record<Verdict, RegExp>> = {
  en: { correct: /Report the email/, incorrect: /Click the link/ },
  ar: { correct: /الإبلاغ عن الرسالة/, incorrect: /النقر على الرابط/ },
};
const SUBMIT: Record<Language, string> = { en: 'Submit', ar: 'إرسال' };

/** Answers the question and returns the feedback layer that opened. */
async function answer(page: Page, language: Language, verdict: Verdict): Promise<Locator> {
  await page.setViewportSize({ width: 1280, height: 776 });
  await page.goto(`/dev/index.html?slide=4&lang=${language}`);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('radio', { name: ANSWERS[language][verdict] }).check();
  await page.getByRole('button', { name: SUBMIT[language] }).click();
  const layer = page.locator('.haoua-layer[role="dialog"]');
  await expect(layer).toBeVisible();
  return layer;
}

/** True when the element drawn at the centre of `target` belongs to `layer`. */
async function drawnOnTop(page: Page, layer: Locator, target: Locator): Promise<boolean> {
  // A layer's objects appear on its own timeline, a timer tick after the layer itself: under
  // load that tick can come late, so wait for the object before measuring it.
  await expect(target).toBeVisible();
  const box = await target.boundingBox();
  if (!box) throw new Error('not visible');
  const layerId = await layer.getAttribute('data-layer-id');
  return page.evaluate(
    ({ x, y, id }) => {
      const hit = document.elementFromPoint(x, y);
      return hit?.closest<HTMLElement>('.haoua-layer')?.dataset.layerId === id;
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2, id: layerId },
  );
}

for (const language of ['en', 'ar'] as const) {
  for (const verdict of ['correct', 'incorrect'] as const) {
    test(`${language}, ${verdict} answer: the feedback layer is drawn above the choices`, async ({
      page,
    }) => {
      const layer = await answer(page, language, verdict);
      const text = layer.locator('.haoua-text');
      const button = layer.locator('button.haoua-button');
      // The text and Continue sit over the choice list; nothing from the base layer may cover them.
      expect(await drawnOnTop(page, layer, text)).toBe(true);
      expect(await drawnOnTop(page, layer, button)).toBe(true);
      for (const panel of await layer.locator('.haoua-shape').all()) {
        expect(await drawnOnTop(page, layer, panel)).toBe(true);
      }
    });
  }

  test(`${language}: while feedback is open, only the layer and the language switch can be used`, async ({
    page,
  }) => {
    const layer = await answer(page, language, 'incorrect');
    const next = layer.locator('button.haoua-button');
    const languageSwitch = page.locator('.haoua-language');
    await expect(next).toBeFocused();
    // Tab goes round Continue and the language switch, and never leaves for the page.
    await page.keyboard.press('Tab');
    await expect(languageSwitch).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(languageSwitch).toBeFocused();

    await expect(page.locator('.haoua-layer').first()).toHaveAttribute('inert', '');
    for (const control of ['.haoua-menu-button', '.haoua-previous', '.haoua-next']) {
      await expect(page.locator(control)).toHaveAttribute('inert', '');
    }
    await expect(languageSwitch).not.toHaveAttribute('inert');
    // A click on another choice's radio button, outside the panel, changes nothing.
    // (Located by CSS: inert content is out of the accessibility tree, so roles can't find it.)
    const other = page
      .locator('.haoua-choice', { hasText: ANSWERS[language].correct })
      .locator('input');
    const box = await other.boundingBox();
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(other).not.toBeChecked();

    await next.click();
    await expect(page.locator('.haoua-progress')).toHaveAttribute('aria-valuenow', '5');
  });

  test(`${language}: switching language keeps the feedback open, on top and modal`, async ({
    page,
  }) => {
    const other: Language = language === 'en' ? 'ar' : 'en';
    await answer(page, language, 'correct');
    // From the keyboard, as every browser focuses the switch that way.
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator('.haoua-language')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.haoua-player')).toHaveAttribute('lang', other);
    const reopened = page.locator('.haoua-layer[role="dialog"]');
    await expect(reopened).toBeVisible();
    await expect(reopened.locator('button.haoua-button')).toHaveText(
      other === 'ar' ? 'متابعة' : 'Continue',
    );
    await expect(page.locator('.haoua-language')).toBeFocused();
    await expect(page.locator('.haoua-layer').first()).toHaveAttribute('inert', '');
    expect(await drawnOnTop(page, reopened, reopened.locator('.haoua-text'))).toBe(true);
    expect(await drawnOnTop(page, reopened, reopened.locator('button.haoua-button'))).toBe(true);
    // The answer and its mark survive the switch.
    await expect(page.locator('.haoua-choice[data-result="correct"] input')).toBeChecked();
  });

  for (const verdict of ['correct', 'incorrect'] as const) {
    test(`${language}, ${verdict} answer: screenshot with the feedback layer open`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'Screenshot baselines are kept for Chromium only.');
      await answer(page, language, verdict);
      await expect(page.locator('.haoua-stage')).toHaveScreenshot(
        `feedback-${verdict}-${language}.png`,
        // As for the bar (ADR 0008): another Windows image may anti-alias text slightly differently.
        { animations: 'disabled', maxDiffPixelRatio: 0.02 },
      );
    });
  }
}

test('selection is neutral; after Submit the answer is marked with an icon and a colour', async ({
  page,
}) => {
  await page.goto('/dev/index.html?slide=4');
  const row = (name: RegExp) => page.locator('.haoua-choice').filter({ hasText: name });
  const picked = row(/Click the link/);
  await page.getByRole('radio', { name: /Click the link/ }).check();
  const border = await picked.evaluate((element) => getComputedStyle(element).borderTopColor);
  // The accent (blue), never green or red, while the learner is still choosing.
  expect(border).toBe('rgb(30, 64, 175)');
  await expect(picked.locator('.haoua-choice-mark')).toBeHidden();

  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(picked).toHaveAttribute('data-result', 'incorrect');
  expect(await picked.evaluate((element) => getComputedStyle(element).borderTopColor)).toBe(
    'rgb(185, 28, 28)',
  );
  await expect(picked.locator('.haoua-choice-mark svg')).toBeVisible();
  await expect(picked.locator('.haoua-choice-mark')).toHaveText('Incorrect answer');
  await expect(row(/Report the email/)).not.toHaveAttribute('data-result');
});
