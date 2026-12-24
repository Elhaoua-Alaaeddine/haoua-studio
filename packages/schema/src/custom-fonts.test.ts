import {
  type Course,
  type CustomFont,
  forLanguages,
  matchFace,
  usedFontFamilies,
  usedFontStyles,
  withUsedFonts,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { checkCourse, LARGE_FONTS_BYTES } from './check';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { languageLetters } from './letters';
import { applyProfile, parseProfile, profileFontsIn } from './profile';
import { buildSampleCourse } from './sample';
import { courseWithAddedLanguage, courseWithCustomFonts } from './test-courses';
import { newTestCourse } from './test-utils';

// Custom fonts (stage AQ, ADR 0060): fonts the author picks, kept in the course as WOFF2 files.

const face = (asset: string, weight = 400, italic = false) => ({
  asset: { key: asset, sha256: asset, ext: 'woff2', mime: 'font/woff2', bytes: 10, name: asset },
  weight,
  italic,
});

function withFonts(fonts: CustomFont[]) {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-15T00:00:00.000Z' });
  const course = new CourseDoc(doc, { newId: sequentialIds('f') });
  course.transact(() => {
    for (const font of fonts) {
      for (const each of font.faces) {
        const { asset } = face(each.asset);
        course.registerAsset(asset);
      }
      course.addCustomFont(font);
    }
  });
  return { doc, course };
}

const BRAND: CustomFont = {
  family: 'Brand Sans',
  faces: [
    { asset: 'a1.woff2', weight: 400 },
    { asset: 'a2.woff2', weight: 700 },
    { asset: 'a3.woff2', weight: 400, italic: true },
  ],
};
const FLEX: CustomFont = {
  family: 'Flex',
  faces: [{ asset: 'f1.woff2', weight: 100, maxWeight: 900 }],
};

/** The sample course with the first text run of its first text box in `font`, and `marks`. */
function withMarkFont(
  course: Course,
  font: string,
  marks: { bold?: true; italic?: true } = {},
): Course {
  const copy = JSON.parse(JSON.stringify(course)) as Course;
  for (const slide of copy.slides) {
    for (const object of slide.base.objects) {
      if (object.type !== 'text') continue;
      const block = object.content.en[0];
      const inline = block?.type === 'paragraph' ? block.content[0] : undefined;
      if (inline?.type === 'text') {
        // Bold and italic as asked, whatever the sample's run had.
        const { bold: _bold, italic: _italic, ...rest } = inline.marks ?? {};
        inline.marks = { ...rest, ...marks, font };
        return copy;
      }
    }
  }
  throw new Error('no text run');
}

describe('custom fonts in the course', () => {
  it('keeps each family with its faces, one entry per family, and their files as assets', () => {
    const { doc, course } = withFonts([BRAND, FLEX]);
    // Picked again, a family's faces are replaced, not added to.
    course.addCustomFont({ family: 'brand sans', faces: [{ asset: 'a1.woff2', weight: 400 }] });
    const json = toCourseJson(doc);
    expect(json.settings.customFonts).toEqual([
      FLEX,
      { family: 'brand sans', faces: [{ asset: 'a1.woff2', weight: 400 }] },
    ]);
    expect(json.assets.map((asset) => asset.key)).toEqual(
      expect.arrayContaining(['a1.woff2', 'f1.woff2']),
    );
  });

  it('exports a course without custom fonts exactly as before', () => {
    const { doc } = newTestCourse();
    expect(toCourseJson(doc).settings).not.toHaveProperty('customFonts');
  });
});

describe('a package carries only the fonts its text uses', () => {
  it('drops fonts nothing uses, with their files', () => {
    const { doc } = withFonts([BRAND, FLEX]);
    const course = toCourseJson(doc);
    const packaged = withUsedFonts(course);
    expect(packaged.settings).not.toHaveProperty('customFonts');
    expect(packaged.assets.some((asset) => asset.key.endsWith('.woff2'))).toBe(false);
    // The rest of the course is as it was.
    expect(packaged.slides).toEqual(course.slides);
  });

  it('keeps a font a language uses, and one a text uses, each with the faces it is drawn in', () => {
    const { doc, course: authoring } = withFonts([BRAND, FLEX]);
    authoring.updateSettings({ fonts: { ar: 'Flex' } });
    const course = withMarkFont(toCourseJson(doc), 'Brand Sans');
    expect(usedFontFamilies(course).has('brand sans')).toBe(true);
    const packaged = withUsedFonts(course);
    // One plain run in Brand Sans needs only its regular face; Flex's one variable face draws
    // every weight.
    expect(packaged.settings.customFonts).toEqual([
      { family: 'Brand Sans', faces: [{ asset: 'a1.woff2', weight: 400 }] },
      FLEX,
    ]);
    expect(
      packaged.assets.filter((asset) => asset.key.endsWith('.woff2')).map((asset) => asset.key),
    ).toEqual(expect.arrayContaining(['a1.woff2', 'f1.woff2']));
    expect(packaged.assets.filter((asset) => asset.key.endsWith('.woff2'))).toHaveLength(2);
  });

  it('leaves out the font of a language the package leaves out', () => {
    const { doc, course: authoring } = withFonts([FLEX]);
    authoring.updateSettings({ fonts: { ar: 'Flex' } });
    const both = toCourseJson(doc);
    expect(withUsedFonts(both).settings.customFonts).toEqual([FLEX]);
    const english = withUsedFonts({ ...both, settings: { ...both.settings, languages: 'en' } });
    expect(english.settings).not.toHaveProperty('customFonts');
    // forLanguages keeps a plain course as it is; the font follows the languages offered.
    expect(withUsedFonts(forLanguages(both, ['en', 'ar'])).settings.customFonts).toEqual([FLEX]);
  });

  it("carries a language's font in regular and bold, for its text and the player's bar", () => {
    const { doc, course: authoring } = withFonts([BRAND]);
    authoring.updateSettings({ fonts: { en: 'Brand Sans' } });
    const course = toCourseJson(doc);
    // The sample has no italic text, so the italic face stays out.
    expect(
      withUsedFonts(course).settings.customFonts?.[0]?.faces.map((face) => face.asset),
    ).toEqual(['a1.woff2', 'a2.woff2']);
    // Italic text anywhere brings it: the language's whole text is drawn in it.
    const italic = withMarkFont(course, 'Raleway', { italic: true });
    expect(withUsedFonts(italic).settings.customFonts).toEqual([BRAND]);
  });

  it('carries a font set on some words in the styles those words have', () => {
    const { doc } = withFonts([BRAND]);
    const course = toCourseJson(doc);
    const faces = (marks: { bold?: true; italic?: true }) =>
      withUsedFonts(withMarkFont(course, 'Brand Sans', marks)).settings.customFonts?.[0]?.faces.map(
        (face) => face.asset,
      );
    expect(faces({ bold: true })).toEqual(['a2.woff2']);
    expect(faces({ italic: true })).toEqual(['a3.woff2']);
    // Bold italic: the family has no such face, so the browser makes it from the italic.
    expect(faces({ bold: true, italic: true })).toEqual(['a3.woff2']);
  });

  it('counts a run in a table as bold too, as its header cells are', () => {
    const course = withMarkFont(toCourseJson(withFonts([BRAND]).doc), 'Brand Sans');
    const slide = course.slides[0];
    if (!slide) throw new Error('no slide');
    const [text] = slide.base.objects.filter((object) => object.type === 'text');
    slide.base.objects = [
      { type: 'table', cells: [text] } as unknown as (typeof slide.base.objects)[number],
    ];
    expect(usedFontStyles(course).get('brand sans')).toEqual([
      { weight: 400, italic: false },
      { weight: 700, italic: false },
    ]);
  });

  it("picks the face a browser would, by CSS's font matching", () => {
    const at = (weight: number, italic = false) => ({
      asset: `${weight}${italic ? 'i' : ''}`,
      weight,
      ...(italic ? { italic: true as const } : {}),
    });
    const faces = [at(300), at(600), at(800), at(400, true)];
    const pick = (weight: number, italic = false) => matchFace(faces, weight, italic)?.asset;
    // 400 to 500: heavier up to 500, then lighter, then heavier.
    expect(pick(400)).toBe('300');
    // Above 500: heavier first.
    expect(pick(700)).toBe('800');
    expect(pick(900)).toBe('800');
    // Below 400: lighter first, then heavier.
    expect(pick(200)).toBe('300');
    // Italic asked for: the italic face, whatever its weight; upright when there is none.
    expect(pick(700, true)).toBe('400i');
    expect(matchFace([at(400)], 400, true)?.asset).toBe('400');
    // A variable face's range holds the weight.
    expect(matchFace([{ asset: 'v', weight: 100, maxWeight: 900 }], 650, false)?.asset).toBe('v');
  });
});

describe('fonts that make a package large', () => {
  const big = (course: Course, bytes: Record<string, number>): Course => ({
    ...course,
    assets: course.assets.map((asset) =>
      asset.key in bytes ? { ...asset, bytes: bytes[asset.key] ?? 0 } : asset,
    ),
  });

  it('are listed, each with its size, largest first, without blocking', () => {
    const { doc, course: authoring } = withFonts([BRAND, FLEX]);
    authoring.updateSettings({ fonts: { en: 'Brand Sans', ar: 'Flex' } });
    const MB = 1024 * 1024;
    const course = big(withUsedFonts(toCourseJson(doc)), {
      'a1.woff2': 1 * MB,
      'a2.woff2': 1 * MB,
      'f1.woff2': 4 * MB,
    });
    const issues = checkCourse(course);
    expect(issues).toContainEqual({
      severity: 'warning',
      code: 'largeFonts',
      detail: JSON.stringify([
        ['Flex', 4 * MB],
        ['Brand Sans', 2 * MB],
      ]),
    });
    // A font over 2 MB isn't a picture.
    expect(issues.some((issue) => issue.code === 'largePicture')).toBe(false);
  });

  it('are not mentioned up to 5 MB', () => {
    const { doc, course: authoring } = withFonts([FLEX]);
    authoring.updateSettings({ fonts: { ar: 'Flex' } });
    const course = big(toCourseJson(doc), { 'f1.woff2': LARGE_FONTS_BYTES });
    expect(checkCourse(course).some((issue) => issue.code === 'largeFonts')).toBe(false);
  });
});

describe('a client profile brand font', () => {
  const kit = {
    id: 'p1',
    name: 'Contoso',
    version: 1,
    fonts: { en: 'Brand Sans', ar: 'Tajawal' },
    customFonts: [
      { family: 'Brand Sans', faces: [{ asset: 'fonts/a1.woff2', weight: 400 }] },
      { family: 'Unused', faces: [{ asset: 'fonts/u1.woff2', weight: 400 }] },
      { family: '', faces: [{ asset: 'fonts/x.woff2' }] },
      { family: 'No faces', faces: [] },
    ],
  };

  it('is read from the kit, and copied into the course when the profile is applied', () => {
    const profile = parseProfile(kit);
    expect(profile.customFonts?.map((font) => font.family)).toEqual(['Brand Sans', 'Unused']);
    // Each face's kit entry becomes the asset it was copied to; fonts the profile doesn't
    // name, or with a face missing, stay out.
    const fonts = profileFontsIn(profile, [
      { entry: 'fonts/a1.woff2', asset: { key: 'k1.woff2' } },
    ]);
    expect(fonts).toEqual([{ family: 'Brand Sans', faces: [{ asset: 'k1.woff2', weight: 400 }] }]);
    const { doc, course } = newTestCourse();
    course.registerAsset(face('k1.woff2').asset);
    applyProfile(course, profile, {}, fonts);
    const json = toCourseJson(doc);
    expect(json.settings.fonts).toEqual({ en: 'Brand Sans', ar: 'Tajawal' });
    expect(json.settings.customFonts).toEqual(fonts);
  });

  it('a profile without brand fonts has none', () => {
    expect(parseProfile({ id: 'p2', name: 'Plain', version: 1 })).not.toHaveProperty('customFonts');
  });
});

describe('languageLetters', () => {
  it('asks for the English or Arabic alphabet', () => {
    const { doc } = newTestCourse();
    const course = toCourseJson(doc);
    expect(languageLetters(course, 'en')).toContain('Q');
    expect(languageLetters(course, 'ar')).toContain('ض');
    expect(languageLetters(course, 'ur')).toBe('');
  });

  it("asks for every letter an added language's text uses, each once", () => {
    const { course } = courseWithAddedLanguage('ar.m4a', 'ur.m4a', 'ur.ttf');
    const letters = languageLetters(course, 'ur');
    expect(letters).toContain('ک');
    expect(new Set(letters).size).toBe(letters.length);
    expect(letters).not.toMatch(/[A-Za-z]/);
  });
});

describe('the course pnpm test:older takes to the last release', () => {
  it('chooses a font for each language and for some words, and its packages carry each', () => {
    const file = (key: string) => ({ key: `${key}.woff2`, bytes: 10 });
    const { course, client } = courseWithCustomFonts({
      acmeRegular: file('a1'),
      acmeBold: file('a2'),
      naskh: file('n1'),
      nastaliq: file('q1'),
      arialRegular: file('r1'),
      arialBold: file('r2'),
      kufi: file('k1'),
    });
    expect(course.settings.fonts).toMatchObject({ en: 'Acme Display', ar: 'Brand Naskh' });
    expect(course.settings.addedLanguages?.[0]?.font).toBe('Brand Nastaliq');
    expect(client).toMatchObject({ id: 'olderProfile1', name: 'Acme', version: 3 });
    const kept = withUsedFonts(course).settings.customFonts?.map((font) => [
      font.family,
      font.faces.map((each) => each.asset),
    ]);
    expect(kept).toEqual([
      ['Acme Display', ['a1.woff2', 'a2.woff2']],
      ['Brand Naskh', ['n1.woff2']],
      ['Brand Nastaliq', ['q1.woff2']],
      ['Arial', ['r1.woff2']],
      ['Brand Kufi', ['k1.woff2']],
    ]);
  });
});
