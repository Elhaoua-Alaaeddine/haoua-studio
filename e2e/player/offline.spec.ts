import { expect, type Page, test } from '@playwright/test';

// Published courses must work with no network: LMSs may be offline or block external hosts.

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

function external(urls: string[], origin: string): string[] {
  return urls.filter((url) => !url.startsWith(origin) && !/^(data|blob):/.test(url));
}

test('plays the sample in both languages without any external request', async ({
  page,
  baseURL,
}) => {
  const urls = recordRequests(page);
  await page.goto('/dev/index.html');
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Why it matters' }).click();
  await page.goto('/dev/index.html?slide=3&lang=ar');
  await page.getByRole('button', { name: 'عنوان المرسل' }).click();
  await page.evaluate(() => document.fonts.ready);
  expect(urls.length).toBeGreaterThan(0);
  expect(external(urls, baseURL ?? '')).toEqual([]);
});

test('loads the bundled fonts from the package, Tajawal for Arabic', async ({ page, baseURL }) => {
  const urls = recordRequests(page);
  await page.goto('/dev/index.html?slide=2&lang=ar');
  // Some browsers start loading a font only after first layout, so wait until it is in use.
  await expect
    .poll(() => page.evaluate(() => document.fonts.check('400 24px Tajawal', 'تحاول رسائل التصيّد')))
    .toBe(true);
  const families = await page.evaluate(() =>
    [...document.fonts]
      .filter((face) => face.status === 'loaded')
      .map((face) => face.family.replaceAll('"', '')),
  );
  expect(families).toContain('Tajawal');
  const fonts = urls.filter((url) => url.endsWith('.woff2'));
  expect(fonts.some((url) => url.includes('tajawal-arabic'))).toBe(true);
  expect(external(fonts, baseURL ?? '')).toEqual([]);
});
