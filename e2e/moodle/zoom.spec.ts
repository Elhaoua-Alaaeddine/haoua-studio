import { expect, type FrameLocator, test } from '@playwright/test';
import { launch, login } from './moodle';
import { moodleReport, screenshotPath } from './moodle-cli.mjs';

// Browser zoom inside Moodle's player frame (stage X, ADR 0029; WCAG 1.4.4): the course is in
// a frame Moodle sizes to its page, so zooming shrinks the frame in CSS pixels as it would a
// window. The slide must then grow past the frame and scroll, its text larger on screen. Run
// last and as the admin, so no learner's records are touched.

const WINDOW = { width: 1366, height: 900 };

/** Sizes on the screen, in device pixels, measured inside the course's frame. */
const measure = (course: FrameLocator) =>
  course.locator('.haoua-viewport').evaluate((viewport) => {
    const ratio = window.devicePixelRatio;
    const stage = viewport.querySelector('.haoua-stage') as HTMLElement;
    const text = stage.querySelector('.haoua-text-content') as HTMLElement;
    return {
      ratio,
      stage: stage.getBoundingClientRect().width * ratio,
      text: text.getBoundingClientRect().height * ratio,
      frame: window.innerWidth,
      scrolls:
        viewport.scrollWidth > viewport.clientWidth + 1 ||
        viewport.scrollHeight > viewport.clientHeight + 1,
      zoomed: viewport.classList.contains('haoua-zoomed'),
    };
  });

test('zoomed to 200% in Moodle’s frame, the slide is larger on screen and scrolls', async ({
  page,
}) => {
  await page.setViewportSize(WINDOW);
  await login(page, 'admin', 'test');
  const course = await launch(page, moodleReport('haoua-main').cmid);
  const before = await measure(course);
  expect([before.zoomed, before.scrolls]).toEqual([false, false]);

  // What Ctrl and + do: half the CSS pixels, each twice the size.
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDeviceMetricsOverride', {
    width: WINDOW.width / 2,
    height: WINDOW.height / 2,
    deviceScaleFactor: before.ratio * 2,
    mobile: false,
  });
  await expect.poll(async () => (await measure(course)).zoomed).toBe(true);
  const after = await measure(course);
  expect(after.ratio).toBe(before.ratio * 2);
  expect(after.scrolls).toBe(true);
  // Twice the size on screen, whatever Moodle's page does around the frame.
  expect(after.text / before.text).toBeGreaterThan(1.95);
  expect(after.stage / before.stage).toBeGreaterThan(1.95);
  expect(after.stage / before.stage).toBeLessThan(2.05);
  await page.screenshot({ path: screenshotPath('zoom-200.png') });

  // The far corner can be scrolled to, and the bar still works.
  const reach = await course.locator('.haoua-viewport').evaluate((viewport) => {
    viewport.scrollTo(viewport.scrollWidth, viewport.scrollHeight);
    const stage = (viewport.querySelector('.haoua-stage') as HTMLElement).getBoundingClientRect();
    const box = viewport.getBoundingClientRect();
    return {
      right: stage.right - (box.left + viewport.clientWidth),
      bottom: stage.bottom - (box.top + viewport.clientHeight),
    };
  });
  expect(reach.right).toBeLessThan(2);
  expect(reach.bottom).toBeLessThan(2);
  await expect(course.getByRole('button', { name: 'Pause' })).toBeVisible();

  // Back to 100%: it fits again.
  await session.send('Emulation.setDeviceMetricsOverride', {
    width: WINDOW.width,
    height: WINDOW.height,
    deviceScaleFactor: before.ratio,
    mobile: false,
  });
  await expect.poll(async () => (await measure(course)).zoomed).toBe(false);
  expect((await measure(course)).scrolls).toBe(false);
});
