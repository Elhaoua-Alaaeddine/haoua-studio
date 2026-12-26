import { expect, type Page, test } from '@playwright/test';
import { answerDialogs, openEditor, PROJECTS, projectMenu, type TestWindow } from './helpers';

// Custom fonts (stage AQ, ADR 0060), as in Storyline: a font menu lists the course's fonts,
// then this computer's, then those lacking the language's letters, then Add a font file….
// Picking one copies it into the course. The test platform's computer has Arial (Latin and
// Arabic, four faces), Georgia (Latin only) and Sakkal Majalla (both).

interface Published {
  courseJson: string;
}
interface CustomFonts {
  family: string;
  faces: Array<{ asset: string; weight: number; italic?: true }>;
}

const published = async (page: Page) => {
  const requests = await page.evaluate(
    () =>
      (window as unknown as TestWindow & { haouaTest: { published: Published[] } }).haouaTest
        .published,
  );
  return requests.map(
    (request) =>
      JSON.parse(request.courseJson) as {
        settings: { fonts: Record<string, string>; customFonts?: CustomFonts[] };
        assets: Array<{ key: string; name: string }>;
      },
  );
};

async function publish(page: Page, name: string) {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish for LMS' });
  await answerDialogs(page, `${PROJECTS}\\${name}.zip`);
  await dialog.getByRole('button', { name: 'Publish…' }).click();
  await expect(dialog).toBeHidden();
}

async function stagePoint(page: Page, x: number, y: number) {
  const box = await page.getByRole('application', { name: /^Stage:/ }).boundingBox();
  if (!box) throw new Error('stage not visible');
  const scale = box.width / 1280;
  return { x: box.x + x * scale, y: box.y + y * scale };
}

const drawn = (page: Page, text: string) =>
  page.locator('[role="application"]').locator('..').locator('.haoua-object', { hasText: text });

const options = (menu: ReturnType<Page['locator']>, group: string) =>
  menu.locator(`optgroup[label="${group}"] option`);

test('a font from this computer, picked in the toolbar, is copied into the course for that text only', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('option', { name: /^Slide 2:/ }).click();
  const body = await stagePoint(page, 300, 250);
  await page.mouse.dblclick(body.x, body.y);
  await page.keyboard.press('Control+a');
  const toolbar = page.getByRole('toolbar', { name: 'Text formatting' });
  const menu = toolbar.getByLabel('Font', { exact: true });
  await expect(options(menu, 'On this computer')).toContainText(['Arial']);
  await menu.selectOption({ label: 'Arial' });
  await expect(
    page.getByRole('status').filter({ hasText: 'Arial is now in the course.' }),
  ).toBeVisible();
  // Every face, so bold and italic text use Arial's own.
  const rules = page.locator('style[data-haoua-fonts]');
  await expect
    .poll(async () => (await rules.textContent())?.match(/font-family: "Arial"/g)?.length)
    .toBe(4);
  await expect(menu).toHaveValue('Arial');
  // Now one of the course's fonts, listed there.
  await expect(options(menu, 'Course fonts')).toContainText(['Arial']);
  // One word bold, so the text uses Arial's regular and bold.
  // Once the text is in Arial, back in the text, the first word.
  const text = page.locator('[data-text-editor] .ProseMirror');
  await expect(text.locator('span[style*="Arial"]').first()).toBeVisible();
  await text.focus();
  await expect(text).toBeFocused();
  // The editor restores its own selection (the whole text) once focused, sometimes after the
  // keys: until the first word alone is selected.
  await expect(async () => {
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Control+Shift+ArrowRight');
    await expect
      .poll(() => page.evaluate(() => window.getSelection()?.toString().trim()), {
        timeout: 1000,
      })
      .toBe('Phishing');
  }).toPass({ timeout: 15_000 });
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await expect(toolbar.getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(drawn(page, 'Phishing emails try').locator('p span').first()).toHaveCSS(
    'font-family',
    /^Arial, Raleway/,
  );

  // The Arabic text keeps its font.
  await page.keyboard.press('F8');
  await expect(drawn(page, 'رسائل').locator('p span[style*="Arial"]')).toHaveCount(0);

  await publish(page, 'Arial');
  const [course] = await published(page);
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Arial']);
  // The course keeps all four faces; the package carries only the two its text is drawn in.
  expect(
    course?.settings.customFonts?.[0]?.faces.map(({ weight, italic }) => [weight, !!italic]),
  ).toEqual([
    [400, false],
    [700, false],
  ]);
  expect(
    course?.assets
      .filter((asset) => asset.name.startsWith('Arial '))
      .map((asset) => asset.name)
      .sort(),
  ).toEqual(['Arial Bold.woff2', 'Arial Regular.woff2']);
});

test('Course settings lists fonts lacking Arabic letters apart, and a package carries only fonts it uses', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings.getByRole('tab', { name: 'Text' }).click();
  const arabic = settings.locator('select[data-font-menu="ar"]');
  await expect(options(arabic, 'Course fonts')).toContainText(['Tajawal', 'Cairo']);
  await expect(options(arabic, 'On this computer')).toHaveText(['Arial', 'Sakkal Majalla']);
  await expect(options(arabic, 'Missing Arabic letters')).toContainText(['Raleway', 'Georgia']);
  // English lists them all as fitting.
  const english = settings.locator('select[data-font-menu="en"]');
  await expect(options(english, 'On this computer')).toHaveText([
    'Arial',
    'Georgia',
    'Sakkal Majalla',
  ]);

  await arabic.selectOption({ label: 'Sakkal Majalla' });
  await expect(arabic).toHaveValue('Sakkal Majalla');
  // A font picked for English, then another: the first is no longer used.
  await english.selectOption({ label: 'Georgia' });
  await expect(english).toHaveValue('Georgia');
  await english.selectOption({ label: 'Raleway' });
  await page.keyboard.press('Escape');

  await publish(page, 'Sakkal');
  const [course] = await published(page);
  expect(course?.settings.fonts).toEqual({ en: 'Raleway', ar: 'Sakkal Majalla' });
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Sakkal Majalla']);
  expect(course?.assets.some((asset) => asset.name.startsWith('Georgia'))).toBe(false);
});

test('Add a font file… copies the file’s font into the course; a file that isn’t a font is refused', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await page.evaluate(
    ({ font, broken }) => {
      const test = (window as unknown as TestWindow).haouaTest;
      test.addFile(font, btoa('font bytes'));
      test.addFile(broken, btoa('not a font'));
    },
    { font: `${PROJECTS}\\Brand Sans.ttf`, broken: `${PROJECTS}\\Notes.ttf` },
  );
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings.getByRole('tab', { name: 'Text' }).click();
  const english = settings.locator('select[data-font-menu="en"]');

  await answerDialogs(page, `${PROJECTS}\\Notes.ttf`);
  await english.selectOption({ label: 'Add font file…' });
  await expect(page.getByText('This file isn’t a font Haoua can read')).toBeVisible();
  await expect(english).toHaveValue('Raleway');

  await answerDialogs(page, `${PROJECTS}\\Brand Sans.ttf`);
  await english.selectOption({ label: 'Add font file…' });
  await expect(english).toHaveValue('Brand Sans');
  await expect(
    page.getByRole('status').filter({ hasText: 'Brand Sans added to the course.' }),
  ).toBeVisible();
});

test('a client profile’s brand font goes into its client copies', async ({ page }) => {
  await openEditor(page, { firstLaunch: true });
  await projectMenu(page, 'Client profiles…');
  const profiles = page.getByRole('dialog', { name: 'Client profiles' });
  await profiles.getByRole('button', { name: 'New profile' }).click();
  await profiles.getByLabel('Profile name', { exact: true }).fill('Contoso');
  await profiles
    .getByRole('combobox', { name: 'English font', exact: true })
    .selectOption({ label: 'Georgia' });
  await expect(profiles.getByRole('combobox', { name: 'English font', exact: true })).toHaveValue(
    'Georgia',
  );
  await profiles.getByRole('button', { name: 'Save profile' }).click();
  await expect(profiles).toContainText('Contoso is saved');
  const kit = await page.evaluate(() => {
    const kits = (
      window as unknown as {
        haouaTest: {
          kits: Map<string, { kit: { customFonts?: unknown }; logos: Map<string, unknown> }>;
        };
      }
    ).haouaTest.kits;
    const [saved] = [...kits.values()];
    return { fonts: saved?.kit.customFonts, files: [...(saved?.logos.keys() ?? [])] };
  });
  expect(kit.fonts).toEqual([
    { family: 'Georgia', faces: [{ asset: expect.stringMatching(/^fonts\//), weight: 400 }] },
  ]);
  expect(kit.files).toEqual([expect.stringMatching(/^fonts\/.+\.woff2$/)]);
  await page.keyboard.press('Escape');

  await projectMenu(page, 'Copy for a client…');
  const copy = page.getByRole('dialog', { name: 'Copy for a client' });
  await copy.getByLabel('Contoso', { exact: true }).check();
  await copy.getByRole('button', { name: 'Make copy' }).click();
  await page
    .getByRole('dialog', { name: 'Copy made' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Contoso - Phishing basics (sample)',
  );
  await publish(page, 'Contoso');
  const [course] = await published(page);
  expect(course?.settings.fonts.en).toBe('Georgia');
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Georgia']);
});

test('Publish says when the fonts added make the package over 5 MB larger, each with its size, and still publishes', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  // A 6 MB font file, as a Chinese system font is.
  await page.evaluate((path) => {
    const test = (window as unknown as TestWindow).haouaTest;
    test.addFile(path, btoa('x'.repeat(6 * 1024 * 1024)));
  }, `${PROJECTS}\\Big Sans.ttf`);
  await page.getByRole('button', { name: 'Course settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Course settings' });
  await settings.getByRole('tab', { name: 'Text' }).click();
  const english = settings.locator('select[data-font-menu="en"]');
  await answerDialogs(page, `${PROJECTS}\\Big Sans.ttf`);
  await english.selectOption({ label: 'Add font file…' });
  await expect(english).toHaveValue('Big Sans');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish for LMS' });
  await expect(dialog.getByText('Added fonts make the package 6.0 MB larger.')).toBeVisible();
  await expect(dialog).toContainText('Big Sans (6.0 MB)');
  // Not a picture, and not in the way.
  await expect(dialog.getByText('The picture “Big Sans Regular.woff2”')).toHaveCount(0);
  await answerDialogs(page, `${PROJECTS}\\Big.zip`);
  await dialog.getByRole('button', { name: 'Publish…' }).click();
  await expect(dialog).toBeHidden();
  const [course] = await published(page);
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Big Sans']);
});

// After a font is picked for the whole text, an author makes one word bold, by double-click or
// by Shift+arrows, then the toolbar's Bold: only that word goes bold.
for (const how of ['double-click', 'Shift+arrows'] as const) {
  test(`after a font is picked, one word selected by ${how} goes bold alone`, async ({ page }) => {
    await openEditor(page, { firstLaunch: true });
    await page.getByRole('option', { name: /^Slide 2:/ }).click();
    const body = await stagePoint(page, 300, 250);
    const text = page.locator('[data-text-editor] .ProseMirror');
    // A double-click opens the text; on a busy machine it may come as two clicks: again.
    await expect(async () => {
      await page.mouse.dblclick(body.x, body.y);
      await expect(text).toBeFocused({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
    await page.keyboard.press('Control+a');
    const toolbar = page.getByRole('toolbar', { name: 'Text formatting' });
    const menu = toolbar.getByLabel('Font', { exact: true });
    await expect(options(menu, 'On this computer')).toContainText(['Arial']);
    await menu.selectOption({ label: 'Arial' });
    await expect(text.locator('span[style*="Arial"]').first()).toBeVisible({ timeout: 15_000 });
    // Where the first word is on the screen.
    const word = await text.evaluate((editor) => {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      const node = walker.nextNode();
      if (!node) return null;
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, 'Phishing'.length);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { x, y, width, height };
    });
    if (!word) throw new Error('No text in the editor.');
    if (how === 'double-click') {
      await page.mouse.dblclick(word.x + word.width / 2, word.y + word.height / 2);
    } else {
      await page.mouse.click(word.x + 1, word.y + word.height / 2);
      for (let step = 0; step < 'Phishing'.length; step++) {
        await page.keyboard.press('Shift+ArrowRight');
      }
    }
    await toolbar.getByRole('button', { name: 'Bold' }).click();
    await expect(text.locator('strong')).toHaveText(['Phishing']);
  });
}

// ADR 0061 (user, 24 Dec 2026): 0.8.9 saved client profiles without the brand fonts 0.8.10 had
// put in them, keeping their names. Haoua says so where a profile is used, with one click to
// put the font back: Pick it again when this computer has it, else Add a font file….

interface Kits {
  kits: Map<string, { kit: Record<string, unknown>; logos: Map<string, Uint8Array> }>;
}
const KIT = `${PROJECTS}\\Client profiles\\Contoso.haouakit`;

/** A profile as 0.8.9 saved it: its brand font's name, without the font; and a newer field. */
async function profileWithoutItsFont(page: Page, family: string) {
  await page.evaluate(
    ({ path, family }) => {
      (window as unknown as { haouaTest: Kits }).haouaTest.kits.set(path, {
        kit: {
          formatVersion: 1,
          id: 'profile0001a',
          name: 'Contoso',
          clientName: { en: 'Contoso', ar: 'كونتوسو' },
          version: 2,
          fonts: { en: family, ar: 'Cairo' },
          icons: { set: 'contoso' },
          logos: { partner: { base: 'logos/partner-base.png' } },
        },
        logos: new Map([
          ['logos/partner-base.png', new Uint8Array([1, 2, 3])],
          ['icons/arrow.svg', new Uint8Array([4, 5, 6])],
        ]),
      });
    },
    { path: KIT, family },
  );
}

async function savedKit(page: Page) {
  return page.evaluate((path) => {
    const saved = (window as unknown as { haouaTest: Kits }).haouaTest.kits.get(path);
    return { kit: saved?.kit, files: [...(saved?.logos.keys() ?? [])].sort() };
  }, KIT);
}

test('a profile that lost its brand font says so; Pick it again puts it back and saves it, keeping what a newer Haoua wrote', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await profileWithoutItsFont(page, 'Arial');
  await projectMenu(page, 'Client profiles…');
  const profiles = page.getByRole('dialog', { name: 'Client profiles' });
  await profiles.getByRole('button', { name: 'Contoso' }).click();
  const note = profiles.locator('[data-missing-brand-font="Arial"]');
  await expect(note).toContainText('Arial is missing from this profile. Add it again.');
  await note.getByRole('button', { name: 'Pick it again' }).click();
  await expect(profiles).toContainText('Arial is back in Contoso, and saved.');
  const { kit, files } = await savedKit(page);
  expect(kit).toMatchObject({
    version: 3,
    fonts: { en: 'Arial', ar: 'Cairo' },
    customFonts: [{ family: 'Arial', faces: expect.any(Array) }],
    icons: { set: 'contoso' },
    logos: { partner: { base: 'logos/partner-base.png' } },
  });
  // Arial's four faces, and the newer Haoua's files.
  expect(files.filter((file) => file.startsWith('fonts/'))).toHaveLength(4);
  expect(files).toContain('icons/arrow.svg');
  expect(files).toContain('logos/partner-base.png');
  await profiles.getByRole('button', { name: 'Contoso' }).click();
  await expect(profiles.locator('[data-missing-brand-font]')).toHaveCount(0);
});

test('a lost brand font this computer doesn’t have is added from a font file, when applying the profile', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await profileWithoutItsFont(page, 'Acme Display');
  await page.evaluate((font) => {
    (window as unknown as TestWindow).haouaTest.addFile(font, btoa('font bytes'));
  }, `${PROJECTS}\\Acme Display.ttf`);
  await projectMenu(page, 'Apply client profile…');
  const dialog = page.getByRole('dialog', { name: 'Apply client profile' });
  await dialog.getByLabel('Contoso', { exact: true }).check();
  const note = dialog.locator('[data-missing-brand-font="Acme Display"]');
  await expect(note).toContainText('Acme Display is missing from this profile.');
  await expect(note.getByRole('button', { name: 'Pick it again' })).toHaveCount(0);
  await answerDialogs(page, `${PROJECTS}\\Acme Display.ttf`);
  await note.getByRole('button', { name: 'Add font file…' }).click();
  await expect(note).toHaveCount(0);
  expect((await savedKit(page)).kit).toMatchObject({
    fonts: { en: 'Acme Display' },
    customFonts: [{ family: 'Acme Display' }],
    icons: { set: 'contoso' },
  });
  await dialog.getByRole('button', { name: 'Apply profile' }).click();
  await page
    .getByRole('dialog', { name: 'Client profile applied' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  await publish(page, 'Contoso');
  const [course] = await published(page);
  expect(course?.settings.fonts.en).toBe('Acme Display');
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Acme Display']);
});

test('without a course open, a lost brand font is named, and the author is asked to open one', async ({
  page,
}) => {
  await openEditor(page);
  await profileWithoutItsFont(page, 'Arial');
  await page.getByRole('button', { name: 'Client profiles', exact: true }).click();
  const profiles = page.getByRole('dialog', { name: 'Client profiles' });
  await profiles.getByRole('button', { name: 'Contoso' }).click();
  const note = profiles.locator('[data-missing-brand-font="Arial"]');
  await expect(note).toContainText('Open a course first, then add it here.');
  // Nothing to press but the ⓘ.
  await expect(note.getByRole('button')).toHaveText([/^An older version of Haoua/]);
  await expect(profiles.getByRole('combobox', { name: 'English font', exact: true })).toHaveValue(
    'Arial',
  );
});

test('Make a copy for a client names a lost brand font too, and the copy gets it once put back', async ({
  page,
}) => {
  await openEditor(page, { firstLaunch: true });
  await profileWithoutItsFont(page, 'Arial');
  await projectMenu(page, 'Copy for a client…');
  const copy = page.getByRole('dialog', { name: 'Copy for a client' });
  await copy.getByLabel('Contoso', { exact: true }).check();
  const note = copy.locator('[data-missing-brand-font="Arial"]');
  await note.getByRole('button', { name: 'Pick it again' }).click();
  await expect(copy.getByRole('status')).toHaveText('Arial is back in Contoso, and saved.');
  await expect(note).toHaveCount(0);
  await copy.getByRole('button', { name: 'Make copy' }).click();
  await page
    .getByRole('dialog', { name: 'Copy made' })
    .getByRole('button', { name: 'Close' })
    .first()
    .click();
  await publish(page, 'Contoso');
  const [course] = await published(page);
  expect(course?.settings.fonts.en).toBe('Arial');
  expect(course?.settings.customFonts?.map((font) => font.family)).toEqual(['Arial']);
});
