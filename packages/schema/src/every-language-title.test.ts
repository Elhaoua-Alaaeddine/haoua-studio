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
import { sequentialIds } from './ids';
import { addLanguage, languageChoiceSlides } from './language-buttons';
import { letterIssues } from './letters';
import { MIN_TITLE_SIZE } from './outline/build';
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

// Six languages on the language choice slide (user, 24 Dec 2026): English, Arabic, Urdu, Hindi,
// French and Chinese. The title grows upward for each; when six lines can't fit above its bottom
// edge, they shrink evenly, and nothing reaches the buttons or goes off the slide.

const MORE_LANGUAGES = [
  URDU,
  {
    tag: 'hi',
    name: 'Hindi',
    learnerName: 'हिन्दी',
    direction: 'ltr' as const,
    digits: 'deva',
    fileWord: 'HIN',
    labels: 'en' as const,
    font: 'Noto Sans Devanagari',
  },
  {
    tag: 'fr',
    name: 'French',
    learnerName: 'Français',
    direction: 'ltr' as const,
    digits: 'latn',
    fileWord: 'FRE',
    labels: 'en' as const,
  },
  {
    tag: 'zh-Hans',
    name: 'Chinese (Simplified)',
    learnerName: '简体中文',
    direction: 'ltr' as const,
    digits: 'latn',
    fileWord: 'CHI',
    labels: 'en' as const,
  },
];

const TITLE_LINES: Record<string, string> = {
  ur: 'اپنی زبان منتخب کریں',
  hi: 'अपनी भाषा चुनें',
  fr: 'Choisissez votre langue',
  'zh-hans': '选择您的语言',
};

const SIX_LANGUAGES = ['en', 'ar', 'ur', 'hi', 'fr', 'zh-hans'];

/** The sample course with Urdu, Hindi, French and Chinese added, each title line typed. */
function sixLanguages() {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-15T00:00:00.000Z' });
  const course = new CourseDoc(doc, { newId: sequentialIds('l') });
  const json = () => toCourseJson(doc);
  const slideId = languageChoiceSlides(json())[0] ?? '';
  const layerId = course.baseLayerId(slideId);
  const object = (name: string, from = json()) =>
    from.slides
      .find((each) => each.id === slideId)
      ?.base.objects.find((each) => each.name === name);
  const before = object('Title');
  for (const language of MORE_LANGUAGES) addLanguage(course, language);
  const address = { slideId, layerId, objectId: before?.id ?? '' };
  for (const [id, text] of Object.entries(TITLE_LINES)) {
    course.setRichText(address, id, [
      {
        type: 'paragraph',
        align: 'center',
        dir: 'auto',
        content: [{ type: 'text', text, marks: { bold: true } }],
      },
    ]);
  }
  course.setPublishLanguages(SIX_LANGUAGES);
  return { doc, course, json, slideId, before, object };
}

describe('six languages on the language choice slide', () => {
  it('shrinks the title’s lines evenly to fit above its bottom edge, clear of the buttons', () => {
    const { json, slideId, before, object } = sixLanguages();
    const course = json();
    const slide = course.slides.find((each) => each.id === slideId) as Slide;
    const title = object('Title', course) as TextObject;
    const was = before as TextObject;
    // It grew upward to the slide's top: its bottom stays, so the buttons stay clear.
    const wasBottom = was.geometry.base.y + was.geometry.base.height;
    expect(title.geometry.base.y).toBeGreaterThanOrEqual(0);
    expect(title.geometry.base.y + title.geometry.base.height).toBe(wasBottom);
    // Six lines at 44 px need about 390 px; there are 340: smaller, but never below a title's least.
    expect(title.style.text.size).toBeLessThan(was.style.text.size);
    expect(title.style.text.size).toBeGreaterThanOrEqual(MIN_TITLE_SIZE);
    // Six buttons, in rows, every one on the slide and below the title, in both layouts.
    const buttons = slide.base.objects.filter((each) => each.type === 'button');
    expect(buttons).toHaveLength(6);
    for (const layout of ['en', 'ar'] as const) {
      const rect = (each: (typeof slide.base.objects)[number]) => ({
        ...each.geometry.base,
        ...each.geometry[layout],
      });
      for (const each of slide.base.objects) {
        const { x, y, width, height } = rect(each);
        expect(x, each.name).toBeGreaterThanOrEqual(0);
        expect(y, each.name).toBeGreaterThanOrEqual(0);
        expect(x + width, each.name).toBeLessThanOrEqual(1280);
        expect(y + height, each.name).toBeLessThanOrEqual(720);
      }
      const top = Math.min(...buttons.map((each) => rect(each).y));
      expect(rect(title).y + rect(title).height).toBeLessThanOrEqual(top);
    }
    // Each language's line, in every view.
    const typed = forLanguages(course, SIX_LANGUAGES);
    for (const id of SIX_LANGUAGES) {
      expect(shown(typed, slideId, id).map(([language]) => language)).toEqual(SIX_LANGUAGES);
    }
  });

  it('never shrinks a title below a title’s least size; Publish then says it doesn’t fit', () => {
    const { course, json, slideId, object } = sixLanguages();
    const title = object('Title') as TextObject;
    const address = { slideId, layerId: course.baseLayerId(slideId), objectId: title.id };
    // Each language with four lines can't fit at any size a title may have.
    for (const id of SIX_LANGUAGES) {
      const text =
        id === 'en' || id === 'ar' ? plainText(title.content[id]) : (TITLE_LINES[id] ?? '');
      course.setRichText(
        address,
        id,
        [...Array(4)].flatMap(() => line(text)),
      );
    }
    addLanguage(course, {
      tag: 'de',
      name: 'German',
      learnerName: 'Deutsch',
      direction: 'ltr',
      digits: 'latn',
      fileWord: 'GER',
      labels: 'en',
    });
    const after = object('Title', json()) as TextObject;
    expect(after.style.text.size).toBe(MIN_TITLE_SIZE);
    expect(after.geometry.base.y).toBe(0);
  });

  it('is the course the player tests show (`six-languages-course.json`)', async () => {
    const { json } = sixLanguages();
    await expect(
      `${JSON.stringify(forLanguages(json(), SIX_LANGUAGES), null, 2)}\n`,
    ).toMatchFileSnapshot('./__golden__/six-languages-course.json');
  });
});
