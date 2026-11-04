import { describe, expect, it } from 'vitest';
import { choicesAreRight, reportedResultId, resultQuestionIds, rightChoiceIds } from './quiz';
import type { Course, Question, Slide } from './types';

const choices = ['a', 'b', 'c', 'd'].map((id) => ({
  id,
  reportingId: `Q01_${id.toUpperCase()}`,
  text: { en: id, ar: id },
}));

function question(patch: Partial<Question>): Question {
  return {
    reportingId: 'Q01',
    type: 'multipleChoice',
    prompt: { en: 'Which?', ar: 'أيّ؟' },
    choices,
    correctChoiceId: 'b',
    shuffle: false,
    points: 1,
    showResultOnChoices: true,
    feedback: { correctLayerId: null, incorrectLayerId: null },
    ...patch,
  };
}

function slide(id: string, kind: Slide['kind'], extra: Partial<Slide> = {}): Slide {
  return {
    id,
    kind,
    title: { en: id, ar: id },
    durationMs: 5000,
    base: { id: `${id}-base`, name: '', objects: [], triggers: [] },
    layers: [],
    ...(kind === 'question' ? { question: question({}) } : {}),
    ...(kind === 'result' ? { result: { passedLayerId: null, failedLayerId: null } } : {}),
    ...extra,
  };
}

function course(slides: Slide[], reportedResultId?: string): Course {
  return {
    slides,
    settings: { quiz: { passMarkPercent: 80, allowRetry: true, reportedResultId } },
  } as unknown as Course;
}

describe('right answers', () => {
  it('are one choice for multiple choice, several for multiple response, none for graded', () => {
    expect(rightChoiceIds(question({}))).toEqual(['b']);
    expect(
      rightChoiceIds(question({ type: 'multipleResponse', correctChoiceIds: ['a', 'gone', 'c'] })),
    ).toEqual(['a', 'c']);
    expect(rightChoiceIds(question({ type: 'graded', choices: [] }))).toEqual([]);
  });

  it('count only with every right choice and no other, in any order', () => {
    const several = question({ type: 'multipleResponse', correctChoiceIds: ['a', 'c'] });
    expect(choicesAreRight(several, ['c', 'a'])).toBe(true);
    expect(choicesAreRight(several, ['a'])).toBe(false);
    expect(choicesAreRight(several, ['a', 'c', 'd'])).toBe(false);
    // No right answer set: nothing is right.
    expect(choicesAreRight(question({ correctChoiceId: null }), ['a'])).toBe(false);
  });
});

describe('several result slides', () => {
  const slides = [
    slide('q1', 'question'),
    slide('q2', 'question'),
    slide('r1', 'result'),
    slide('c1', 'content'),
    slide('q3', 'question'),
    slide('r2', 'result'),
  ];

  it('each score the questions since the one before, unless they list their own', () => {
    expect(resultQuestionIds(course(slides), 'r1')).toEqual(['q1', 'q2']);
    expect(resultQuestionIds(course(slides), 'r2')).toEqual(['q3']);
    const listed = slides.map((s) =>
      s.id === 'r2'
        ? {
            ...s,
            result: { passedLayerId: null, failedLayerId: null, questions: ['q3', 'q1', 'gone'] },
          }
        : s,
    );
    // In course order; slides that no longer exist are left out.
    expect(resultQuestionIds(course(listed), 'r2')).toEqual(['q1', 'q3']);
    expect(resultQuestionIds(course(slides), 'q1')).toEqual([]);
  });

  it('report the last one to the LMS, unless the course chose another', () => {
    expect(reportedResultId(course(slides))).toBe('r2');
    expect(reportedResultId(course(slides, 'r1'))).toBe('r1');
    expect(reportedResultId(course(slides, 'deleted'))).toBe('r2');
    expect(reportedResultId(course(slides.slice(0, 2)))).toBeNull();
  });
});
