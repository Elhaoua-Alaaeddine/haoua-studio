import type { Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addQuestionSlide, addResultSlide } from './templates';
import { newTestCourse } from './test-utils';

// Stage V (ADR 0026): multiple response, graded slides and result slides' questions.

function slideOf(doc: Parameters<typeof toCourseJson>[0], id: string): Slide {
  const slide = toCourseJson(doc).slides.find((candidate) => candidate.id === id);
  if (!slide) throw new Error('slide missing');
  return slide;
}

describe('multiple response', () => {
  it('has four choices and starts with no right answers', () => {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'multipleResponse');
    const question = slideOf(doc, id).question;
    expect(question?.type).toBe('multipleResponse');
    expect(question?.choices).toHaveLength(4);
    expect(question?.correctChoiceIds).toEqual([]);
    const issues = checkCourse(toCourseJson(doc)).filter((i) => i.slideId === id);
    expect(issues.map((i) => i.code)).toContain('noRightAnswer');
  });

  it('switches with multiple choice, keeping the right answer that fits', () => {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'multipleChoice');
    const [a, b] = slideOf(doc, id).question?.choices.map((choice) => choice.id) ?? [];
    course.updateQuestion(id, { correctChoiceId: b ?? null });
    course.setQuestionType(id, 'multipleResponse');
    expect(slideOf(doc, id).question?.correctChoiceIds).toEqual([b]);
    course.updateQuestion(id, { correctChoiceIds: [a ?? '', b ?? ''] });
    course.setQuestionType(id, 'multipleChoice');
    const question = slideOf(doc, id).question;
    expect(question?.type).toBe('multipleChoice');
    expect(question?.correctChoiceId).toBe(a);
    expect(question?.correctChoiceIds).toBeUndefined();
  });

  it('drops a deleted choice from the right answers', () => {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'multipleResponse');
    const [a, b] = slideOf(doc, id).question?.choices.map((choice) => choice.id) ?? [];
    course.updateQuestion(id, { correctChoiceIds: [a ?? '', b ?? ''] });
    course.removeChoice(id, a ?? '');
    expect(slideOf(doc, id).question?.correctChoiceIds).toEqual([b]);
  });
});

describe('graded slides', () => {
  it('turn any slide into a question that Next submits, and back', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    const base = course.baseLayerId(id);
    const box = course.addObject(id, base, {
      type: 'text',
      name: 'Instructions',
      rect: { x: 0, y: 0, width: 400, height: 80 },
    });
    course.makeGraded(id);
    const slide = slideOf(doc, id);
    expect(slide.kind).toBe('question');
    expect(slide.question?.type).toBe('graded');
    expect(slide.question?.reportingId).toBe('Q01');
    expect(slide.question?.choices).toEqual([]);
    expect(slide.question?.correctWhen).toEqual({ conditions: [], match: 'all' });
    expect(course.promptObjectId(id)).toBe(box);
    // The slide's Next now submits first, then goes on.
    expect(slide.base.triggers[0]?.actions).toEqual([
      { type: 'submitAnswer' },
      { type: 'jumpToSlide', target: { kind: 'next' } },
    ]);

    course.stopGrading(id);
    const plain = slideOf(doc, id);
    expect(plain.kind).toBe('content');
    expect(plain.question).toBeUndefined();
    expect(plain.base.triggers[0]?.actions).toEqual([
      { type: 'jumpToSlide', target: { kind: 'next' } },
    ]);
  });

  it('get Submit when the slide has no Next trigger', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide({ defaultTrigger: false });
    course.makeGraded(id);
    expect(slideOf(doc, id).base.triggers.map((t) => [t.event, t.actions])).toEqual([
      [{ type: 'click', target: { kind: 'player', button: 'submit' } }, [{ type: 'submitAnswer' }]],
    ]);
    course.stopGrading(id);
    expect(slideOf(doc, id).base.triggers).toEqual([]);
  });

  it('keep their right answer in course.json', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    const base = course.baseLayerId(id);
    const box = course.addObject(id, base, {
      type: 'shape',
      name: 'Confidential box',
      rect: { x: 0, y: 0, width: 40, height: 40 },
    });
    course.makeGraded(id);
    course.updateQuestion(id, {
      correctWhen: {
        conditions: [{ kind: 'state', objectId: box, is: true, state: 'selected' }],
        match: 'any',
      },
    });
    expect(slideOf(doc, id).question?.correctWhen).toEqual({
      conditions: [{ kind: 'state', objectId: box, is: true, state: 'selected' }],
      match: 'any',
    });
  });
});

describe('graded slides before publishing', () => {
  it('need conditions, on objects and variables that still exist', () => {
    const { doc, course } = newTestCourse();
    const id = course.addSlide();
    const base = course.baseLayerId(id);
    course.addObject(id, base, {
      type: 'text',
      name: 'Instructions',
      rect: { x: 0, y: 0, width: 400, height: 80 },
      content: { en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tick' }] }] },
    });
    const box = course.addObject(id, base, {
      type: 'shape',
      name: 'Box',
      rect: { x: 0, y: 100, width: 40, height: 40 },
    });
    course.makeGraded(id);
    const codes = () =>
      checkCourse(toCourseJson(doc))
        .filter((issue) => issue.slideId === id)
        .map((issue) => issue.code);
    expect(codes()).toContain('noGradedAnswer');
    course.updateQuestion(id, {
      correctWhen: {
        conditions: [{ kind: 'state', objectId: box, is: true, state: 'selected' }],
        match: 'all',
      },
    });
    expect(codes()).not.toContain('noGradedAnswer');
    expect(codes()).not.toContain('brokenGradedAnswer');
    course.removeObject({ slideId: id, layerId: base, objectId: box });
    expect(codes()).toContain('brokenGradedAnswer');
  });
});

describe('result slides', () => {
  it('keep a chosen set of questions, and go back to the default', () => {
    const { doc, course } = newTestCourse();
    const q1 = addQuestionSlide(course, null, 'multipleChoice');
    const q2 = addQuestionSlide(course, q1, 'trueFalse');
    const result = addResultSlide(course, q2);
    course.setResultQuestions(result, [q2]);
    expect(slideOf(doc, result).result?.questions).toEqual([q2]);
    // The layers it shows stay.
    expect(slideOf(doc, result).result?.passedLayerId).toBeTruthy();
    course.setResultQuestions(result, null);
    expect(slideOf(doc, result).result?.questions).toBeUndefined();
  });

  it('warn about a question no result slide scores', () => {
    const { doc, course } = newTestCourse();
    const q1 = addQuestionSlide(course, null, 'multipleChoice');
    const result = addResultSlide(course, q1);
    const q2 = addQuestionSlide(course, result, 'trueFalse');
    const unscored = () =>
      checkCourse(toCourseJson(doc))
        .filter((issue) => issue.code === 'questionNotScored')
        .map((issue) => issue.slideId);
    expect(unscored()).toEqual([q2]);
    course.setResultQuestions(result, [q1, q2]);
    expect(unscored()).toEqual([]);
  });

  it('report the last one to the LMS, or the one the course chose', () => {
    const { doc, course } = newTestCourse();
    const first = addResultSlide(course, null);
    addResultSlide(course, first);
    course.setReportedResult(first);
    expect(toCourseJson(doc).settings.quiz.reportedResultId).toBe(first);
    expect(toCourseJson(doc).settings.quiz.passMarkPercent).toBe(80);
    course.setReportedResult(null);
    expect(toCourseJson(doc).settings.quiz.reportedResultId).toBeUndefined();
  });

  it('come with a Review quiz button in both languages', () => {
    const { doc, course } = newTestCourse();
    const id = addResultSlide(course, null);
    const slide = slideOf(doc, id);
    const button = slide.base.objects.find((object) => object.name === 'Review button');
    expect(JSON.stringify(button)).toContain('Review quiz');
    expect(JSON.stringify(button)).toContain('مراجعة الاختبار');
    expect(
      slide.base.triggers.find((trigger) => trigger.actions[0]?.type === 'reviewQuiz')?.event,
    ).toEqual({ type: 'click', target: { kind: 'object', objectId: button?.id } });
  });
});
