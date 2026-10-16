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
  // Some browsers start loading a font only after first layout, so wait until a Tajawal face
  // has loaded. (document.fonts.check() is no use here: it is also true while no face matches.)
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter((face) => face.status === 'loaded')
          .map((face) => face.family.replaceAll('"', '')),
      ),
    )
    .toContain('Tajawal');
  const fonts = urls.filter((url) => url.endsWith('.woff2'));
  expect(fonts.some((url) => url.includes('tajawal-arabic'))).toBe(true);
  expect(external(fonts, baseURL ?? '')).toEqual([]);
});
