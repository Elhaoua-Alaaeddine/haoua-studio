import { expect, type Locator, type Page, test } from '@playwright/test';
import { openEditor } from './helpers';

// Session 3 findings 5 to 9: the menus at the start of the top bar, everything that can be
// added behind one Insert button, panels resized by their edges, tabs that never cut their
// words, and every Arabic field right to left. Checked at 100% and 150% Windows scaling: a
// 1920 x 1040 window at 1x, and the same screen at 1.5x, which leaves 1280 x 690 CSS pixels.

const SCALES = [
  { name: '100%', viewport: { width: 1920, height: 1040 }, deviceScaleFactor: 1 },
  { name: '150%', viewport: { width: 1280, height: 690 }, deviceScaleFactor: 1.5 },
];

const side = (page: Page) => page.getByRole('complementary', { name: 'Properties and triggers' });
const slideList = (page: Page) => page.getByRole('complementary', { name: 'Slides' });

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('not visible');
  return found;
}

/** Each tab shows all its words on one line: none cut, squeezed or wrapped. */
async function expectWholeTabs(tabs: Locator) {
  const sizes = await tabs.evaluateAll((elements) =>
    elements.map((element) => ({
      text: element.textContent,
      cut: element.scrollWidth > element.clientWidth + 1,
      lines: Math.round(element.getBoundingClientRect().height),
    })),
  );
  expect(sizes.filter((tab) => tab.cut)).toEqual([]);
  // One line each: all the same height.
  expect(new Set(sizes.map((tab) => tab.lines)).size).toBe(1);
}

for (const scale of SCALES) {
  test.describe(`at ${scale.name} scaling`, () => {
    test.use({ viewport: scale.viewport, deviceScaleFactor: scale.deviceScaleFactor });

    test('menus first in the top bar, Preview, Publish and the language menu at its end', async ({
      page,
    }) => {
      await openEditor(page, { firstLaunch: true });
      const header = page.getByRole('banner');
      const x = async (locator: Locator) => (await box(locator)).x;
      const order = [
        await x(header.getByRole('button', { name: 'Project', exact: true })),
        await x(header.getByRole('button', { name: 'Course settings' })),
        await x(header.getByRole('button', { name: 'Translations' })),
        await x(header.getByRole('button', { name: 'Variables' })),
        await x(header.getByRole('button', { name: 'Help', exact: true })),
        await x(header.getByRole('heading', { level: 1 })),
        await x(header.getByRole('button', { name: 'Preview', exact: true })),
        await x(header.getByRole('button', { name: 'Publish', exact: true })),
        await x(header.getByRole('button', { name: /: editing / })),
      ];
      expect(order).toEqual([...order].sort((a, b) => a - b));
      // The Project menu opens under it, from its start.
      await header.getByRole('button', { name: 'Project', exact: true }).click();
      expect((await box(page.getByRole('menu'))).x).toBeLessThan(200);
    });

    test('one Insert button; the painters and Mirror for Arabic are icons with tooltips', async ({
      page,
    }) => {
      await openEditor(page, { firstLaunch: true });
      const toolbar = page.getByRole('toolbar', { name: 'Add to the slide' });
      // One row, however wide the window.
      expect((await box(toolbar)).height).toBeLessThanOrEqual(44);
      await toolbar.getByRole('button', { name: 'Insert', exact: true }).click();
      await expect(page.getByRole('menuitem')).toHaveText([
        'Text box',
        'Picture…',
        'Video…',
        'Icon…',
        'Illustration…',
        'Rectangle',
        'Ellipse',
        'Button',
        'Hotspot',
        'Scrolling panel',
        'Table',
        'Client logo',
        'Our logo',
      ]);
      await page.keyboard.press('Escape');
      for (const name of ['Format painter', 'Animation painter', 'Mirror for Arabic']) {
        await expect(toolbar.getByRole('button', { name, exact: true })).toHaveAttribute(
          'title',
          new RegExp(`^${name}: `),
        );
      }
    });

    test('tabs keep their words whole, and a panel stays as wide as its tabs', async ({ page }) => {
      await openEditor(page, { firstLaunch: true });
      await expectWholeTabs(slideList(page).getByRole('tab'));
      // A question slide has five tabs on the right.
      await page.getByRole('option', { name: /^Slide 4:/ }).click();
      await expect(side(page).getByRole('tab')).toHaveCount(5);
      await expectWholeTabs(side(page).getByRole('tab'));
      // A narrow timeline is headed just "Timeline", the full title in its tooltip.
      const heading = page.getByRole('region', { name: 'Timeline' }).getByRole('heading');
      await expect(heading).toHaveAttribute('title', 'Timeline of the slide');
      const shown = await heading.evaluate((element) => ({
        narrow: (element.parentElement?.clientWidth ?? 0) < 480,
        before: getComputedStyle(element, '::before').content,
      }));
      expect(shown.before).toBe(shown.narrow ? '"Timeline"' : 'none');
      expect(shown.narrow).toBe(scale.name === '150%');
      // Dragged as narrow as it goes, it still holds its tabs.
      const handle = page.getByRole('separator', { name: /^Resize the panel on the right/ });
      const at = await box(handle);
      await page.mouse.move(at.x + at.width / 2, at.y + 200);
      await page.mouse.down();
      await page.mouse.move(at.x + 600, at.y + 200, { steps: 5 });
      await page.mouse.up();
      await expectWholeTabs(side(page).getByRole('tab'));
      const list = await box(side(page).getByRole('tablist'));
      expect((await box(side(page))).width).toBeGreaterThanOrEqual(list.width);
    });
  });
}

test('panels resize by their edges, a double-click resets them, and sizes are remembered', async ({
  page,
  context,
}) => {
  await openEditor(page, { firstLaunch: true });
  const width = async () => (await box(slideList(page))).width;
  expect(Math.round(await width())).toBe(224);
  const handle = page.getByRole('separator', { name: /^Resize the slide list/ });
  const at = await box(handle);
  await page.mouse.move(at.x + at.width / 2, at.y + 300);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 100, at.y + 300, { steps: 5 });
  await page.mouse.up();
  expect(Math.round(await width())).toBe(324);
  // From the keyboard: the arrows move the edge, 16 px a press.
  const bottom = page.getByRole('separator', { name: /^Resize the timeline and layers/ });
  const height = Number(await bottom.getAttribute('aria-valuenow'));
  await bottom.focus();
  await page.keyboard.press('ArrowUp');
  await expect(bottom).toHaveAttribute('aria-valuenow', String(height + 16));

  // Remembered on this computer: the next window opens with them.
  const again = await context.newPage();
  await again.addInitScript(() => window.localStorage.removeItem('haoua.sampleShown'));
  await openEditor(again, { firstLaunch: true });
  expect(Math.round((await box(slideList(again))).width)).toBe(324);
  await expect(
    again.getByRole('separator', { name: /^Resize the timeline and layers/ }),
  ).toHaveAttribute('aria-valuenow', String(height + 16));
  // A double-click puts it back.
  await again.getByRole('separator', { name: /^Resize the slide list/ }).dblclick();
  expect(Math.round((await box(slideList(again))).width)).toBe(224);
});

test('every Arabic field is right to left, whatever its text starts with', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  // A title starting with a Latin word and ending with a full stop.
  const title = side(page).getByLabel('Title in Arabic');
  await title.fill('MFA يحمي حسابك.');
  await title.press('Enter');
  await expect(title).toHaveJSProperty('dir', 'rtl');
  await page.keyboard.press('F8');
  // The slide list shows it from the right edge too.
  const caption = slideList(page).locator('[lang="ar"]', { hasText: 'MFA يحمي حسابك.' });
  await expect(caption).toHaveAttribute('dir', 'rtl');

  /** Every field marked Arabic in what is open now, and its direction as drawn. */
  const arabicFields = () =>
    page
      .locator('input[lang="ar"], textarea[lang="ar"], [contenteditable][lang="ar"]')
      .evaluateAll((elements) =>
        elements.map((element) => ({
          label: element.getAttribute('aria-label') ?? element.id,
          direction: getComputedStyle(element).direction,
        })),
      );
  const checked: string[] = [];
  const expectRightToLeft = async () => {
    const fields = await arabicFields();
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.filter((field) => field.direction !== 'rtl')).toEqual([]);
    checked.push(...fields.map((field) => field.label));
  };
  await expectRightToLeft();
  // A question's choices.
  await page.getByRole('option', { name: /^Slide 4:/ }).click();
  await side(page).getByRole('tab', { name: 'Question' }).click();
  await expectRightToLeft();
  // Course settings: the course title and the player's labels.
  await page.getByRole('button', { name: 'Course settings' }).click();
  await expectRightToLeft();
  await page.keyboard.press('Escape');
  // The translation table.
  await page.getByRole('button', { name: 'Translations' }).click();
  await expectRightToLeft();
  expect(checked.length).toBeGreaterThan(5);
});
