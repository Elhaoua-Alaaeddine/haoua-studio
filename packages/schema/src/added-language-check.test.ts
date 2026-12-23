import { type Course, forLanguages, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { checkCourse } from './check';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addLanguage, choiceButtons, languageChoiceSlides } from './language-buttons';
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

  it('checks a language choice slide in the fonts that draw it', () => {
    // Stage AP skipped the slide: every course with it got “Raleway can’t show ا خ ت…”. Since
    // 23 Dec 2026 (user) each button names its language in that language's own fonts, and the
    // title's lines in every offered language's fonts, so the slide passes for that reason.
    const doc = new Y.Doc();
    buildSampleCourse(doc);
    const urdu = {
      tag: 'ur',
      name: 'Urdu',
      learnerName: 'اردو',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
      font: 'Noto Nastaliq Urdu',
    } as const;
    expect(letterIssues(toCourseJson(doc))).toEqual([]);
    // One language: the player skips the slide, so its Arabic title line isn't drawn.
    expect(letterIssues(forLanguages(toCourseJson(doc), ['en']))).toEqual([]);
    const course = new CourseDoc(doc);
    addLanguage(course, urdu);
    const all = () => forLanguages(toCourseJson(doc), ['en', 'ar', 'ur']);
    expect(letterIssues(all())).toEqual([]);

    // Each button's words are checked in the fonts of the language it chooses, then the others'
    // the package carries (ADR 0056): ڈ is Urdu's, drawn by Nastaliq on either button. ক is in
    // none of them, and on the English button the warning is English's alone, whichever
    // language the course is shown in.
    const json = toCourseJson(doc);
    const [slideId] = languageChoiceSlides(json);
    const layerId = course.baseLayerId(slideId ?? '');
    const button = (language: string) =>
      choiceButtons(json, slideId ?? '', layerId).find((each) => each.language === language)
        ?.address;
    const ur = button('ur');
    const en = button('en');
    if (!ur || !en) throw new Error('the sample has no Urdu or English button');
    for (const language of ['en', 'ar', 'ur']) course.setRichText(ur, language, words('اردو ڈ'));
    expect(letterIssues(all())).toEqual([]);
    for (const language of ['en', 'ar', 'ur']) course.setRichText(en, language, words('English ڈ'));
    expect(letterIssues(all())).toEqual([]);
    for (const language of ['en', 'ar', 'ur']) course.setRichText(en, language, words('English ক'));
    expect(letterIssues(all())).toEqual([
      { severity: 'warning', code: 'lettersNotShown', language: 'en', detail: 'Raleway|ক' },
    ]);
    for (const language of ['en', 'ar', 'ur']) course.setRichText(en, language, words('English'));

    // The slide's other text: a letter no offered font has is listed in each language.
    const title = json.slides
      .find((each) => each.id === slideId)
      ?.base.objects.find((object) => object.name === 'Title');
    if (!title) throw new Error('the sample has no title on its choice slide');
    const address = { slideId: slideId ?? '', layerId, objectId: title.id };
    course.setRichText(address, 'en', words('Choose your language ক'));
    expect(letterIssues(all())).toEqual([
      { severity: 'warning', code: 'lettersNotShown', language: 'en', detail: 'Raleway|ক' },
    ]);
  });

  it('asks an added language for no words on the buttons that choose a language', () => {
    // User, 23 Dec 2026 (ADR 0057): the English and Arabic buttons name their languages for
    // learners in every language, so adding Urdu creates no work on them.
    const doc = new Y.Doc();
    buildSampleCourse(doc);
    const course = new CourseDoc(doc);
    addLanguage(course, {
      tag: 'ur',
      name: 'Urdu',
      learnerName: 'اردو',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
      font: 'Noto Nastaliq Urdu',
    });
    const json = toCourseJson(doc);
    const [slideId] = languageChoiceSlides(json);
    const buttons = choiceButtons(json, slideId ?? '', course.baseLayerId(slideId ?? ''));
    const ids = new Set(buttons.map((each) => each.address.objectId));
    expect(buttons.map((each) => each.language).sort()).toEqual(['ar', 'en', 'ur']);
    const onButtons = (gaps: { objectId?: string; missing: string }[]) =>
      gaps.filter((gap) => gap.objectId && ids.has(gap.objectId));
    // In the editor, which compares every language, and in a package with all three.
    expect(onButtons(translationGaps(json, ['en', 'ar', 'ur']))).toEqual([]);
    const all = forLanguages(json, ['en', 'ar', 'ur']);
    expect(onButtons(translationGaps(all))).toEqual([]);
    expect(
      checkCourse(all).filter(
        (issue) =>
          issue.code === 'missingInOneLanguage' && issue.objectId && ids.has(issue.objectId),
      ),
    ).toEqual([]);
    // English and Arabic still ask each other for words, as before.
    const english = buttons.find((each) => each.language === 'en');
    if (!english) throw new Error('the sample has no English button');
    course.setRichText(english.address, 'ar', []);
    expect(onButtons(translationGaps(toCourseJson(doc), ['en', 'ar', 'ur']))).toEqual([
      expect.objectContaining({ missing: 'ar', objectId: english.address.objectId }),
    ]);
  });

  it('takes the letters a language’s font lacks from the fonts the package carries', () => {
    // User, 23 Dec 2026 (ADR 0056): an Arabic word on an English slide comes from the Arabic
    // course font, so only a package without Arabic, such as an English-only client copy, warns.
    const { course: doc, json, slideId, layerId, objectId } = course();
    doc.setRichText({ slideId, layerId, objectId }, 'en', words('Say مرحبا to the team.'));
    expect(letterIssues(forLanguages(json(), ['en', 'ar']))).toEqual([]);
    expect(letterIssues(forLanguages(json(), ['en', 'ur']))).toEqual([]);
    expect(letterIssues(forLanguages(json(), ['en']))).toEqual([
      { severity: 'warning', code: 'lettersNotShown', language: 'en', detail: 'Raleway|م ر ح ب ا' },
    ]);
    // And English words in Arabic text, in an Arabic-only copy, are drawn in Raleway's place by
    // Tajawal, which has Latin letters: no warning.
    doc.setRichText({ slideId, layerId, objectId }, 'ar', words('استخدم Password طويلة.'));
    expect(letterIssues(forLanguages(json(), ['ar']))).toEqual([]);
  });

  it('a course in English and Arabic in its own fonts has no letters missing', () => {
    const { json } = course();
    expect(letterIssues(forLanguages(json(), ['en', 'ar']))).toEqual([]);
  });
});
