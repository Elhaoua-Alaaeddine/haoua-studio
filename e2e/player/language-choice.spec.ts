import { expect, test } from '../test';

// The language choice slide in six languages (user, 24 Dec 2026): the sample in English, Arabic,
// Urdu, Hindi, French and Chinese (`six-languages-course.json`, made by
// every-language-title.test.ts), started in English and in Arabic so both directions are drawn.
// Nothing goes off the slide, the title's six lines fit its box, and they never reach the buttons.

const LINES = [
  'Choose your language',
  'اختر لغتك',
  'اپنی زبان منتخب کریں',
  'अपनी भाषा चुनें',
  'Choisissez votre langue',
  '选择您的语言',
];

for (const language of ['en', 'ar'] as const) {
  test(`six languages: the title and six buttons fit the slide, apart, in ${language === 'en' ? 'English' : 'Arabic'}`, async ({
    page,
  }) => {
    await page.goto(`/dev/index.html?course=six&lang=${language}`);
    const title = page.locator('.haoua-object.haoua-text', { hasText: LINES[0] as string });
    await expect(title).toBeVisible();
    await expect(page.locator('.haoua-object.haoua-button')).toHaveCount(6);
    for (const line of LINES) await expect(title).toContainText(line);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const measured = await page.evaluate(() => {
      const box = (element: Element | Range) => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { left, top, right, bottom };
      };
      const slide = document.querySelector('.haoua-slide');
      if (!slide) throw new Error('no slide');
      const objects = [...slide.querySelectorAll<HTMLElement>('.haoua-object')].filter((element) =>
        element.checkVisibility(),
      );
      const title = objects.find((element) =>
        element.textContent?.includes('Choose your language'),
      );
      const content = title?.querySelector<HTMLElement>(':scope > .haoua-text-content');
      if (!title || !content) throw new Error('no title');
      // The title's words as drawn: where its first line starts and its last ends.
      const range = document.createRange();
      range.selectNodeContents(content);
      return {
        slide: box(slide),
        objects: objects.map((element) => ({ name: element.textContent ?? '', ...box(element) })),
        words: box(range),
        // By how much the words are taller than the box: 0 when they fit.
        overflow: content.scrollHeight - title.clientHeight,
        buttons: [...slide.querySelectorAll('.haoua-object.haoua-button')].map(box),
      };
    });
    // Nothing goes off the slide (a pixel of rounding allowed).
    for (const object of measured.objects) {
      expect(object.left, object.name).toBeGreaterThanOrEqual(measured.slide.left - 1);
      expect(object.top, object.name).toBeGreaterThanOrEqual(measured.slide.top - 1);
      expect(object.right, object.name).toBeLessThanOrEqual(measured.slide.right + 1);
      expect(object.bottom, object.name).toBeLessThanOrEqual(measured.slide.bottom + 1);
    }
    expect(measured.words.top).toBeGreaterThanOrEqual(measured.slide.top - 1);
    // The six lines fit the title's box, and end above every button.
    expect(measured.overflow).toBeLessThanOrEqual(2);
    const firstButton = Math.min(...measured.buttons.map((button) => button.top));
    expect(measured.words.bottom).toBeLessThanOrEqual(firstButton);
  });
}
