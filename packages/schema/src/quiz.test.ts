import type { Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { reportingIdProblem } from './course-doc';
import { toCourseJson } from './export';
import { addQuestionSlide, addResultSlide } from './templates';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

function slideOf(doc: Parameters<typeof toCourseJson>[0], id: string): Slide {
  const slide = toCourseJson(doc).slides.find((candidate) => candidate.id === id);
  if (!slide) throw new Error('slide missing');
  return slide;
}

describe('question slide template', () => {
  it('makes a multiple-choice slide with four choices, its question box and both feedback layers', () => {
    const { doc, course } = newTestCourse();
    const first = course.addSlide();
    const last = course.addSlide();
    const id = addQuestionSlide(course, first, 'multipleChoice');
    expect(course.slideIds()).toEqual([first, id, last]);

    const slide = slideOf(doc, id);
    const question = slide.question;
    expect(slide.kind).toBe('question');
    expect(question?.reportingId).toBe('Q01');
    expect(question?.choices.map((choice) => choice.reportingId)).toEqual([
      'Q01_A',
      'Q01_B',
      'Q01_C',
      'Q01_D',
    ]);
    expect(
      question?.choices.every((choice) => choice.text.en === '' && choice.text.ar === ''),
    ).toBe(true);
    expect(question?.correctChoiceId).toBeNull();
    const prompt = slide.base.objects.find((object) => object.name === 'Question');
    expect(prompt?.type).toBe('text');
    expect(slide.base.objects.some((object) => object.type === 'choiceList')).toBe(true);
    // Submit grades the answer (Storyline's default trigger).
    expect(slide.base.triggers[0]?.actions).toEqual([{ type: 'submitAnswer' }]);

    const [correct, incorrect] = slide.layers;
    expect(question?.feedback).toEqual({
      correctLayerId: correct?.id,
      incorrectLayerId: incorrect?.id,
    });
    expect(correct?.name).toBe('Correct');
    expect(JSON.stringify(correct?.objects)).toContain('إجابة صحيحة.');
    expect(JSON.stringify(incorrect?.objects)).toContain('إجابة غير صحيحة.');
    expect(correct?.triggers[0]?.actions).toEqual([
      { type: 'jumpToSlide', target: { kind: 'next' } },
    ]);
  });

  it('makes true/false with the answers SCORM requires, numbered after other questions', () => {
    const { doc, course } = newTestCourse();
    addQuestionSlide(course, null, 'multipleChoice');
    const id = addQuestionSlide(course, null, 'trueFalse');
    const question = slideOf(doc, id).question;
    expect(question?.type).toBe('trueFalse');
    expect(question?.reportingId).toBe('Q02');
    expect(question?.choices.map((choice) => [choice.reportingId, choice.text])).toEqual([
      ['true', { en: 'True', ar: 'صح' }],
      ['false', { en: 'False', ar: 'خطأ' }],
    ]);
  });

  it('fits the course slide size, and is one undo step', () => {
    const { doc, course } = newTestCourse();
    course.updateSettings({ stage: { width: 1920, height: 1080 } });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const id = addQuestionSlide(course, null, 'multipleChoice');
    const prompt = slideOf(doc, id).base.objects[0];
    expect(prompt?.geometry.base).toMatchObject({ x: 120, y: 90, width: 1680, height: 195 });
    undo.undo();
    expect(course.slideIds()).toEqual([]);
  });
});

describe('result slide template', () => {
  it('shows the score, a Passed and a Failed layer, and Try again retries the quiz', () => {
    const { doc, course } = newTestCourse();
    const id = addResultSlide(course, null);
    const slide = slideOf(doc, id);
    expect(slide.kind).toBe('result');
    expect(slide.base.triggers[0]?.actions).toEqual([{ type: 'submitResults' }]);
    const [passed, failed] = slide.layers;
    expect(slide.result).toEqual({ passedLayerId: passed?.id, failedLayerId: failed?.id });
    expect(JSON.stringify(slide.base.objects)).toContain('"variableId":"builtin.score"');
    expect(failed?.triggers[0]?.actions).toEqual([{ type: 'retryQuiz' }]);
  });
});

describe('editing a question', () => {
  function question() {
    const { doc, course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'multipleChoice');
    const choices = course.choiceIds(id);
    const read = () => slideOf(doc, id).question;
    return { doc, course, id, choices, read };
  }

  it('writes choices per language, moves and removes them', () => {
    const { course, id, choices, read } = question();
    const [a, b, , d] = choices as [string, string, string, string];
    course.setChoiceText(id, a, 'en', 'Report it');
    course.setChoiceText(id, a, 'ar', 'أبلغ عنها');
    course.updateQuestion(id, { correctChoiceId: a });
    course.moveChoice(id, d, 0);
    expect(read()?.choices.map((choice) => choice.reportingId)).toEqual([
      'Q01_D',
      'Q01_A',
      'Q01_B',
      'Q01_C',
    ]);
    expect(read()?.choices[1]?.text).toEqual({ en: 'Report it', ar: 'أبلغ عنها' });
    course.removeChoice(id, b);
    expect(read()?.correctChoiceId).toBe(a);
    course.removeChoice(id, a);
    // The right answer is gone: none is picked until the author picks one.
    expect(read()?.correctChoiceId).toBeNull();
    // A new choice gets the first free letter.
    course.addChoice(id, {});
    expect(read()?.choices.map((choice) => choice.reportingId)).toEqual([
      'Q01_D',
      'Q01_C',
      'Q01_A',
    ]);
  });

  it('keeps the two true/false answers', () => {
    const { course } = newTestCourse();
    const id = addQuestionSlide(course, null, 'trueFalse');
    const [yes] = course.choiceIds(id) as [string];
    expect(() => course.removeChoice(id, yes)).toThrow('keeps its two answers');
    expect(() => course.setChoiceReportingId(id, yes, 'yes')).toThrow('true and false');
  });

  it('renames reporting IDs, carrying the choices along, and refuses clashes and non-ASCII', () => {
    const { course, id, choices, read } = question();
    const other = addQuestionSlide(course, null, 'multipleChoice');
    course.setChoiceReportingId(id, choices[1] as string, 'REPORT');
    course.setQuestionReportingId(id, 'PHISH01');
    expect(read()?.reportingId).toBe('PHISH01');
    expect(read()?.choices.map((choice) => choice.reportingId)).toEqual([
      'PHISH01_A',
      'REPORT',
      'PHISH01_C',
      'PHISH01_D',
    ]);
    expect(() => course.setQuestionReportingId(other, 'PHISH01')).toThrow('already uses');
    expect(() => course.setQuestionReportingId(other, 'سؤال1')).toThrow('letters A to Z');
    expect(() => course.setChoiceReportingId(id, choices[0] as string, 'REPORT')).toThrow(
      'already uses',
    );
  });

  it('forgets a deleted feedback or result layer, and undo brings both back', () => {
    const { doc, course, id, read } = question();
    const result = addResultSlide(course, null);
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const correct = read()?.feedback.correctLayerId as string;
    const passed = slideOf(doc, result).result?.passedLayerId as string;
    course.removeLayer(id, correct);
    course.removeLayer(result, passed);
    expect(read()?.feedback.correctLayerId).toBeNull();
    expect(read()?.feedback.incorrectLayerId).not.toBeNull();
    expect(slideOf(doc, result).result?.passedLayerId).toBeNull();
    undo.undo();
    undo.undo();
    expect(read()?.feedback.correctLayerId).toBe(correct);
    expect(slideOf(doc, result).result?.passedLayerId).toBe(passed);
  });
});

describe('reporting IDs', () => {
  it('are ASCII letters, digits, _, - and dots, at most 64, and unique', () => {
    expect(reportingIdProblem('Q01_A', [])).toBeNull();
    expect(reportingIdProblem('phish.q-1', [])).toBeNull();
    expect(reportingIdProblem('', [])).toBe('empty');
    expect(reportingIdProblem('Q 01', [])).toBe('characters');
    expect(reportingIdProblem('س01', [])).toBe('characters');
    expect(reportingIdProblem('Q'.repeat(65), [])).toBe('long');
    expect(reportingIdProblem('Q01', ['Q01'])).toBe('taken');
  });
});
