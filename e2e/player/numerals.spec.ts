import { expect, type Locator, test } from '@playwright/test';

// The result slide of the sample course shows "Your score: {Score}" with the percent format.
// These tests read where each character lands on screen, so they check visual order, not
// just the text.

const BIDI_MARKS = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/;

/** Visible characters of the element's text, with their horizontal centre on screen. */
async function glyphs(locator: Locator): Promise<Array<{ char: string; x: number }>> {
  return locator.evaluate((element, marks) => {
    const pattern = new RegExp(marks);
    const result: Array<{ char: string; x: number }> = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (let i = 0; i < text.length; i++) {
        const char = text[i] ?? '';
        if (pattern.test(char)) continue;
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getBoundingClientRect();
        result.push({ char, x: box.left + box.width / 2 });
      }
    }
    return result;
  }, BIDI_MARKS.source);
}

function leftToRight(chars: Array<{ char: string; x: number }>): string {
  return [...chars]
    .sort((a, b) => a.x - b.x)
    .map((glyph) => glyph.char)
    .join('');
}

async function score(page: import('@playwright/test').Page, query: string) {
  await page.goto(`/dev/index.html?slide=5&score=80&${query}`);
  const paragraph = page.locator('.haoua-text p', { has: page.locator('bdi') });
  const value = paragraph.locator('bdi.haoua-var');
  await expect(value).toHaveText(/\S/);
  return { paragraph, value };
}

test('English: "Your score: 80%", sign after the digits', async ({ page }) => {
  const { paragraph, value } = await score(page, 'lang=en');
  expect(leftToRight(await glyphs(value))).toBe('80%');
  const line = leftToRight(await glyphs(paragraph));
  expect(line).toBe('Your score: 80%');
});

test('Arabic with Western digits: the value reads 80% and sits after the label', async ({
  page,
}) => {
  const { paragraph, value } = await score(page, 'lang=ar&numerals=latn');
  expect(leftToRight(await glyphs(value))).toBe('80%');
  // Right to left: the label comes first, on the right; the value follows on its left.
  const line = await glyphs(paragraph);
  const label = line.filter((glyph) => /[\u0600-\u06ff]/.test(glyph.char));
  const digits = line.filter((glyph) => /[0-9%]/.test(glyph.char));
  expect(Math.max(...digits.map((d) => d.x))).toBeLessThan(Math.min(...label.map((l) => l.x)));
});

test('Arabic with Arabic-Indic digits: the value reads ٨٠٪ with the sign at the reading end', async ({
  page,
}) => {
  const { paragraph, value } = await score(page, 'lang=ar&numerals=arab');
  // Right to left, ٪ comes after the number, so on screen it is the leftmost character.
  expect(leftToRight(await glyphs(value))).toBe('٪٨٠');
  const line = await glyphs(paragraph);
  const label = line.filter((glyph) => /[\u0621-\u064a]/.test(glyph.char));
  const number = line.filter((glyph) => /[\u0660-\u0669\u066a]/.test(glyph.char));
  expect(Math.max(...number.map((d) => d.x))).toBeLessThan(Math.min(...label.map((l) => l.x)));
});
