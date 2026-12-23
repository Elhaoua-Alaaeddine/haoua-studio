import { expect, test } from '../test';

// The course fonts (decision 10; six more added 29 Oct) load from the package in every browser,
// and Arabic letters join (shaping) in each Arabic font. Runs in Chromium, Firefox and WebKit, and
// on Windows also in the real Chrome and Edge (playwright.config.ts).

test('Arabic letters join in each Arabic font, and every course font loads from the package', async ({
  page,
  baseURL,
}) => {
  // 32 files, 1.6 MB, which a busy CI runner's Firefox has taken over 30 s to load one by one.
  test.setTimeout(60_000);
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

// Stage AP (ADR 0054): the Noto fonts for added languages, made WOFF2 from the official releases
// by scripts/fetch-noto.mjs, load in regular and bold in every browser, and draw their script.
const NOTO: ReadonlyArray<readonly [family: string, folder: string, sample: string]> = [
  ['Noto Nastaliq Urdu', 'noto-nastaliq-urdu', 'اردو زبان'],
  ['Noto Sans Arabic', 'noto-sans-arabic', 'پاکستان'],
  ['Noto Sans Devanagari', 'noto-sans-devanagari', 'हिन्दी भाषा'],
  ['Noto Sans Bengali', 'noto-sans-bengali', 'বাংলা ভাষা'],
  ['Noto Sans Malayalam', 'noto-sans-malayalam', 'മലയാളം'],
  ['Noto Sans Tamil', 'noto-sans-tamil', 'தமிழ் மொழி'],
  ['Noto Sans Telugu', 'noto-sans-telugu', 'తెలుగు భాష'],
  ['Noto Sans Kannada', 'noto-sans-kannada', 'ಕನ್ನಡ ಭಾಷೆ'],
  ['Noto Sans Gujarati', 'noto-sans-gujarati', 'ગુજરાતી ભાષા'],
  ['Noto Sans Gurmukhi', 'noto-sans-gurmukhi', 'ਪੰਜਾਬੀ ਭਾਸ਼ਾ'],
  ['Noto Sans Sinhala', 'noto-sans-sinhala', 'සිංහල භාෂාව'],
  ['Noto Sans Thai', 'noto-sans-thai', 'ภาษาไทย'],
  ['Noto Sans Myanmar', 'noto-sans-myanmar', 'မြန်မာဘာသာ'],
  ['Noto Sans Ethiopic', 'noto-sans-ethiopic', 'አማርኛ ቋንቋ'],
  ['Noto Sans Hebrew', 'noto-sans-hebrew', 'עברית'],
  ['Noto Sans', 'noto-sans', 'Русский язык Tiếng Việt'],
];

test('every Noto font for added languages loads in regular and bold, and draws its script', async ({
  page,
  baseURL,
}) => {
  const fontUrls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.woff2')) fontUrls.push(request.url());
  });
  await page.goto('/dev/index.html?slide=2');
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(async (fonts) => {
    const out: Record<string, string> = {};
    const width = (text: string, font: string) => {
      const span = document.createElement('span');
      span.style.font = font;
      span.style.whiteSpace = 'nowrap';
      span.textContent = text;
      document.body.append(span);
      const measured = span.getBoundingClientRect().width;
      span.remove();
      return measured;
    };
    // Every face loads at once; then each is checked.
    const loads = new Map(
      fonts.flatMap(([family, , sample]) =>
        [400, 700].map((weight) => [
          `${family} ${weight}`,
          document.fonts.load(`${weight} 40px "${family}"`, sample),
        ]),
      ),
    );
    await Promise.allSettled(loads.values());
    for (const [family, , sample] of fonts) {
      const states: string[] = [];
      for (const weight of [400, 700]) {
        const faces = await (loads.get(`${family} ${weight}`) ?? Promise.resolve([]));
        const loaded = faces.length > 0 && faces.every((face) => face.status === 'loaded');
        // Drawn in the font, not a fallback: the words measure the same whatever fallback
        // follows the family, and differently from at least one fallback on its own. (One
        // fallback alone can match by chance: WebKit's monospace did for bold Sinhala.)
        const font = (fallback: string) => `${weight} 40px "${family}", ${fallback}`;
        const [mono, serif] = [width(sample, font('monospace')), width(sample, font('serif'))];
        const [monoAlone, serifAlone] = [
          width(sample, `${weight} 40px monospace`),
          width(sample, `${weight} 40px serif`),
        ];
        const drawn =
          mono > 0 &&
          Math.abs(mono - serif) < 0.5 &&
          (Math.abs(mono - monoAlone) > 1 || Math.abs(serif - serifAlone) > 1);
        states.push(loaded && drawn ? 'ok' : `${weight} failed`);
      }
      out[family] = states.join(' ');
    }
    return out;
  }, NOTO);
  expect(result).toEqual(Object.fromEntries(NOTO.map(([family]) => [family, 'ok ok'])));
  for (const [, folder] of NOTO) {
    expect(fontUrls.some((url) => url.includes(`/${folder}/${folder}-400.woff2`))).toBe(true);
    expect(fontUrls.some((url) => url.includes(`/${folder}/${folder}-700.woff2`))).toBe(true);
  }
  expect(fontUrls.filter((url) => !url.startsWith(baseURL ?? ''))).toEqual([]);
});
