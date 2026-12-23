import { type Course, forLanguages, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { checkCourse } from './check';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addLanguage } from './language-buttons';
import { letterIssues, shippedFontCoverage } from './letters';
import { buildSampleCourse } from './sample';
import { newTestCourse } from './test-utils';
import { translationGaps } from './translation';
import { dialectIssues } from './variants';

// Added languages (ADR 0053) in the check before publishing: their missing words and
// recordings, and letters the fonts can't show. Synthetic words only.

const words = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

function course() {
  const made = newTestCourse();
  addLanguage(made.course, {
    tag: 'ur',
    name: 'Urdu',
    direction: 'rtl',
    digits: 'arabext',
    fileWord: 'URD',
    labels: 'en',
  });
  const slideId = made.course.addSlide({ title: { en: 'Passwords', ar: 'كلمات المرور' } });
  const layerId = made.course.baseLayerId(slideId);
  const objectId = made.course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Text 1',
    rect: { x: 100, y: 100, width: 600, height: 120, rotation: 0 },
    content: { en: words('Use a long password.'), ar: words('استخدم كلمة مرور طويلة.') },
  });
  const json = () => toCourseJson(made.doc);
  return { ...made, slideId, layerId, objectId, json };
}

describe('the check before publishing, with an added language', () => {
  it('lists an added language’s missing words in a package that offers it, never borrowed', () => {
    const { course: doc, json, slideId, layerId, objectId } = course();
    doc.setSlideTitle(slideId, 'ur', 'پاس ورڈ');
    const urdu = forLanguages(json(), ['en', 'ur']);
    const gaps = translationGaps(urdu).map((gap) => [gap.field, gap.missing, gap.objectId ?? null]);
    expect(gaps).toContainEqual(['text', 'ur', objectId]);
    expect(gaps).toContainEqual(['courseTitle', 'ur', null]);
    expect(gaps.some(([field]) => field === 'slideTitle')).toBe(false);
    // Arabic isn't offered, so nothing is asked of it.
    expect(gaps.some(([, language]) => language === 'ar')).toBe(false);
    expect(
      checkCourse(urdu).filter(
        (issue) => issue.code === 'missingInOneLanguage' && issue.language === 'ur',
      ).length,
    ).toBeGreaterThan(0);
    // Its words typed, the box is no longer missing.
    doc.setRichText({ slideId, layerId, objectId }, 'ur', words('لمبا پاس ورڈ استعمال کریں۔'));
    expect(
      translationGaps(forLanguages(json(), ['en', 'ur'])).some((gap) => gap.objectId === objectId),
    ).toBe(false);
  });

  it('gives the editor’s slide list every language’s gaps, added ones too (stage AP)', () => {
    const { course: doc, json, slideId, objectId } = course();
    const gaps = translationGaps(json(), ['en', 'ar', 'ur']);
    expect(gaps).toContainEqual({ field: 'text', missing: 'ur', slideId, objectId });
    expect(gaps).toContainEqual({ field: 'slideTitle', missing: 'ur', slideId });
    // English and Arabic have everything; without the list, the course's own two are compared.
    expect(gaps.some((gap) => gap.missing === 'en' || gap.missing === 'ar')).toBe(false);
    expect(translationGaps(json()).some((gap) => gap.missing === 'ur')).toBe(false);
    doc.setSlideTitle(slideId, 'ur', 'پاس ورڈ');
    expect(
      translationGaps(json(), ['en', 'ar', 'ur']).some((gap) => gap.field === 'slideTitle'),
    ).toBe(false);
  });

  it('checks a package without the added language exactly as before', () => {
    const { json } = course();
    const plain = forLanguages(json(), ['en', 'ar']);
    expect(
      translationGaps(plain).every((gap) => gap.missing === 'en' || gap.missing === 'ar'),
    ).toBe(true);
  });

  it('notes a slide with another language’s recording and none in the added language', () => {
    const { course: doc, json, slideId, layerId } = course();
    doc.addClip({
      slideId,
      layerId,
      language: 'en',
      asset: 'en.m4a',
      name: 'en',
      startMs: 0,
      durationMs: 1000,
      codes: [],
      marks: null,
    });
    const issues = dialectIssues(json(), ['en', 'ur']);
    expect(issues.map((issue) => [issue.code, issue.slideId, issue.detail])).toEqual([
      ['languageRecordingMissing', slideId, 'Urdu'],
    ]);
    expect(dialectIssues(json(), ['en', 'ar'])).toEqual([]);
  });

  it('lists the letters a language’s font can’t show', () => {
    const { course: doc, json, slideId, layerId, objectId } = course();
    // Urdu's ٹ and ڈ aren't in Tajawal; Cairo has them.
    doc.setRichText({ slideId, layerId, objectId }, 'ur', words('ٹیسٹ ڈیٹا'));
    const package_ = forLanguages(json(), ['en', 'ur']);
    const withFont = (font: string): Course => {
      const copy = JSON.parse(JSON.stringify(package_)) as Course;
      for (const language of copy.settings.packageLanguages ?? []) {
        if (language.id === 'ur') language.font = font;
      }
      return copy;
    };
    const tajawal = letterIssues(withFont('Tajawal'));
    expect(tajawal).toEqual([
      expect.objectContaining({ code: 'lettersNotShown', language: 'ur', severity: 'warning' }),
    ]);
    expect(tajawal[0]?.detail?.split('|')[0]).toBe('Tajawal');
    expect(tajawal[0]?.detail?.split('|')[1]?.split(' ')).toContain('ٹ');
    expect(letterIssues(withFont('Cairo'))).toEqual([]);
    // A font Haoua doesn't know isn't checked; a known one given by the editor is.
    expect(letterIssues(withFont('Haoua ur'))).toEqual([]);
    expect(
      letterIssues(withFont('Haoua ur'), (family) =>
        family === 'Haoua ur' ? [[32, 126]] : shippedFontCoverage(family),
      ).map((issue) => issue.language),
    ).toEqual(['ur']);
  });

  it('counts the layout’s course font after a Noto font, for Latin, digits and commas (stage AP)', () => {
    const { course: doc, json, slideId, layerId, objectId } = course();
    doc.updateLanguage('ur', { font: 'Noto Nastaliq Urdu' });
    // Nastaliq has ٹ and ڈ; the English word and the digits come from Tajawal.
    doc.setRichText({ slideId, layerId, objectId }, 'ur', words('ٹیسٹ SCORM 2024'));
    const urdu = forLanguages(json(), ['en', 'ur']);
    expect(urdu.settings.packageLanguages?.find((each) => each.id === 'ur')?.font).toBe(
      'Noto Nastaliq Urdu',
    );
    expect(letterIssues(urdu)).toEqual([]);
    // Noto Sans Bengali has neither commas nor Latin digits: Raleway, after it, has both.
    const made = newTestCourse();
    addLanguage(made.course, {
      tag: 'bn',
      name: 'Bengali',
      direction: 'ltr',
      digits: 'beng',
      fileWord: 'BEN',
      labels: 'en',
      font: 'Noto Sans Bengali',
    });
    const id = made.course.addSlide({ title: { en: 'One', ar: 'واحد' } });
    made.course.setSlideTitle(id, 'bn', 'এক, 2024');
    expect(letterIssues(forLanguages(toCourseJson(made.doc), ['en', 'bn']))).toEqual([]);
    // Without Raleway after it, the comma and the digits would be listed.
    const alone = letterIssues(forLanguages(toCourseJson(made.doc), ['en', 'bn']), (family) =>
      family === 'Raleway' ? null : shippedFontCoverage(family),
    );
    expect(alone[0]?.detail?.split('|')[1]?.split(' ')).toEqual([',', '2', '0', '4']);
  });

  it('doesn’t count a language choice slide, which names each language in its own script', () => {
    // Found in stage AP: every course with the choice slide got “Raleway can’t show ا خ ت…”.
    const doc = new Y.Doc();
    buildSampleCourse(doc);
    expect(letterIssues(toCourseJson(doc))).toEqual([]);
    expect(letterIssues(forLanguages(toCourseJson(doc), ['en']))).toEqual([]);
    addLanguage(new CourseDoc(doc), {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
      font: 'Noto Nastaliq Urdu',
    });
    expect(letterIssues(forLanguages(toCourseJson(doc), ['en', 'ar', 'ur']))).toEqual([]);
  });

  it('a course in English and Arabic in its own fonts has no letters missing', () => {
    const { json } = course();
    expect(letterIssues(forLanguages(json(), ['en', 'ar']))).toEqual([]);
  });
});
