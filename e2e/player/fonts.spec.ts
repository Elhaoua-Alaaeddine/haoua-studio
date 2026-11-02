import { expect, test } from '@playwright/test';

// The course fonts (decision 10; six more added 29 Oct) load from the package in every browser,
// and Arabic letters join (shaping) in each Arabic font. Runs in Chromium, Firefox and WebKit, and
// on Windows also in the real Chrome and Edge (playwright.config.ts).

test('Arabic letters join in each Arabic font, and every course font loads from the package', async ({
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
      ['Cairo', 'ب'],
      ['IBM Plex Sans Arabic', 'ب'],
      ['Raleway', 'a'],
      ['Montserrat', 'a'],
      ['IBM Plex Sans', 'a'],
      ['Open Sans', 'a'],
      ['Lato', 'a'],
      ['Titillium Web', 'a'],
    ] as const) {
      const faces = await document.fonts.load(`16px "${family}"`, sample);
      loaded[family] = faces.length > 0 && faces.every((face) => face.status === 'loaded');
    }
    // Four joined behs are much narrower than four kept apart by zero-width non-joiners:
    // without shaping, both would be four isolated letters of the same width.
    const width = (text: string, family: string) => {
      const span = document.createElement('span');
      span.style.font = `40px "${family}"`;
      span.style.whiteSpace = 'nowrap';
      span.textContent = text;
      document.body.append(span);
      const measured = span.getBoundingClientRect().width;
      span.remove();
      return measured;
    };
    const shaping: Record<string, boolean> = {};
    for (const family of ['Tajawal', 'Cairo', 'IBM Plex Sans Arabic']) {
      const joined = width('بببب', family);
      shaping[family] = joined > 0 && joined < width('ب\u200Cب\u200Cب\u200Cب', family) * 0.8;
    }
    return { loaded, shaping };
  });

  expect(Object.values(result.loaded)).toEqual(Array(9).fill(true));
  expect(result.shaping).toEqual({ Tajawal: true, Cairo: true, 'IBM Plex Sans Arabic': true });
  // Every font file came from the package, none from the internet.
  for (const family of [
    'tajawal',
    'cairo',
    'ibm-plex-sans-arabic',
    'raleway',
    'montserrat',
    'ibm-plex-sans',
    'open-sans',
    'lato',
    'titillium-web',
  ]) {
    expect(fontUrls.some((url) => url.includes(`/${family}/`))).toBe(true);
  }
  expect(fontUrls.filter((url) => !url.startsWith(baseURL ?? ''))).toEqual([]);
});
