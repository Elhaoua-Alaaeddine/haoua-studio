import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';

// A timed quiz (Phase 5, stage 5B3, ADR 0041) and the accessibility statement in the menu
// (ADR 0042): the sample's result slide with a one-minute limit. The page's clock is Playwright's,
// so a minute passes in a moment.

interface Course {
  slides: Array<{ result?: Record<string, unknown> }>;
}

async function timed(page: Page, moreTime: boolean) {
  await page.route('**/sample/course.json', async (route) => {
    const response = await route.fetch();
    const course = (await response.json()) as Course;
    const result = course.slides.find((slide) => slide.result)?.result;
    if (result) {
      result.timeLimit = moreTime
        ? { minutes: 1, moreTime: true }
        : {
            minutes: 1,
            moreTime: false,
            noMoreTimeReason: { en: 'It is a timed test.', ar: 'إنه اختبار موقوت.' },
          };
    }
    await route.fulfill({ response, json: course });
  });
  await page.clock.install();
}

test('the time left shows in the bar, more time is offered, and at 0 the quiz ends', async ({
  page,
}) => {
  await timed(page, true);
  await page.goto('/dev/index.html?slide=4');
  const clock = page.locator('.haoua-clock');
  await expect(clock).toBeVisible();
  await page.clock.runFor(30_000);
  await expect(clock).toContainText('Time left');
  await expect(clock).toContainText('0:30');

  await page.clock.runFor(11_000);
  const offer = page.getByRole('dialog', { name: 'Time is almost up' });
  await expect(offer).toBeVisible();
  await expect(offer).toContainText('You can have up to 10 minutes in all.');
  expect(describe(await axe(page))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(offer).toBeHidden();

  await page.clock.runFor(20_000);
  await expect(page.locator('.haoua-time-up')).toHaveText(
    'Time ran out. Questions you didn’t answer count as wrong.',
  );
  await expect(page.locator('.haoua-stage')).toContainText('You need 80% to pass');
  await expect(clock).toBeHidden();
});

test('in Arabic the clock reads left to right inside the mirrored bar', async ({ page }) => {
  await timed(page, true);
  await page.goto('/dev/index.html?slide=4');
  await page.getByRole('button', { name: 'العربية' }).click();
  await page.clock.runFor(5_000);
  const clock = page.locator('.haoua-clock');
  await expect(clock).toContainText('الوقت المتبقي');
  await expect(clock).toContainText('0:55');
});

test('the accessibility statement, in each language, gives the reason a limit is fixed', async ({
  page,
}) => {
  await timed(page, false);
  await page.goto('/dev/index.html?slide=4');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Accessibility' }).click();
  const statement = page.getByRole('dialog', { name: 'Accessibility' });
  await expect(statement).toContainText('WCAG) 2.2 at level AA');
  await expect(statement).toContainText(
    'has a time limit of 1 minute that can’t be extended: It is a timed test.',
  );
  await expect(statement.getByRole('button', { name: 'Close' })).toBeFocused();
  expect(describe(await axe(page))).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(statement).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();

  await page.getByRole('button', { name: 'العربية' }).click();
  await page.getByRole('button', { name: 'القائمة' }).click();
  await page.getByRole('button', { name: 'الوصول' }).click();
  const arabic = page.getByRole('dialog', { name: 'الوصول' });
  await expect(arabic).toContainText('حدّ زمني قدره دقيقة واحدة لا يمكن تمديده: إنه اختبار موقوت.');
  await expect(arabic).toHaveAttribute('dir', 'rtl');
  expect(describe(await axe(page))).toEqual([]);
});
