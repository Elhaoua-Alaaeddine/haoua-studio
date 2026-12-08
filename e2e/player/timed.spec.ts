import { axe, describe } from '../axe';
import { expect, type Page, test } from '../test';

// A timed quiz (Phase 5, stage 5B3, ADR 0041) and the accessibility statement in the menu
// (ADR 0042): the sample's result slide with a one-minute limit. The page's clock is Playwright's,
// so a minute passes in a moment. It is paused once the slide is up, and the tests go by what the
// clock then shows: the seconds a slow browser takes to get there don't count (WebKit in pnpm
// verify, 7 Dec 2026, read 0:54 where five seconds should have left 0:55).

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

/** Pauses the page's clock, and gives the seconds the quiz clock shows then. */
async function pause(page: Page): Promise<number> {
  const clock = page.locator('.haoua-clock');
  await expect(clock).toContainText(/\d:\d\d/);
  // A moment ahead of the page's time to pause at, far enough that a slow browser hasn't passed it
  // by the time the pause arrives (WebKit in pnpm verify, 8 Dec 2026, was past 100 ms). The tests
  // go by what the clock shows once paused, so how far ahead doesn't matter.
  for (let ahead = 3000; ; ahead *= 2) {
    try {
      await page.clock.pauseAt(await page.evaluate((by) => Date.now() + by, ahead));
      break;
    } catch (error) {
      if (ahead > 20_000 || !String(error).includes('past')) throw error;
    }
  }
  // The display catches up with the pause on its next tick.
  await page.clock.runFor(1000);
  const shown = /(\d+):(\d\d)/.exec((await clock.textContent()) ?? '');
  if (!shown) throw new Error('no time in the clock');
  return Number(shown[1]) * 60 + Number(shown[2]);
}

const shows = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

test('the time left shows in the bar, more time is offered, and at 0 the quiz ends', async ({
  page,
}) => {
  await timed(page, true);
  await page.goto('/dev/index.html?slide=4');
  const clock = page.locator('.haoua-clock');
  await expect(clock).toBeVisible();
  const left = await pause(page);
  await page.clock.runFor((left - 30) * 1000);
  await expect(clock).toContainText('Time left');
  await expect(clock).toContainText('0:30');

  // Offered 20 seconds before the end.
  await page.clock.runFor(11_000);
  const offer = page.getByRole('dialog', { name: 'Time is almost up' });
  await expect(offer).toBeVisible();
  await expect(offer).toContainText('You can have up to 10 minutes in all.');
  // axe runs on timers of its own; from here the time only has to run out.
  await page.clock.resume();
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
  const clock = page.locator('.haoua-clock');
  const left = await pause(page);
  await page.clock.runFor(5_000);
  await expect(clock).toContainText('الوقت المتبقي');
  // Western digits, left to right, isolated inside the right-to-left bar.
  await expect(clock).toContainText(`\u2066${shows(left - 5)}\u2069`);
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
