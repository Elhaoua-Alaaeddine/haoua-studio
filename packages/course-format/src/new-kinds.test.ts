import { describe, expect, it } from 'vitest';
import { hasRightAnswer, responseIsRight, typedAnswerIsRight } from './quiz';
import type { Question } from './types';

// The new kinds of question (Phase 5, stage 5C, ADR 0041): all or nothing (answer 7).

function question(patch: Partial<Question>): Question {
  return {
    reportingId: 'Q01',
    type: 'multipleChoice',
    prompt: { en: '', ar: '' },
    choices: [],
    correctChoiceId: null,
    shuffle: false,
    points: 1,
    showResultOnChoices: true,
    feedback: { correctLayerId: null, incorrectLayerId: null },
    ...patch,
  };
}

const items = ['a', 'b', 'c'].map((id) => ({
  id,
  reportingId: `Q01_${id.toUpperCase()}`,
  text: { en: id, ar: id },
}));

describe('text entry', () => {
  const typed = question({
    type: 'textEntry',
    answers: { en: ['Phishing'], ar: ['التصيّد الاحتيالي'] },
  });

  it('ignores case, spaces, diacritics and letter variants, in either language', () => {
    expect(typedAnswerIsRight(typed, '  phishing ')).toBe(true);
    expect(typedAnswerIsRight(typed, 'التصيد   الاحتيالي')).toBe(true);
    expect(typedAnswerIsRight(typed, 'التصيـــد الإحتيالي')).toBe(true);
    expect(typedAnswerIsRight(typed, 'spam')).toBe(false);
    expect(typedAnswerIsRight(typed, '')).toBe(false);
  });

  it('compares exactly but for case when the author says so', () => {
    const exact = { ...typed, exact: true };
    expect(typedAnswerIsRight(exact, 'PHISHING')).toBe(true);
    expect(typedAnswerIsRight(exact, 'التصيد الاحتيالي')).toBe(false);
  });
});

describe('numeric, drag and drop, matching and sequence', () => {
  it('reads Arabic and Western digits into a range', () => {
    const numeric = question({ type: 'numeric', numeric: { from: 9.5, to: 10.5 } });
    expect(responseIsRight(numeric, { text: '١٠' })).toBe(true);
    expect(responseIsRight(numeric, { text: '10,2' })).toBe(true);
    expect(responseIsRight(numeric, { text: '11' })).toBe(false);
    expect(responseIsRight(numeric, { text: 'ten' })).toBe(false);
  });

  it('places every item on its own target, distractors left out', () => {
    const drag = question({
      type: 'dragDrop',
      choices: items,
      targets: [{ id: 't1', reportingId: 'Q01_1', text: { en: 'Report', ar: 'إبلاغ' } }],
      pairs: { a: 't1', b: 't1' },
    });
    expect(responseIsRight(drag, { placed: { a: 't1', b: 't1' } })).toBe(true);
    expect(responseIsRight(drag, { placed: { a: 't1' } })).toBe(false);
    expect(responseIsRight(drag, { placed: { a: 't1', b: 't1', c: 't1' } })).toBe(false);
    expect(hasRightAnswer(drag)).toBe(true);
    expect(hasRightAnswer({ ...drag, pairs: {} })).toBe(false);
  });

  it('needs every item of a matching question paired', () => {
    const matching = question({ type: 'matching', choices: items, pairs: { a: 'x', b: 'y' } });
    expect(hasRightAnswer(matching)).toBe(false);
    expect(hasRightAnswer({ ...matching, pairs: { a: 'x', b: 'y', c: 'z' } })).toBe(true);
  });

  it('puts every item in the authored order', () => {
    const sequence = question({ type: 'sequence', choices: items });
    expect(responseIsRight(sequence, { order: ['a', 'b', 'c'] })).toBe(true);
    expect(responseIsRight(sequence, { order: ['b', 'a', 'c'] })).toBe(false);
    expect(hasRightAnswer({ ...sequence, choices: items.slice(0, 1) })).toBe(false);
  });
});
