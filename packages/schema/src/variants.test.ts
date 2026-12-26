import { forLanguages, ownValue, plainText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { type AudioRow, placeAudio } from './audio-import';
import { clipSegmentStarts } from './clips';
import { toCourseJson } from './export';
import { addLanguageChoiceSlide } from './templates';
import { courseBeforeDialects } from './test-courses';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Dialects (ADR 0053, 15 Dec 2026): a variant of a course language, with its own recordings,
// and its own text only where the author gives it. Synthetic words only.

const words = (text: string) => [
  { type: 'paragraph' as const, content: [{ type: 'text' as const, text }] },
];

function withEmirati() {
  const made = courseBeforeDialects();
  const id = made.course.addVariant({
    parent: 'ar',
    tag: 'ar-AE',
    name: 'Emirati Arabic',
    fileWord: 'EMI',
    learnerName: 'العربية الإماراتية',
  });
  const slideId = made.course.slideIds()[0] as string;
  return { ...made, id, slideId };
}

describe('dialects in the course file', () => {
  // ADR 0062 changed how one is added, not what the course file holds: courses with dialects
  // from 0.8.8 to 0.8.11 open as they were, and those versions open a course made now.
  it('are stored as they have been since 0.8.8', () => {
    const { doc } = withEmirati();
    const { settings } = toCourseJson(doc);
    expect(settings.variants).toEqual([
      { id: 'ar-ae', parent: 'ar', tag: 'ar-AE', name: 'Emirati Arabic', fileWord: 'EMI' },
    ]);
    expect(settings.languageNames).toEqual({ 'ar-ae': 'العربية الإماراتية' });
    expect(settings.addedLanguages).toBeUndefined();
  });

  it('are variants of English or Arabic, with a code that starts with their language', () => {
    const { course } = newTestCourse();
    expect(() =>
      course.addVariant({ parent: 'ar', tag: 'en-AE', name: 'Emirati', fileWord: 'EMI' }),
    ).toThrow('A language based on Arabic needs a code starting "ar-"');
    expect(() =>
      course.addVariant({ parent: 'ar', tag: 'Emirati', name: 'Emirati', fileWord: 'EMI' }),
    ).toThrow('Give a language code such as ar-AE');
    const id = course.addVariant({ parent: 'ar', tag: 'ar-AE', name: 'Emirati', fileWord: 'EMI' });
    expect(id).toBe('ar-ae');
    expect(() =>
      course.addVariant({ parent: 'ar', tag: 'AR-ae', name: 'Again', fileWord: 'X' }),
    ).toThrow('already has a language with the code');
    expect(course.variants()).toEqual([
      { id: 'ar-ae', parent: 'ar', tag: 'ar-AE', name: 'Emirati', fileWord: 'EMI' },
    ]);
  });

  it('keep a variant’s own text where it is given, and use the parent’s where it is emptied', () => {
    const { course, doc, id, slideId } = withEmirati();
    course.setSlideTitle(slideId, id, 'كلمات السر');
    const [segment] = course.segments(slideId);
    course.setSegmentText(segment?.id as string, id, words('استعمل كلمة سر طويلة.'));
    let json = toCourseJson(doc);
    expect(ownValue(json.slides[0]?.title, id)).toBe('كلمات السر');
    expect(ownValue(course.segments(slideId)[0]?.text, id)).toEqual(words('استعمل كلمة سر طويلة.'));
    course.setSlideTitle(slideId, id, '');
    course.setSegmentText(segment?.id as string, id, []);
    json = toCourseJson(doc);
    expect(id in (json.slides[0]?.title ?? {})).toBe(false);
    expect(ownValue(course.segments(slideId)[0]?.text, id)).toBeUndefined();
  });

  it('time a dialect’s recording by its own words where it has them, else the parent’s', () => {
    const { course, id, slideId } = withEmirati();
    const row: AudioRow = {
      path: 'C:\\A\\Slide 1 - EMI.wav',
      name: 'Slide 1 - EMI.wav',
      size: 1,
      modified: 1,
      slideId,
      layerId: null,
      language: id,
      label: '',
      order: 1,
      how: 'name',
      forScenarioVideo: false,
    };
    const placed = () => {
      for (const clip of course.clips(slideId).filter((each) => each.language === id)) {
        course.removeClip(clip.id);
      }
      placeAudio(course, [{ row, asset: 'emi.m4a', name: row.name, durationMs: 8000 }]);
      const clip = course.clips(slideId).find((each) => each.language === id);
      if (!clip) throw new Error('not placed');
      return clipSegmentStarts(clip, course.segments(slideId)).map((start) => start.atMs);
    };
    const asParent = placed();
    // A much longer first part in the dialect moves the second part's start later.
    const [first] = course.segments(slideId);
    course.setSegmentText(
      first?.id as string,
      id,
      words('استعمل دائماً كلمة سر طويلة جداً وصعبة التخمين ولا تكررها في أي موقع آخر.'),
    );
    expect(placed()[1]).toBeGreaterThan(asParent[1] as number);
  });

  it('remove a dialect with its words and recordings, in one undo step', () => {
    const { course, doc, id, slideId } = withEmirati();
    course.setSlideTitle(slideId, id, 'كلمات السر');
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.removeVariant(id);
    expect(course.variants()).toEqual([]);
    expect(JSON.stringify(toCourseJson(doc))).not.toContain('ar-ae');
    undo.undo();
    expect(course.variants()).toHaveLength(1);
  });
});

describe('publishing chosen languages', () => {
  it('leaves a course without dialects exactly as it is', () => {
    const { doc } = courseBeforeDialects();
    const json = toCourseJson(doc);
    expect(forLanguages(json, ['en', 'ar'])).toBe(json);
  });

  it('puts the chosen dialect in its parent’s place: its words, recordings, tag and name', () => {
    const { course, doc, id, slideId } = withEmirati();
    addLanguageChoiceSlide(course, null);
    course.setSlideTitle(slideId, id, 'كلمات السر');
    const json = toCourseJson(doc);
    // Its own recording on the slide; the parent's recordings there are left out.
    const base = json.slides.find((slide) => slide.id === slideId)?.base;
    const [first] = base?.audio ?? [];
    if (first) base?.audio?.push({ ...first, id: 'emi', language: id, asset: 'emi.m4a' });
    const out = forLanguages(json, ['en', id]);
    const slide = out.slides.find((each) => each.id === slideId);
    expect(slide?.title).toEqual({ en: 'Passwords', ar: 'كلمات السر' });
    expect(slide?.base.audio?.map((clip) => [clip.language, clip.asset])).toEqual([
      ['en', 'en.m4a'],
      ['ar', 'emi.m4a'],
    ]);
    // Where it has no words of its own, the parent's.
    const question = out.slides.find((each) => each.kind === 'question');
    expect(question?.title.ar).toBe(json.slides.find((each) => each.kind === 'question')?.title.ar);
    expect(out.settings.languageTags).toEqual({ ar: 'ar-AE' });
    expect(out.settings.labels.ar.languageName).toBe('العربية الإماراتية');
    const button = out.slides
      .flatMap((each) => each.base.objects)
      .find((object) => object.name === 'Arabic button');
    expect(button && 'content' in button ? plainText(button.content.en) : '').toBe(
      'العربية الإماراتية',
    );
    expect(JSON.stringify(out)).not.toContain('"ar-ae"');
    expect(out.settings.variants).toBeUndefined();
  });

  it('keeps the parent’s recording on a layer where the dialect has none', () => {
    const { doc, id } = withEmirati();
    const out = forLanguages(toCourseJson(doc), ['en', id]);
    expect(out.slides[0]?.base.audio?.filter((clip) => clip.language === 'ar')).toHaveLength(2);
  });

  it('can publish one language only, or the dialect only', () => {
    const { doc, id } = withEmirati();
    const json = toCourseJson(doc);
    expect(forLanguages(json, ['en']).settings.languages).toBe('en');
    const emirati = forLanguages(json, [id]);
    expect(emirati.settings.languages).toBe('ar');
    expect(emirati.slides[0]?.base.audio?.every((clip) => clip.language === 'ar')).toBe(true);
  });
});
