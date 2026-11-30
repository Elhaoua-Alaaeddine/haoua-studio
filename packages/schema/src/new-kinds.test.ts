import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addQuestionSlide } from './templates';
import { newTestCourse } from './test-utils';

// The new kinds of question in the document (Phase 5, stage 5C, ADR 0041).

describe('the new kinds of question', () => {
  it('start with items and places, and keep pairs tidy when either goes', () => {
    const { course, doc } = newTestCourse();
    const slideId = addQuestionSlide(course, null, 'dragDrop');
    const items = course.choiceIds(slideId);
    const places = course.targetIds(slideId);
    expect(items).toHaveLength(3);
    expect(places).toHaveLength(2);
    course.updateQuestion(slideId, {
      pairs: {
        [items[0] as string]: places[0] as string,
        [items[1] as string]: places[1] as string,
      },
    });
    course.removeTarget(slideId, places[1] as string);
    course.removeChoice(slideId, items[0] as string);
    const question = toCourseJson(doc).slides[0]?.question;
    expect(question?.type).toBe('dragDrop');
    expect(question?.targets?.map((t) => t.reportingId)).toEqual(['Q01_1']);
    expect(question?.pairs).toEqual({});
  });

  it('export each kind’s right answer, and the check asks for one', () => {
    const { course, doc } = newTestCourse();
    const typed = addQuestionSlide(course, null, 'textEntry');
    const number = addQuestionSlide(course, typed, 'numeric');
    const order = addQuestionSlide(course, number, 'sequence');
    const matching = addQuestionSlide(course, order, 'matching');
    course.updateQuestion(number, { numeric: { from: 3, to: 5 } });
    const json = toCourseJson(doc);
    const byId = (id: string) => json.slides.find((s) => s.id === id)?.question;
    expect(byId(typed)).toMatchObject({ answers: { en: [], ar: [] }, exact: false });
    expect(byId(number)?.numeric).toEqual({ from: 3, to: 5 });
    expect(byId(order)?.shuffle).toBe(true);
    expect(byId(matching)?.matchBy).toBe('drag');
    const missing = checkCourse(json)
      .filter((issue) => issue.code === 'noRightAnswer')
      .map((issue) => issue.slideId);
    // Text entry has no answer yet, matching no pairs; numeric and sequence have theirs.
    expect(missing).toEqual([typed, matching]);
  });

  it('let the translation table and find write a place’s text as a choice’s', () => {
    const { course, doc } = newTestCourse();
    const slideId = addQuestionSlide(course, null, 'matching');
    const target = course.targetIds(slideId)[0] as string;
    course.setChoiceText(slideId, target, 'ar', 'إبلاغ');
    expect(toCourseJson(doc).slides[0]?.question?.targets?.[0]?.text.ar).toBe('إبلاغ');
  });
});

describe('pictures on drag and drop items (30 Nov)', () => {
  it('export with the question, the picture’s file in the package', () => {
    const { course, doc } = newTestCourse();
    course.registerAsset({
      key: 'pic.png',
      name: 'pic.png',
      mime: 'image/png',
      bytes: 10,
    } as never);
    const slideId = addQuestionSlide(course, null, 'dragDrop');
    const [item] = course.choiceIds(slideId);
    const [place] = course.targetIds(slideId);
    course.setChoicePicture(slideId, item as string, { kind: 'image', media: { base: 'pic.png' } });
    course.setChoicePicture(slideId, place as string, {
      kind: 'icon',
      glyph: { name: 'lock', weight: 'regular', drawing: { viewBox: [0, 0, 1, 1], nodes: [] } },
    });
    const json = toCourseJson(doc);
    expect(json.slides[0]?.question?.choices[0]?.picture).toEqual({
      kind: 'image',
      media: { base: 'pic.png' },
    });
    expect(json.slides[0]?.question?.targets?.[0]?.picture?.kind).toBe('icon');
    expect(json.assets.map((asset) => asset.key)).toContain('pic.png');
    course.setChoicePicture(slideId, item as string, null);
    expect(toCourseJson(doc).slides[0]?.question?.choices[0]?.picture).toBeUndefined();
  });
});
