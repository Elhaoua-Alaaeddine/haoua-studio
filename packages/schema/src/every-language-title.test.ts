import {
  type Course,
  forLanguages,
  languageLines,
  languageView,
  plainText,
  type RichText,
  type Slide,
  type TextObject,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { checkCourse } from './check';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addLanguage, languageChoiceSlides } from './language-buttons';
import { letterIssues } from './letters';
import { buildSampleCourse } from './sample';
import { addLanguageChoiceSlide } from './templates';
import { newTestCourse } from './test-utils';
import { translationGaps } from './translation';
import { translationRows } from './translation-table';

// The language choice slide's title in every language (user, 23 Dec 2026, ADR 0059): learners
// read it before they choose, so it shows a line from each language in the package, each in its
// own fonts, the same in every view. Synthetic words only.

const URDU = {
  tag: 'ur',
  name: 'Urdu',
  learnerName: 'اردو',
  direction: 'rtl' as const,
  digits: 'arabext',
  fileWord: 'URD',
  labels: 'en' as const,
  font: 'Noto Nastaliq Urdu',
};

const line = (text: string): RichText => [
  { type: 'paragraph', align: 'center', content: [{ type: 'text', text }] },
];

/** The sample course, whose title predates ADR 0059: both lines in English and in Arabic. */
function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc);
  const course = new CourseDoc(doc);
  const json = () => toCourseJson(doc);
  const slideId = languageChoiceSlides(json())[0] ?? '';
  const layerId = course.baseLayerId(slideId);
  const title = () => {
    const slide = json().slides.find((each) => each.id === slideId) as Slide;
    return slide.base.objects.find((object) => object.name === 'Title') as TextObject;
  };
  const objectId = title().id;
  return { doc, course, json, slideId, address: { slideId, layerId, objectId }, title };
}

/** The title's lines as a package draws them, in a language's view: language and words. */
function shown(course: Course, slideId: string, id?: string) {
  const view = id ? languageView(course, id) : course;
  const slide = view.slides.find((each) => each.id === slideId) as Slide;
  const [lines = []] = languageLines(view, slide).values();
  return lines.map((each) => [each.id, plainText(each.content)]);
}

describe('the language choice slide’s title in every language (ADR 0059)', () => {
  it('starts with a line in each language, shown in every language', () => {
    const { doc, course } = newTestCourse();
    const slideId = addLanguageChoiceSlide(course, null);
    const json = toCourseJson(doc);
    const title = json.slides[0]?.base.objects.find((object) => object.name === 'Title');
    expect(title?.type === 'text' && title.everyLanguage).toBe(true);
    expect(title?.type === 'text' && [title.content.en, title.content.ar].map(plainText)).toEqual([
      'Choose your language',
      'اختر لغتك',
    ]);
    // English and Arabic see the same two lines as before, each in its own fonts first.
    for (const id of ['en', 'ar']) {
      const view = languageView(json, id);
      const slide = view.slides[0] as Slide;
      const [lines = []] = languageLines(view, slide).values();
      expect(lines.map((each) => [each.tag, each.dir, plainText(each.content)])).toEqual([
        ['en', 'ltr', 'Choose your language'],
        ['ar', 'rtl', 'اختر لغتك'],
      ]);
      expect(lines.map((each) => each.font.split(',')[0])).toEqual(['Raleway', 'Tajawal']);
    }
    expect(shown(json, slideId)).toHaveLength(2);
  });

  it('gives a title made before it a line per language when a language is added', () => {
    const { course, json, title } = sample();
    const before = title();
    expect(before.everyLanguage).toBeUndefined();
    expect(before.content.en).toEqual(before.content.ar);
    // A text in one script per language stays as it is.
    const slideId = json().slides[0]?.id ?? '';
    const note = course.addObject(slideId, course.baseLayerId(slideId), {
      type: 'text',
      name: 'Note',
      rect: { x: 0, y: 0, width: 100, height: 40, rotation: 0 },
      content: { en: line('Pick one'), ar: line('اختر واحدة') },
    });
    addLanguage(course, URDU);
    const after = title();
    expect(after.everyLanguage).toBe(true);
    expect([after.content.en, after.content.ar].map(plainText)).toEqual([
      'Choose your language',
      'اختر لغتك',
    ]);
    // Grown upward to hold a line per language, Urdu's in Nastaliq's taller lines, so the
    // buttons below stay clear: 44 px text, lines of 1.4, 1.4 and 2.4.
    const { y, height } = after.geometry.base;
    expect(y + height).toBe(before.geometry.base.y + before.geometry.base.height);
    expect(height).toBeGreaterThanOrEqual(Math.ceil(44 * (1.4 + 1.4 + 2.4)));
    expect(before.geometry.base.height).toBeLessThan(44 * (1.4 + 1.4 + 2.4));
    // Its looks kept: centred and bold, as it was.
    expect(after.content.en).toEqual([before.content.en[0]]);
    const kept = json().slides[0]?.base.objects.find((object) => object.id === note);
    expect(kept?.type === 'text' && kept.everyLanguage).toBeFalsy();
  });

  it('asks once for the added language’s line, and shows the others until it is typed', () => {
    const { course, json, slideId, address } = sample();
    addLanguage(course, URDU);
    const onSlide = <T extends { slideId?: string }>(gaps: T[]) =>
      gaps.filter((gap) => gap.slideId === slideId);
    // The editor's slide list and stage: one gap, the title's Urdu line; none for the slide's
    // own title, which that line names.
    expect(
      onSlide(translationGaps(json(), ['en', 'ar', 'ur'])).map((gap) => [
        'objectId' in gap ? gap.objectId : null,
        gap.missing,
      ]),
    ).toEqual([[address.objectId, 'ur']]);
    // Publish's check lists it once.
    const all = forLanguages(json(), ['en', 'ar', 'ur']);
    expect(
      checkCourse(all).filter(
        (issue) =>
          issue.code === 'missingInOneLanguage' &&
          issue.language === 'ur' &&
          issue.slideId === slideId,
      ),
    ).toHaveLength(1);
    // Until then every view shows English's and Arabic's lines, Urdu's too.
    for (const id of ['en', 'ar', 'ur']) {
      expect(shown(all, slideId, id)).toEqual([
        ['en', 'Choose your language'],
        ['ar', 'اختر لغتك'],
      ]);
    }
    // Translations: the slide's own title in Urdu isn't missing; the title's line names it.
    const titleRow = translationRows(json()).find((row) => row.key === `slideTitle:${slideId}`);
    expect(titleRow?.lines).toEqual({ en: 'Choose your language', ar: 'اختر لغتك' });

    course.setRichText(address, 'ur', line('اپنی زبان منتخب کریں'));
    expect(onSlide(translationGaps(json(), ['en', 'ar', 'ur']))).toEqual([]);
    const typed = forLanguages(json(), ['en', 'ar', 'ur']);
    for (const id of ['en', 'ar', 'ur']) {
      expect(shown(typed, slideId, id)).toEqual([
        ['en', 'Choose your language'],
        ['ar', 'اختر لغتك'],
        ['ur', 'اپنی زبان منتخب کریں'],
      ]);
    }
    // In Urdu, the slide is named by its line, in the player's menu too.
    expect(languageView(typed, 'ur').slides[0]?.title.ar).toBe('اپنی زبان منتخب کریں');
    // A client copy shows only its languages' lines.
    const copy = forLanguages(json(), ['en', 'ur']);
    expect(shown(copy, slideId, 'en')).toEqual([
      ['en', 'Choose your language'],
      ['ur', 'اپنی زبان منتخب کریں'],
    ]);
  });

  it('checks each line’s letters in its own language’s fonts', () => {
    const { course, json, address } = sample();
    addLanguage(course, URDU);
    course.setRichText(address, 'ur', line('اپنی زبان'));
    expect(letterIssues(forLanguages(json(), ['en', 'ar', 'ur']))).toEqual([]);
    // A letter no font in the package has, on the Urdu line, is listed under Urdu only.
    course.setRichText(address, 'ur', line('اپنی ক'));
    expect(letterIssues(forLanguages(json(), ['en', 'ar', 'ur']))).toEqual([
      expect.objectContaining({ code: 'lettersNotShown', language: 'ur' }),
    ]);
  });
});
