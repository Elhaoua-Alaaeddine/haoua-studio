import {
  type Course,
  forLanguages,
  languageView,
  ownValue,
  type RichText,
  type TextObject,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { segmentText } from './clips';
import { toCourseJson } from './export';
import { addLanguage, choiceButtons, removeLanguage } from './language-buttons';
import type { Segment } from './script';
import { addLanguageChoiceSlide } from './templates';
import { courseWithAddedLanguage } from './test-courses';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Added languages (ADR 0053, 22 Dec 2026): any language beyond English and Arabic, with its own
// words and recordings, never another language's. Synthetic words only.

const words = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

const URDU = {
  tag: 'ur',
  name: 'Urdu',
  direction: 'rtl' as const,
  digits: 'arabext',
  fileWord: 'URD',
  labels: 'en' as const,
  learnerName: 'اردو',
};

function course() {
  const made = newTestCourse();
  const choice = addLanguageChoiceSlide(made.course, null);
  const slideId = made.course.addSlide({ title: { en: 'Passwords', ar: 'كلمات المرور' } });
  const layerId = made.course.baseLayerId(slideId);
  const objectId = made.course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Text 1',
    rect: { x: 100, y: 100, width: 600, height: 120, rotation: 0 },
    content: { en: words('Use a long password.'), ar: words('استخدم كلمة مرور طويلة.') },
  });
  return { ...made, choice, slideId, layerId, objectId };
}

const textOf = (json: Course, slideId: string, objectId: string, language: string) => {
  const object = json.slides
    .find((slide) => slide.id === slideId)
    ?.base.objects.find((each) => each.id === objectId) as TextObject | undefined;
  return JSON.stringify(
    (object?.content as Record<string, RichText> | undefined)?.[language] ?? null,
  );
};

describe('added languages in the course file', () => {
  it('are kept in the settings, with the name learners see', () => {
    const { course: doc, doc: y } = course();
    expect(addLanguage(doc, URDU)).toBe('ur');
    const json = toCourseJson(y);
    expect(json.settings.addedLanguages).toEqual([
      {
        id: 'ur',
        tag: 'ur',
        name: 'Urdu',
        direction: 'rtl',
        digits: 'arabext',
        fileWord: 'URD',
        labels: 'en',
      },
    ]);
    expect(json.settings.languageNames).toEqual({ ur: 'اردو' });
  });

  it('refuses a code that is not one, English or Arabic, or one already taken', () => {
    const { course: doc } = course();
    expect(() => addLanguage(doc, { ...URDU, tag: 'Urdu language' })).toThrow(
      'Give a language code such as ur',
    );
    expect(() => addLanguage(doc, { ...URDU, tag: 'ar-SA' })).toThrow(
      'Choose what it’s based on: English or Arabic.',
    );
    expect(() => addLanguage(doc, { ...URDU, name: ' ' })).toThrow('Give the language a name');
    addLanguage(doc, URDU);
    expect(() => addLanguage(doc, { ...URDU, tag: 'UR' })).toThrow('already has a language');
  });

  it('have their own words only where the author gave them', () => {
    const { course: doc, doc: y, slideId, layerId, objectId } = course();
    addLanguage(doc, URDU);
    doc.setRichText({ slideId, layerId, objectId }, 'ur', words('لمبا پاس ورڈ استعمال کریں۔'));
    doc.setSlideTitle(slideId, 'ur', 'پاس ورڈ');
    const json = toCourseJson(y);
    expect(textOf(json, slideId, objectId, 'ur')).toContain('لمبا پاس ورڈ');
    expect(ownValue(json.slides.find((each) => each.id === slideId)?.title, 'ur')).toBe('پاس ورڈ');
  });

  it("can have others based on them, whose code starts with the language's", () => {
    const { course: doc } = course();
    addLanguage(doc, URDU);
    expect(() =>
      doc.addVariant({ parent: 'ur', tag: 'hi-IN', name: 'Indian Urdu', fileWord: 'URI' }),
    ).toThrow('A language based on Urdu needs a code starting "ur-"');
    expect(
      doc.addVariant({ parent: 'ur', tag: 'ur-IN', name: 'Indian Urdu', fileWord: 'URI' }),
    ).toBe('ur-in');
    expect(doc.variants()[0]?.parent).toBe('ur');
  });
});

describe('the language choice slide', () => {
  it('gets a button for an added language, in the looks of the others, choosing it', () => {
    const { course: doc, doc: y, choice } = course();
    addLanguage(doc, URDU);
    const json = toCourseJson(y);
    const buttons = choiceButtons(json, choice, doc.baseLayerId(choice));
    expect(buttons.map((button) => button.language)).toEqual(['en', 'ar', 'ur']);
    const slide = json.slides.find((each) => each.id === choice);
    const urdu = slide?.base.objects.find((each) => each.id === buttons[2]?.address.objectId);
    const english = slide?.base.objects.find((each) => each.id === buttons[0]?.address.objectId);
    expect(urdu?.type).toBe('button');
    if (urdu?.type !== 'button' || english?.type !== 'button') return;
    expect(urdu.style).toEqual(english.style);
    expect(urdu.geometry.base.width).toBe(english.geometry.base.width);
    for (const language of ['en', 'ar', 'ur']) {
      expect(JSON.stringify((urdu.content as Record<string, RichText>)[language])).toContain(
        'اردو',
      );
    }
    const trigger = slide?.base.triggers.find(
      (each) =>
        each.event.type === 'click' &&
        each.event.target.kind === 'object' &&
        each.event.target.objectId === urdu.id,
    );
    expect(trigger?.actions).toEqual([
      { type: 'changeLanguage', language: 'ur' },
      { type: 'jumpToSlide', target: { kind: 'next' } },
    ]);
  });

  it('spaces the buttons in one centred row, then wraps onto a second instead of shrinking', () => {
    const { course: doc, doc: y, choice } = course();
    addLanguage(doc, URDU);
    let rects = choiceButtons(toCourseJson(y), choice, doc.baseLayerId(choice)).map(
      (button) => button.rect,
    );
    expect(rects.map((rect) => [rect.x, rect.y])).toEqual([
      [240, 400],
      [520, 400],
      [800, 400],
    ]);
    for (const [tag, name] of [
      ['hi', 'Hindi'],
      ['fr', 'French'],
      ['tl', 'Tagalog'],
    ] as const) {
      addLanguage(doc, { ...URDU, tag, name, learnerName: name, direction: 'ltr', digits: 'latn' });
    }
    rects = choiceButtons(toCourseJson(y), choice, doc.baseLayerId(choice)).map(
      (button) => button.rect,
    );
    // Four fit in a row at 240 px with 40 px between them; the sixth starts a second row.
    expect(rects.map((rect) => rect.width)).toEqual([240, 240, 240, 240, 240, 240]);
    expect(rects.map((rect) => rect.y)).toEqual([400, 400, 400, 400, 496, 496]);
    expect(rects.slice(4).map((rect) => rect.x)).toEqual([380, 660]);
  });

  it('loses the button, its trigger and the language with it, in one undo step', () => {
    const { course: doc, doc: y, choice, slideId, layerId, objectId } = course();
    addLanguage(doc, URDU);
    doc.setRichText({ slideId, layerId, objectId }, 'ur', words('لمبا پاس ورڈ'));
    doc.addClip({
      slideId,
      layerId,
      language: 'ur',
      asset: 'ur.m4a',
      name: 'Slide 1 URD.m4a',
      startMs: 0,
      durationMs: 2000,
      codes: [],
      marks: null,
    });
    const before = toCourseJson(y);
    const undo = createUndoManager(y);
    removeLanguage(doc, 'ur');
    const json = toCourseJson(y);
    expect(json.settings.addedLanguages).toBeUndefined();
    expect(json.settings.languageNames).toBeUndefined();
    expect(textOf(json, slideId, objectId, 'ur')).toBe('null');
    expect(doc.clips(slideId).some((clip) => clip.language === 'ur')).toBe(false);
    const buttons = choiceButtons(json, choice, doc.baseLayerId(choice));
    expect(buttons.map((button) => [button.language, button.rect.x])).toEqual([
      ['en', 380],
      ['ar', 660],
    ]);
    undo.undo();
    expect(toCourseJson(y)).toEqual(before);
  });

  it('never touches objects\' ids for a language whose code is "id" (Indonesian)', () => {
    const { course: doc, doc: y, slideId, objectId } = course();
    addLanguage(doc, { ...URDU, tag: 'id', name: 'Indonesian', direction: 'ltr', digits: 'latn' });
    const added = toCourseJson(y);
    const plainPackage = forLanguages(added, ['en', 'ar']);
    expect(plainPackage.slides.find((s) => s.id === slideId)?.base.objects[0]?.id).toBe(objectId);
    removeLanguage(doc, 'id');
    const json = toCourseJson(y);
    expect(json.slides.find((s) => s.id === slideId)?.base.objects[0]?.id).toBe(objectId);
  });
});

describe('packages with added languages', () => {
  function withUrdu() {
    const made = course();
    addLanguage(made.course, URDU);
    const address = { slideId: made.slideId, layerId: made.layerId, objectId: made.objectId };
    made.course.setRichText(address, 'ur', words('لمبا پاس ورڈ'));
    made.course.addClip({
      slideId: made.slideId,
      layerId: made.layerId,
      language: 'ur',
      asset: 'ur.m4a',
      name: 'Slide 1 URD.m4a',
      startMs: 0,
      durationMs: 2000,
      codes: [],
      marks: null,
    });
    return made;
  }

  it('offer every language chosen, each under its own id, listed for the player', () => {
    const { doc, slideId, objectId } = withUrdu();
    const json = forLanguages(toCourseJson(doc), ['en', 'ar', 'ur']);
    expect(json.settings.packageLanguages).toEqual([
      expect.objectContaining({ id: 'en', tag: 'en', slot: 'en', labels: 'en', name: 'English' }),
      expect.objectContaining({ id: 'ar', tag: 'ar', slot: 'ar', labels: 'ar', name: 'العربية' }),
      {
        id: 'ur',
        tag: 'ur',
        name: 'اردو',
        slot: 'ar',
        direction: 'rtl',
        digits: 'arabext',
        labels: 'en',
        font: 'Tajawal',
      },
    ]);
    expect(json.settings.addedLanguages).toBeUndefined();
    expect(textOf(json, slideId, objectId, 'ur')).toContain('لمبا پاس ورڈ');
    const audio = json.slides.find((s) => s.id === slideId)?.base.audio ?? [];
    expect(audio.map((clip) => clip.language)).toEqual(['ur']);
  });

  it('play an added language in its layout, with its own words and recordings only', () => {
    const { doc, slideId, objectId } = withUrdu();
    const json = forLanguages(toCourseJson(doc), ['en', 'ar', 'ur']);
    const view = languageView(json, 'ur');
    expect(textOf(view, slideId, objectId, 'ar')).toContain('لمبا پاس ورڈ');
    expect(view.settings.labelLanguage).toEqual({ ar: 'en' });
    expect(view.settings.digits).toEqual({ ar: 'arabext' });
    expect(view.settings.languageTags).toEqual({ ar: 'ur' });
    // The slide's title has no Urdu: it is empty, never the Arabic.
    expect(view.slides.find((s) => s.id === slideId)?.title.ar).toBe('');
    expect(view.slides.find((s) => s.id === slideId)?.base.audio?.map((c) => c.language)).toEqual([
      'ar',
    ]);
  });

  it('without the added language are exactly as without it, its button gone', () => {
    const { doc, choice } = withUrdu();
    const json = forLanguages(toCourseJson(doc), ['en', 'ar']);
    expect(JSON.stringify(json)).not.toContain('"ur"');
    expect(json.settings.packageLanguages).toBeUndefined();
    const buttons = choiceButtons(json, choice, json.slides[0]?.base.id ?? '');
    expect(buttons.map((button) => [button.language, button.rect.x])).toEqual([
      ['en', 380],
      ['ar', 660],
    ]);
  });

  it("put a dialect of an added language in its language's place", () => {
    const { course: doc, doc: y, slideId, layerId, objectId } = withUrdu();
    const id = doc.addVariant({ parent: 'ur', tag: 'ur-IN', name: 'Indian Urdu', fileWord: 'URI' });
    doc.setRichText({ slideId, layerId, objectId }, id, words('ہندوستانی الفاظ'));
    const json = forLanguages(toCourseJson(y), ['en', 'ur-in']);
    expect(textOf(json, slideId, objectId, 'ur')).toContain('ہندوستانی الفاظ');
    expect(json.settings.packageLanguages?.map((each) => [each.id, each.tag])).toEqual([
      ['en', 'en'],
      ['ur', 'ur-IN'],
    ]);
    expect(JSON.stringify(json)).not.toContain('ur-in');
  });

  it("use an added language's font file and its own text size", () => {
    const { course: doc, doc: y, slideId, layerId, objectId } = withUrdu();
    doc.setFontFile('ur', 'abc123.woff2');
    doc.setTextSizeIn({ slideId, layerId, objectId }, 'ur', 18);
    const json = forLanguages(toCourseJson(y), ['en', 'ur']);
    expect(json.settings.fontFiles).toEqual({ ur: { asset: 'abc123.woff2', family: 'Haoua ur' } });
    expect(json.settings.packageLanguages?.[1]?.font).toBe('Haoua ur');
    const view = languageView(json, 'ur');
    const object = view.slides.find((s) => s.id === slideId)?.base.objects[0] as TextObject;
    expect(object.style.text.size).toBe(18);
    expect(object.style.text.sizes).toBeUndefined();
    const english = forLanguages(toCourseJson(y), ['en', 'ar']);
    const plainObject = english.slides.find((s) => s.id === slideId)?.base.objects[0] as TextObject;
    expect(plainObject.style.text.sizes).toBeUndefined();
    expect(english.settings.fontFiles).toBeUndefined();
  });

  it("ship a language's font file only in packages with that language", () => {
    const { course: doc, doc: y } = withUrdu();
    const key = `${'a'.repeat(64)}.ttf`;
    doc.registerAsset({
      key,
      sha256: 'a'.repeat(64),
      ext: 'ttf',
      mime: 'font/ttf',
      bytes: 4,
      name: 'Urdu.ttf',
    });
    doc.setFontFile('ur', key);
    const all = toCourseJson(y);
    expect(all.assets.map((asset) => asset.key)).toEqual([key]);
    expect(forLanguages(all, ['ar', 'ur']).assets.map((asset) => asset.key)).toEqual([key]);
    expect(forLanguages(all, ['en', 'ar']).assets).toEqual([]);
  });

  it('read a script part in an added language as its own words only', () => {
    const segment = {
      text: { en: words('Hello'), ar: words('مرحبا'), ur: words('سلام') },
    } as unknown as Segment;
    expect(JSON.stringify(segmentText(segment, 'ur'))).toContain('سلام');
    expect(segmentText(segment, 'hi')).toEqual([]);
    // A dialect of Arabic still reads Arabic's words until it has its own.
    expect(JSON.stringify(segmentText(segment, 'ar-ae'))).toContain('مرحبا');
  });
});

describe('the course the older-version test gives the last release', () => {
  it('has Urdu, Chinese and a dialect of Urdu, with words, a recording, a font file and a size', () => {
    const made = courseWithAddedLanguage('a.m4a', 'u.m4a', 'f.ttf');
    const settings = made.course.settings;
    expect(settings.addedLanguages?.map((each) => each.id)).toEqual(['ur', 'zh-hans']);
    expect(settings.variants?.map((each) => [each.id, each.parent])).toEqual([['ur-in', 'ur']]);
    expect(settings.fontFiles?.ur?.asset).toBe('f.ttf');
    expect((made.course.title as unknown as Record<string, string>).ur).toBe('صاف میز');
    const slide = made.course.slides.find((each) => each.id === made.slideId);
    expect(slide?.base.audio?.map((clip) => clip.language).sort()).toEqual(['ar', 'ur']);
    const box = slide?.base.objects[0] as TextObject | undefined;
    expect(box?.style.text.sizes).toEqual({ ur: 30 });
  });
});
