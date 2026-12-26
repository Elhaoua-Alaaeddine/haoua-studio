import { expect, type Page, test } from '@playwright/test';
import { languageMenu, openEditor } from './helpers';

// The language choice slide in six languages (user, 24 Dec 2026): the sample in English and
// Arabic, with Urdu, Hindi, French and Chinese added from Course settings and each one's title
// line typed on the stage. The title grows upward for each language and its lines shrink evenly
// when six can't fit; seen in English and in Arabic, nothing goes off the slide, the title's
// lines fit its box and never reach the buttons, and Publish has nothing to say about it.
// Synthetic words only.

const LANGUAGES = [
  { find: 'urd', name: /^Urdu/, id: 'ur', line: 'اپنی زبان منتخب کریں' },
  { find: 'hin', name: /^Hindi/, id: 'hi', line: 'अपनी भाषा चुनें' },
  { find: 'fre', name: /^French/, id: 'fr', line: 'Choisissez votre langue' },
  {
    find: 'chi',
    name: /Chinese.*Simplified|Simplified Chinese/,
    id: 'zh-hans',
    line: '选择您的语言',
  },
];

const settings = (page: Page) => page.getByRole('dialog', { name: 'Course settings' });
const adding = (page: Page) => settings(page).getByRole('region', { name: 'Add language' });
const drawn = (page: Page, text: string) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });

/** Edits in another language from the menu, once any menu before has closed. */
async function editIn(page: Page, name: RegExp) {
  await expect(page.getByRole('menu')).toHaveCount(0);
  await languageMenu(page).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(languageMenu(page)).toHaveAccessibleName(new RegExp(`editing ${view(name)}$`));
}

/** The language a menu name pattern such as /^Arabic/ names. */
const view = (name: RegExp) => name.source.replace(/^\^/, '');

/** Where the slide's objects and the title's words are drawn on the stage, in page pixels. */
function measure(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element | Range) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const slide = document
      .querySelector('[role="application"]')
      ?.parentElement?.querySelector('.haoua-slide');
    if (!slide) throw new Error('no slide');
    const objects = [...slide.querySelectorAll<HTMLElement>('.haoua-object')].filter((element) =>
      element.checkVisibility(),
    );
    const title = objects.find((element) => element.textContent?.includes('Choose your language'));
    const content = title?.querySelector<HTMLElement>(':scope > .haoua-text-content');
    if (!title || !content) throw new Error('no title');
    const range = document.createRange();
    range.selectNodeContents(content);
    return {
      slide: box(slide),
      objects: objects.map((element) => ({ name: element.textContent ?? '', ...box(element) })),
      words: box(range),
      overflow: content.scrollHeight - title.clientHeight,
      buttons: [...slide.querySelectorAll('.haoua-object.haoua-button')].map(box),
    };
  });
}

test('six languages on the language choice slide: the title and buttons fit, apart, in English and Arabic', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 1:/ }).click();
  for (const language of LANGUAGES) {
    await page.getByRole('button', { name: 'Course settings' }).click();
    await settings(page).getByRole('tab', { name: 'Languages' }).click();
    await adding(page).getByLabel('Find a language', { exact: true }).fill(language.find);
    await adding(page).getByRole('button', { name: language.name }).first().click();
    await adding(page).getByRole('button', { name: 'Add language' }).click();
    await expect(settings(page).locator(`[data-course-language="${language.id}"]`)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(settings(page)).toBeHidden();
    // Now edited in the language just added: its title line, typed on the stage.
    const stage = page.getByRole('application', { name: /^Stage:/ });
    const at = await stage.boundingBox();
    if (!at) throw new Error('stage not visible');
    const scale = at.width / 1280;
    await page.mouse.dblclick(at.x + 640 * scale, at.y + 260 * scale);
    const text = page.locator('[data-text-editor] .ProseMirror');
    await expect(text).toBeFocused();
    await expect(text).toHaveText('');
    await page.keyboard.insertText(language.line);
    await page.keyboard.press('Escape');
    await expect(drawn(page, 'Choose your language')).toContainText(language.line);
  }

  for (const view of ['English', 'Arabic']) {
    await editIn(page, new RegExp(`^${view}`));
    const lines = drawn(page, 'Choose your language').locator('.haoua-language-line');
    await expect(lines).toHaveCount(6);
    await expect(
      page.locator('[role="application"]').locator('..').locator('.haoua-button'),
    ).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const measured = await measure(page);
    for (const object of measured.objects) {
      expect(object.left, `${view}: ${object.name}`).toBeGreaterThanOrEqual(
        measured.slide.left - 1,
      );
      expect(object.top, `${view}: ${object.name}`).toBeGreaterThanOrEqual(measured.slide.top - 1);
      expect(object.right, `${view}: ${object.name}`).toBeLessThanOrEqual(measured.slide.right + 1);
      expect(object.bottom, `${view}: ${object.name}`).toBeLessThanOrEqual(
        measured.slide.bottom + 1,
      );
    }
    expect(measured.words.top, view).toBeGreaterThanOrEqual(measured.slide.top - 1);
    expect(measured.overflow, view).toBeLessThanOrEqual(2);
    const firstButton = Math.min(...measured.buttons.map((button) => button.top));
    expect(measured.words.bottom, view).toBeLessThanOrEqual(firstButton);
  }

  // Publish offers all six; the other slides still need their words, but its check says
  // nothing about slide 1's title: it neither lacks a line nor doesn't fit, measured as the
  // player draws it in each language.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = page.getByRole('dialog', { name: 'Publish for LMS' });
  const offered = publish.getByRole('group', { name: 'Package languages' });
  for (const name of [/^English/, /^Arabic/, /^Urdu/, /^Hindi/, /^French/, /Chinese/]) {
    await expect(offered.getByLabel(name)).toBeChecked();
  }
  await expect(publish).toContainText('Slide 2: the title has no Urdu.');
  await expect(publish).not.toContainText(/[Ss]lide 1\b/);
});
