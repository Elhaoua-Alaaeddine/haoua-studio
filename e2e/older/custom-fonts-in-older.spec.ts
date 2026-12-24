import { expect, type Page, test } from '@playwright/test';
import {
  call,
  connect,
  courses,
  disconnect,
  editorWindow,
  files,
  type RichText,
  roundTrip,
  type Saved,
} from './older';

// Stage AQ (ADR 0060): a course with fonts of its own, made by 0.8.10, opened in the last release
// (0.8.9, which knows fonts set on words from Word scripts, but not custom fonts), edited there
// and saved, and its client profile edited and saved there too. What 0.8.9 draws the text in is
// recorded, then this version reads what it saved: the font files, each language's font, the
// words' fonts, the client copy and the profile.

test.beforeAll(connect);
test.afterAll(disconnect);

const SHIPPED = 'packages/player/fonts';
/** Real WOFF2 files standing for the author's fonts, one per face. */
const FACES = {
  acmeRegular: `${SHIPPED}/lato/lato-latin-400-normal.woff2`,
  acmeBold: `${SHIPPED}/lato/lato-latin-700-normal.woff2`,
  naskh: `${SHIPPED}/noto-sans-arabic/noto-sans-arabic-400.woff2`,
  nastaliq: `${SHIPPED}/noto-nastaliq-urdu/noto-nastaliq-urdu-400.woff2`,
  arialRegular: `${SHIPPED}/titillium-web/titillium-web-latin-400-normal.woff2`,
  arialBold: `${SHIPPED}/titillium-web/titillium-web-latin-700-normal.woff2`,
  kufi: `${SHIPPED}/tajawal/tajawal-arabic-400-normal.woff2`,
} as const;
type Face = keyof typeof FACES;

/** 0.8.10 and later know custom fonts (stage AQ); 0.8.9 doesn't. */
function knowsCustomFonts(): boolean {
  return olderAtLeast(810);
}

/** 0.8.11 and later keep what a newer Haoua wrote in a client profile (ADR 0061). */
function keepsUnknownFields(): boolean {
  return olderAtLeast(811);
}

/** Whether the release under test is `version` or later, as 811 for 0.8.11. */
function olderAtLeast(version: number): boolean {
  const [major = 0, minor = 0, patch = 0] = files.olderVersion().split('.').map(Number);
  return major * 10_000 + minor * 100 + patch >= version;
}

/** What a newer Haoua might put in a profile: a field and a file no release knows. */
const NEWER_FIELD = { kept: true };
const NEWER_FILE = [60, 115, 118, 103, 47, 62];

/** What the release draws some text in: its font stack, and the fonts Chromium drew it with. */
async function drawnIn(page: Page, text: string): Promise<{ stack: string; drawn: string[] }> {
  const words = slideOn(page).getByText(text).first();
  await expect(words).toBeVisible();
  const stack = await words.evaluate((element) => {
    for (const marked of document.querySelectorAll('[data-older-probe]')) {
      marked.removeAttribute('data-older-probe');
    }
    element.setAttribute('data-older-probe', '');
    return getComputedStyle(element).fontFamily;
  });
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await cdp.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: '[data-older-probe]',
    });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    return { stack, drawn: fonts.map((font) => font.familyName) };
  } finally {
    await cdp.detach();
  }
}

/** The slide as the stage draws it, under the surface that takes the pointer. */
const slideOn = (page: Page) => page.locator('.haoua-editor-stage');

const languageMenu = (page: Page) => page.getByRole('button', { name: /: editing / });

async function editIn(page: Page, name: RegExp) {
  await languageMenu(page).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

/** A rich text's runs, as text and font. */
const runs = (text: RichText | undefined) =>
  (text ?? []).flatMap((block) =>
    (block.content ?? []).map((run) => [run.text ?? '', run.marks?.font ?? null]),
  );

test('a course with fonts of its own keeps them all through the last release, and its client profile is edited and saved there', async () => {
  const page = await editorWindow();
  const bytes = Object.fromEntries(
    Object.entries(FACES).map(([face, path]) => [face, files.repoFile(path)]),
  ) as Record<Face, number[]>;

  // The client profile, as 0.8.10 saves it, in the shared folder 0.8.9 reads by default.
  const projects = String(await call(page, 'projects_folder'));
  expect(projects).toContain('haoua-older-test-');
  const profilesFolder = `${projects}\\Client profiles`;
  const { kit } = courses.profileWithBrandFont();
  const kitPath = files.writeKit(
    profilesFolder,
    'Acme',
    { ...kit, newerField: NEWER_FIELD },
    {
      'fonts/acme-display-regular.woff2': bytes.acmeRegular,
      'fonts/acme-display-bold.woff2': bytes.acmeBold,
      'icons/newer.svg': NEWER_FILE,
    },
  );

  const faces = Object.keys(FACES) as Face[];
  let client: ReturnType<typeof courses.courseWithCustomFonts>['client'] = null;
  const shown: Record<string, { stack: string; drawn: string[] }> = {};
  const { before, saved, snapshot, slideId, keys, root } = await roundTrip(
    page,
    'Custom fonts course',
    { project: 'olderProj003', session: 'olderSess003' },
    faces.map((face) => ({ name: `${face}.woff2`, bytes: new Uint8Array(bytes[face]) })),
    (keys) => {
      const made = courses.courseWithCustomFonts(
        Object.fromEntries(
          faces.map((face, index) => [face, { key: keys[index] ?? '', bytes: bytes[face].length }]),
        ),
      );
      client = made.client;
      return made;
    },
    async (page) => {
      // What 0.8.9 draws each language's text and the words' fonts in.
      shown.english = await drawnIn(page, 'Lock your screen');
      shown.englishWords = await drawnIn(page, 'every time you leave.');
      await editIn(page, /^Arabic/);
      shown.arabic = await drawnIn(page, 'اقفل شاشتك');
      shown.arabicWords = await drawnIn(page, 'كلما غادرت.');
      await editIn(page, /^Urdu/);
      shown.urdu = await drawnIn(page, 'اپنی اسکرین');
      await editIn(page, /^English/);
      // The English text edited in 0.8.9, before the words with a font of their own.
      const box = await slideOn(page).getByText('Lock your screen').first().boundingBox();
      if (!box) throw new Error('The text box is not on the stage.');
      await page.mouse.dblclick(box.x + 20, box.y + box.height / 2);
      await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeFocused();
      // 0.8.9 places the caret itself once editing starts: once it has, Ctrl+Home, until the
      // caret stays at the start.
      const caret = () =>
        page.evaluate(() => {
          const selection = window.getSelection();
          return `${selection?.anchorNode?.textContent ?? ''}|${selection?.anchorOffset}`;
        });
      const settled = async () => {
        let last = '';
        await expect
          .poll(
            async () => {
              const now = await caret();
              const same = now === last;
              last = now;
              return same;
            },
            { intervals: [400], timeout: 10_000 },
          )
          .toBe(true);
        return last;
      };
      await settled();
      await expect(async () => {
        await page.keyboard.press('Control+Home');
        expect(await settled()).toMatch(/^Lock your screen \|0$/);
      }).toPass({ timeout: 15_000 });
      await page.keyboard.type('Please ');
      await page.keyboard.press('Escape');
      await expect(slideOn(page).getByText('Please Lock your screen')).toBeVisible();
    },
  );
  if (knowsCustomFonts()) {
    // 0.8.10 and later draw each text in the course's own font, from its file: the files here
    // are Lato, Noto Sans Arabic, Noto Nastaliq Urdu, Titillium Web and Tajawal.
    expect(shown.english?.drawn).toContain('Lato');
    expect(shown.englishWords?.drawn).toEqual(['Titillium Web']);
    expect(shown.arabic?.drawn).toContain('Noto Sans Arabic');
    // Its full stop from the next font: the file here has Arabic letters only.
    expect(shown.arabicWords?.drawn).toContain('Tajawal');
    expect(shown.urdu?.drawn).toContain('Noto Nastaliq Urdu');
  } else {
    // 0.8.9 has none of the course's fonts: it draws their text in the computer's font, and
    // words in a font this computer has (Arial) in that font.
    expect(shown.english?.stack).toMatch(/^"Acme Display", "Segoe UI"/);
    expect(shown.english?.drawn).toContain('Segoe UI');
    expect(shown.englishWords?.drawn).toEqual(['Arial']);
    expect(shown.arabic?.drawn).toEqual(['Segoe UI']);
    expect(shown.arabicWords?.drawn).toEqual(['Segoe UI']);
    expect(shown.urdu?.drawn).toEqual(['Segoe UI']);
  }

  // Everything but the edits is as it was: each language's font, the words' fonts, the fonts.
  const expected = structuredClone(before);
  const slide = expected.slides.find((each) => each.id === slideId);
  if (slide) slide.title.en = 'Lock it now';
  const textBox = (course: Saved) =>
    course.slides
      .flatMap((each) => [each.base, ...each.layers].flatMap((layer) => layer.objects))
      .find((object) =>
        runs(object.content?.en).some(([text]) => text === 'every time you leave.'),
      );
  const objectText = textBox(saved.course)?.content?.en;
  const expectedObject = textBox(expected);
  if (expectedObject?.content && objectText) expectedObject.content.en = objectText;
  expect(saved.course).toEqual(expected);
  expect(runs(objectText)).toEqual([
    ['Please Lock your screen ', null],
    ['every time you leave.', 'Arial'],
  ]);
  expect(saved.course.settings.fonts).toMatchObject({ en: 'Acme Display', ar: 'Brand Naskh' });
  expect(saved.course.settings.addedLanguages?.[0]?.font).toBe('Brand Nastaliq');
  expect(saved.course.settings.customFonts?.map((font) => font.family)).toEqual([
    'Acme Display',
    'Brand Naskh',
    'Brand Nastaliq',
    'Arial',
    'Brand Kufi',
  ]);
  expect(saved.client).toEqual(client);
  expect(saved.snapshots).toBe(1);
  expect(snapshot.course).toEqual(before);
  // Every font file is still in the project, as it was.
  for (const [index, face] of faces.entries()) {
    expect(files.readAsset(root, keys[index] ?? ''), face).toEqual(bytes[face]);
  }

  // The client profile, edited and saved in the last release.
  await page.getByRole('button', { name: 'Project', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Client profiles…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Client profiles' });
  await dialog
    .getByRole('navigation', { name: 'Client profiles in this folder' })
    .getByRole('button', { name: 'Acme' })
    .click();
  // 0.8.9's menu has only the fonts it ships: it shows the first.
  await expect(dialog.getByLabel('Font for English')).toHaveValue(
    knowsCustomFonts() ? 'Acme Display' : 'Raleway',
  );
  await dialog.getByLabel('Client’s name in English').fill('Acme Ltd');
  await dialog.getByRole('button', { name: 'Save profile' }).click();
  await expect(dialog.getByText(/is saved as/)).toBeVisible();
  await page.keyboard.press('Escape');
  expect(files.kitsIn(profilesFolder)).toEqual(['Acme.haouakit']);
  const entries = files.readKit(kitPath);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(entries['kit.json'] ?? [])));
  const profile = courses.parseProfile(json);
  expect(profile.clientName.en).toBe('Acme Ltd');
  // A newer Haoua's field and file: kept from 0.8.11 on, lost before (ADR 0061).
  expect(json.newerField).toEqual(keepsUnknownFields() ? NEWER_FIELD : undefined);
  expect(entries['icons/newer.svg']).toEqual(keepsUnknownFields() ? NEWER_FILE : undefined);
  expect(profile.fonts.en).toBe('Acme Display');
  if (knowsCustomFonts()) {
    expect(profile.customFonts).toEqual(kit.customFonts);
    expect(entries['fonts/acme-display-regular.woff2']).toEqual(bytes.acmeRegular);
    expect(entries['fonts/acme-display-bold.woff2']).toEqual(bytes.acmeBold);
  } else {
    // 0.8.9 saves the profile without its brand font: the name stays, its faces and files
    // go. The release notes say so (docs/releases/0.8.10.md); 0.8.9 can't be changed, and
    // 0.8.11 says so where the profile is used (ADR 0061).
    expect(profile.customFonts).toBeUndefined();
    expect(Object.keys(entries)).toEqual(['kit.json']);
  }
});
