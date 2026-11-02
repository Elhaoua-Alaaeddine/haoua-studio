import { type Course, LANGUAGES, type Language, type VariableValue } from '@haoua/course-format';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { EMPTY_QUIZ, type QuizAnswer, type QuizState } from './quiz';
import type { PlayerState } from './state';

/** Marks the format, so a later version can still read (or knowingly ignore) old data. */
const PREFIX = 'H1';

/** What the LMS keeps between sessions. Short keys: SCORM 1.2 allows only 4096 characters. */
interface Saved {
  l: Language;
  s: string;
  v: string[];
  ly: string[];
  vars: Record<string, VariableValue>;
  q: {
    sel: Record<string, string>;
    ans: Record<string, [string, 0 | 1]>;
    sc: number | null;
    ps: 0 | 1 | null;
    /** Shuffled orders: each choice's place in the authored list, one base-36 digit each. */
    o?: Record<string, string>;
  };
  /** Captions on; left out while off, which saves room. */
  cc?: 1;
}

/** suspend_data for the LMS: versioned JSON, compressed to URI-safe ASCII. */
export function encodeResume(course: Course, state: PlayerState): string {
  const saved: Saved = {
    l: state.language,
    s: course.slides[state.slideIndex]?.id ?? '',
    v: state.visited,
    ly: state.visibleLayers,
    vars: state.variables,
    q: {
      sel: state.quiz.selected,
      ans: Object.fromEntries(
        Object.entries(state.quiz.answers).map(([slideId, answer]) => [
          slideId,
          [answer.choiceId, answer.correct ? 1 : 0],
        ]),
      ),
      sc: state.quiz.score,
      ps: state.quiz.passed === null ? null : state.quiz.passed ? 1 : 0,
      o: Object.fromEntries(
        Object.entries(state.quiz.order).flatMap(([slideId, ids]) => {
          const choices = course.slides.find((slide) => slide.id === slideId)?.question?.choices;
          if (!choices) return [];
          const places = ids.map((id) => choices.findIndex((choice) => choice.id === id));
          return places.includes(-1) ? [] : [[slideId, places.map((p) => p.toString(36)).join('')]];
        }),
      ),
    },
  };
  if (state.captions) saved.cc = 1;
  return PREFIX + compressToEncodedURIComponent(JSON.stringify(saved));
}

/**
 * Reads suspend_data back, keeping only what still exists in the course: a republished course
 * may have lost slides, layers, variables or choices. Unreadable data means "start fresh".
 */
export function decodeResume(course: Course, text: string | null): PlayerState | null {
  if (!text?.startsWith(PREFIX)) return null;
  let saved: Partial<Saved>;
  try {
    saved = JSON.parse(decompressFromEncodedURIComponent(text.slice(PREFIX.length)) ?? '');
  } catch {
    return null;
  }
  if (!saved || typeof saved !== 'object') return null;
  const slideIndex = course.slides.findIndex((slide) => slide.id === saved.s);
  const slide = course.slides[slideIndex];
  if (!slide) return null;

  const slideIds = new Set(course.slides.map((candidate) => candidate.id));
  const visited = (Array.isArray(saved.v) ? saved.v : []).filter((id) => slideIds.has(id));
  if (!visited.includes(slide.id)) visited.push(slide.id);

  const variables = Object.fromEntries(course.variables.map((v) => [v.id, v.defaultValue]));
  for (const variable of course.variables) {
    const value = saved.vars?.[variable.id];
    if (typeof value === typeof variable.defaultValue)
      variables[variable.id] = value as VariableValue;
  }

  return {
    language: LANGUAGES.includes(saved.l as Language)
      ? (saved.l as Language)
      : course.settings.defaultLanguage,
    slideIndex,
    visibleLayers: (Array.isArray(saved.ly) ? saved.ly : []).filter((id) =>
      slide.layers.some((layer) => layer.id === id),
    ),
    objectVisibility: {},
    variables,
    visited,
    quiz: readQuiz(course, saved.q),
    captions: saved.cc === 1,
  };
}

function readQuiz(course: Course, saved: Saved['q'] | undefined): QuizState {
  if (!saved || typeof saved !== 'object') return EMPTY_QUIZ;
  const choiceExists = (slideId: string, choiceId: unknown) =>
    course.slides
      .find((slide) => slide.id === slideId)
      ?.question?.choices.some((choice) => choice.id === choiceId) ?? false;
  const selected: Record<string, string> = {};
  for (const [slideId, choiceId] of Object.entries(saved.sel ?? {})) {
    if (choiceExists(slideId, choiceId)) selected[slideId] = choiceId;
  }
  const answers: Record<string, QuizAnswer> = {};
  for (const [slideId, entry] of Object.entries(saved.ans ?? {})) {
    if (Array.isArray(entry) && choiceExists(slideId, entry[0])) {
      answers[slideId] = { choiceId: entry[0], correct: entry[1] === 1 };
    }
  }
  // An order is kept only if it still fits the question: republishing may change the choices.
  const order: Record<string, string[]> = {};
  for (const [slideId, code] of Object.entries(saved.o ?? {})) {
    const choices = course.slides.find((slide) => slide.id === slideId)?.question?.choices;
    if (!choices || typeof code !== 'string' || code.length !== choices.length) continue;
    const ids = [...code].map((digit) => choices[Number.parseInt(digit, 36)]?.id);
    if (ids.every((id): id is string => !!id) && new Set(ids).size === ids.length) {
      order[slideId] = ids;
    }
  }
  return {
    selected,
    answers,
    order,
    score: typeof saved.sc === 'number' ? saved.sc : null,
    passed: saved.ps === 1 ? true : saved.ps === 0 ? false : null,
  };
}
