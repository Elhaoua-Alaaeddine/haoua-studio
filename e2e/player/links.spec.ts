import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';

// Links in slide text (Phase 5, ADR 0041): the sample with a link in slide 2's body, in each
// language. A link opens in a new window, never inside the course's frame, says so to screen
// readers, and is reached with Tab.

interface Run {
  type: string;
  text?: string;
  marks?: Record<string, unknown>;
}
interface SampleObject {
  type: string;
  content?: Record<'en' | 'ar', Array<{ type: string; content?: Run[] }>>;
}
interface Course {
  slides: Array<{ base: { objects: SampleObject[] } }>;
}

const PAGES = { en: 'https://training.example/policy', ar: 'https://training.example/ar/policy' };

async function withLink(page: Page) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const text = course.slides[1]?.base.objects.find((o) => o.type === 'text');
    for (const language of ['en', 'ar'] as const) {
      const words = language === 'en' ? 'Read the policy.' : 'اقرأ السياسة.';
      text?.content?.[language]?.push({
        type: 'paragraph',
        content: [{ type: 'text', text: words, marks: { link: { href: PAGES[language] } } }],
      });
    }
    await route.fulfill({ response, json: course });
  });
  // The pages the links go to, so nothing leaves the test.
  await page
    .context()
    .route('https://training.example/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>The policy</h1>' }),
    );
}

async function open(page: Page, language: 'en' | 'ar') {
  await page.goto(`/dev/index.html?slide=2&lang=${language}`);
  await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
}

for (const language of ['en', 'ar'] as const) {
  test(`a link opens its page in a new window, in ${language === 'en' ? 'English' : 'Arabic'}`, async ({
    page,
  }) => {
    await withLink(page);
    await open(page, language);
    const name =
      language === 'en'
        ? 'Read the policy. (opens in a new window)'
        : 'اقرأ السياسة. (يُفتح في نافذة جديدة)';
    const link = page.getByRole('link', { name });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
    await expect(popup).toHaveURL(PAGES[language]);
    // The course stays where it was.
    await expect(page.locator('.haoua-stage .haoua-slide')).toBeVisible();
    expect(describe(await axe(page))).toEqual([]);
  });
}

test('Tab reaches the link, in WebKit too', async ({ page }) => {
  await withLink(page);
  await open(page, 'en');
  const link = page.getByRole('link', { name: /Read the policy/ });
  for (let i = 0; i < 12 && !(await link.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(link).toBeFocused();
});
