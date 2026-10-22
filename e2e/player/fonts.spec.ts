import { expect, test } from '@playwright/test';

// The course fonts (decision 10): Tajawal, Raleway and Montserrat load from the package in
// every browser, and Arabic letters join (shaping). Runs in Chromium, Firefox and WebKit, and
// on Windows also in the real Chrome and Edge (playwright.config.ts).

test('Arabic letters join in Tajawal, and every course font loads from the package', async ({
  page,
  baseURL,
}) => {
  const fontUrls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.woff2')) fontUrls.push(request.url());
  });
  await page.goto('/dev/index.html?slide=2&lang=ar');
  await page.evaluate(() => document.fonts.ready);

  const result = await page.evaluate(async () => {
    const loaded: Record<string, boolean> = {};
    for (const [family, sample] of [
      ['Tajawal', 'ب'],
      ['Raleway', 'a'],
      ['Montserrat', 'a'],
    ] as const) {
      const faces = await document.fonts.load(`16px "${family}"`, sample);
      loaded[family] = faces.length > 0 && faces.every((face) => face.status === 'loaded');
    }
    // Four joined behs are much narrower than four kept apart by zero-width non-joiners:
    // without shaping, both would be four isolated letters of the same width.
    const width = (text: string) => {
      const span = document.createElement('span');
      span.style.font = '40px "Tajawal"';
      span.style.whiteSpace = 'nowrap';
      span.textContent = text;
      document.body.append(span);
      const measured = span.getBoundingClientRect().width;
      span.remove();
      return measured;
    };
    return {
      loaded,
      joined: width('بببب'),
      apart: width('ب‌ب‌ب‌ب'),
    };
  });

  expect(result.loaded).toEqual({ Tajawal: true, Raleway: true, Montserrat: true });
  expect(result.joined).toBeGreaterThan(0);
  expect(result.joined).toBeLessThan(result.apart * 0.8);
  // Every font file came from the package, none from the internet.
  for (const family of ['tajawal', 'raleway', 'montserrat']) {
    expect(fontUrls.some((url) => url.includes(family))).toBe(true);
  }
  expect(fontUrls.filter((url) => !url.startsWith(baseURL ?? ''))).toEqual([]);
});
