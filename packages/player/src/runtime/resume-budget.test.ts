import type { Course, CourseObject, Slide, Variable } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { testCourse, textObject } from '../test-course';
import { makeDraws, playedCourse } from './draw';
import { decodeResume, encodeResume } from './resume';
import type { PlayerState } from './state';

// SCORM 1.2 keeps at most 4096 characters of suspend_data (ADR 0006). The five current courses
// have 187 slides, 72 variables and 44 questions between them (docs/INVENTORY.md). This one course
// has 60 slides, 40 variables and 15 shuffled questions, the size the plan set, in its fullest
// state and with random IDs like the editor makes.

const SCORM_12_LIMIT = 4096;

/** Repeatable "random" 12-character IDs: real ones don't compress, and neither do these. */
function ids(seed: number) {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let state = seed;
  return () => {
    let id = '';
    for (let i = 0; i < 12; i++) {
      state = (state * 1103515245 + 12345) % 2 ** 31;
      id += alphabet[state % alphabet.length];
    }
    return id;
  };
}

function revealButton(objectId: string): CourseObject {
  return { ...textObject(objectId, 'More', 'المزيد'), states: { visited: { tick: true } } };
}

function biggestCourse(): Course {
  const id = ids(7);
  const base = testCourse();
  const slides: Slide[] = [];
  for (let n = 0; n < 60; n++) {
    const question = n % 4 === 1 && slides.filter((s) => s.question).length < 15;
    // Stage V: a result slide after every few questions, each with its own result.
    const result = n % 15 === 14;
    const choices = Array.from({ length: 4 }, (_, c) => ({
      id: id(),
      reportingId: `Q${String(n).padStart(2, '0')}_${'ABCD'[c]}`,
      text: { en: `Choice ${c}`, ar: `خيار ${c}` },
    }));
    slides.push({
      id: id(),
      kind: question ? 'question' : result ? 'result' : 'content',
      title: { en: `Slide ${n}`, ar: `شريحة ${n}` },
      durationMs: 5000,
      // Two reveal buttons, each opening a layer: our most used pattern (stage Q).
      base: {
        id: id(),
        name: '',
        objects: question ? [] : [revealButton(id()), revealButton(id())],
        triggers: [],
      },
      layers: [
        { id: id(), name: 'One', objects: [], triggers: [] },
        { id: id(), name: 'Two', objects: [], triggers: [] },
      ],
      ...(question
        ? {
            question: {
              reportingId: `Q${String(n).padStart(2, '0')}`,
              // Multiple response (stage V): several choices each, the most to keep.
              type: 'multipleResponse' as const,
              prompt: { en: 'Question', ar: 'سؤال' },
              choices,
              correctChoiceId: null,
              correctChoiceIds: choices.slice(0, 2).map((choice) => choice.id),
              shuffle: true,
              points: 1,
              showResultOnChoices: true,
              feedback: { correctLayerId: null, incorrectLayerId: null },
            },
          }
        : {}),
      ...(result ? { result: { passedLayerId: null, failedLayerId: null } } : {}),
    });
  }
  const variables: Variable[] = Array.from({ length: 40 }, (_, v) => {
    const kind = v % 3;
    return kind === 0
      ? { id: id(), name: `Count ${v}`, type: 'number', defaultValue: 0 }
      : kind === 1
        ? { id: id(), name: `Seen ${v}`, type: 'boolean', defaultValue: false }
        : { id: id(), name: `Name ${v}`, type: 'text', defaultValue: '' };
  });
  return { ...base, slides, variables };
}

/** Three of the four choices: as much as a multiple response answer saves. */
function picked(slide: Slide): string[] {
  return (slide.question?.choices ?? []).slice(0, 3).map((choice) => choice.id);
}

/** Everything a learner can fill in: every slide seen, every question answered and shuffled. */
function fullestState(course: Course): PlayerState {
  const questions = course.slides.filter((slide) => slide.question);
  const last = course.slides.at(-1) as Slide;
  return {
    language: 'ar',
    slideIndex: course.slides.length - 1,
    visited: course.slides.map((slide) => slide.id),
    // Review is never saved.
    review: null,
    slideMemory: {},
    visibleLayers: last.layers.map((layer) => layer.id),
    objectVisibility: {},
    // Captions on and the music muted, the fuller settings.
    captions: true,
    musicMuted: true,
    // Every slide played through.
    played: course.slides.map((slide) => slide.id),
    // Every reveal button visited.
    objectStates: Object.fromEntries(
      course.slides.flatMap((slide) =>
        slide.base.objects.map((object) => [object.id, 'visited' as const]),
      ),
    ),
    variables: Object.fromEntries(
      course.variables.map((variable) => [
        variable.id,
        variable.type === 'number' ? 12_345 : variable.type === 'boolean' ? true : 'نص قصير',
      ]),
    ),
    quiz: {
      selected: Object.fromEntries(questions.map((s) => [s.id, picked(s)])),
      answers: Object.fromEntries(
        questions.map((s) => [s.id, { choiceIds: picked(s), correct: false }]),
      ),
      order: Object.fromEntries(
        questions.map((s) => [s.id, [...(s.question?.choices ?? [])].reverse().map((c) => c.id)]),
      ),
      results: Object.fromEntries(
        course.slides.filter((s) => s.result).map((s) => [s.id, { score: 100, passed: true }]),
      ),
      draws: {},
      tries: {},
      clocks: {},
      placed: {},
      typed: {},
    },
  };
}

describe('resume data budget', () => {
  it('fits SCORM 1.2 for a course bigger than any we have, in its fullest state', () => {
    const course = biggestCourse();
    expect(course.slides).toHaveLength(60);
    expect(course.slides.filter((slide) => slide.question)).toHaveLength(15);
    const state = fullestState(course);
    const data = encodeResume(course, state);
    // ASCII only, as SCORM 1.2 requires.
    expect(data).toMatch(/^[\x20-\x7e]+$/);
    expect(data.length).toBeLessThan(SCORM_12_LIMIT);
    expect(decodeResume(course, data)).toEqual(state);
  });
});

describe('resume data budget with question banks (Phase 5)', () => {
  it('still fits with 20 questions drawn from a bank of 60, all answered', () => {
    const id = ids(11);
    const course = biggestCourse();
    const template = course.slides.find((slide) => slide.question) as Slide;
    const bank: Slide[] = Array.from({ length: 60 }, (_, n) => {
      const question = template.question as NonNullable<Slide['question']>;
      const choices = question.choices.map((choice) => ({ ...choice, id: id() }));
      return {
        ...template,
        id: id(),
        bankId: 'bank00000001',
        base: { ...template.base, id: id() },
        layers: template.layers.map((layer) => ({ ...layer, id: id() })),
        question: {
          ...question,
          reportingId: `B${String(n).padStart(2, '0')}`,
          choices,
          correctChoiceIds: choices.slice(0, 2).map((choice) => choice.id),
        },
      };
    });
    const draw: Slide = {
      id: id(),
      kind: 'content',
      title: { en: 'Draw', ar: 'سحب' },
      durationMs: 1000,
      base: { id: id(), name: '', objects: [], triggers: [] },
      layers: [],
      draw: { from: [{ bankId: 'bank00000001', count: 20 }], shuffle: true },
    };
    const withBank: Course = {
      ...course,
      slides: [draw, ...course.slides, ...bank],
      banks: [{ id: 'bank00000001', title: { en: 'Bank', ar: 'بنك' } }],
    };
    let seed = 3;
    const draws = makeDraws(withBank, {}, () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    });
    const state = fullestState(playedCourse(withBank, draws));
    const full = { ...state, quiz: { ...state.quiz, draws } };
    const data = encodeResume(withBank, full);
    expect(data.length).toBeLessThan(SCORM_12_LIMIT);
    expect(decodeResume(withBank, data)).toEqual(full);
  });
});
