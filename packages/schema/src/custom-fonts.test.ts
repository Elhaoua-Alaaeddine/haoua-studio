import {
  type Course,
  type CustomFont,
  forLanguages,
  usedFontFamilies,
  withUsedFonts,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { languageLetters } from './letters';
import { applyProfile, parseProfile, profileFontsIn } from './profile';
import { buildSampleCourse } from './sample';
import { courseWithAddedLanguage } from './test-courses';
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

/** The sample course with the first text run of its first text box in `font`. */
function withMarkFont(course: Course, font: string): Course {
  const copy = JSON.parse(JSON.stringify(course)) as Course;
  for (const slide of copy.slides) {
    for (const object of slide.base.objects) {
      if (object.type !== 'text') continue;
      const block = object.content.en[0];
      const inline = block?.type === 'paragraph' ? block.content[0] : undefined;
      if (inline?.type === 'text') {
        inline.marks = { ...inline.marks, font };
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

  it('keeps a font a language uses, and one a text uses, with every face', () => {
    const { doc, course: authoring } = withFonts([BRAND, FLEX]);
    authoring.updateSettings({ fonts: { ar: 'Flex' } });
    const course = withMarkFont(toCourseJson(doc), 'Brand Sans');
    expect(usedFontFamilies(course).has('brand sans')).toBe(true);
    const packaged = withUsedFonts(course);
    expect(packaged.settings.customFonts?.map((font) => font.family)).toEqual([
      'Brand Sans',
      'Flex',
    ]);
    expect(packaged.assets.filter((asset) => asset.key.endsWith('.woff2'))).toHaveLength(4);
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
