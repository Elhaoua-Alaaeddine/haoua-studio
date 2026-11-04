import {
  type Course,
  LANGUAGES,
  type Language,
  reportedResultId,
  type VariableValue,
} from '@haoua/course-format';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { EMPTY_QUIZ, type QuizAnswer, type QuizResult, type QuizState } from './quiz';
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
    /** One choice as its ID; several (multiple response, stage V) as a list. */
    sel: Record<string, string | string[]>;
    ans: Record<string, [string | string[], 0 | 1]>;
    /** Before stage V: the one result. Read for older data, no longer written. */
    sc?: number | null;
    ps?: 0 | 1 | null;
    /** Stage V: each result slide's score and whether it passed, by its ID. */
    rs?: Record<string, [number, 0 | 1]>;
    /** Shuffled orders: each choice's place in the authored list, one base-36 digit each. */
    o?: Record<string, string>;
  };
  /** Captions on; left out while off, which saves room. */
  cc?: 1;
  /** The music muted (stage U); left out while it plays. */
  mm?: 1;
  /**
   * Slides played through (stage U): a bitset over `v` in hexadecimal, the first slide in the
   * lowest bit of the first digit; trailing zeros left out, and the key while none.
   */
  p?: string;
  /**
   * Objects' lasting states (stage Q): for a slide, by its place in `v`, one letter per object
   * in the slide's order (base layer, then layers): - normal, s(elected), v(isited),
   * d(isabled). Only slides with some; trailing normals left out. Object IDs would not fit.
   */
  os?: Record<string, string>;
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
      sel: Object.fromEntries(
        Object.entries(state.quiz.selected).flatMap(([slideId, ids]) =>
          ids.length ? [[slideId, choices(ids)]] : [],
        ),
      ),
      ans: Object.fromEntries(
        Object.entries(state.quiz.answers).map(([slideId, answer]) => [
          slideId,
          [choices(answer.choiceIds), answer.correct ? 1 : 0],
        ]),
      ),
      rs: Object.fromEntries(
        Object.entries(state.quiz.results).map(([slideId, result]) => [
          slideId,
          [result.score, result.passed ? 1 : 0],
        ]),
      ),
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
  if (state.musicMuted) saved.mm = 1;
  const played = encodePlayed(state.visited, state.played);
  if (played) saved.p = played;
  const os = encodeObjectStates(course, state);
  if (os) saved.os = os;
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
    musicMuted: saved.mm === 1,
    played: decodePlayed(Array.isArray(saved.v) ? saved.v : [], saved.p).filter((id) =>
      slideIds.has(id),
    ),
    objectStates: readObjectStates(course, Array.isArray(saved.v) ? saved.v : [], saved.os),
    review: null,
    slideMemory: {},
  };
}

/** Choices as saved: one as its ID, as before stage V; several as a list. */
function choices(ids: readonly string[]): string | string[] {
  return ids.length === 1 ? (ids[0] as string) : [...ids];
}

/** The played slides as a bitset over the visited ones, in hexadecimal (stage U). */
export function encodePlayed(visited: readonly string[], played: readonly string[]): string {
  const done = new Set(played);
  let digits = '';
  for (let start = 0; start < visited.length; start += 4) {
    let digit = 0;
    for (let bit = 0; bit < 4; bit++) {
      const id = visited[start + bit];
      if (id !== undefined && done.has(id)) digit |= 1 << bit;
    }
    digits += digit.toString(16);
  }
  return digits.replace(/0+$/, '');
}

export function decodePlayed(visited: readonly unknown[], bits: unknown): string[] {
  if (typeof bits !== 'string' || !/^[0-9a-f]*$/.test(bits)) return [];
  const played: string[] = [];
  [...bits].forEach((hex, place) => {
    const digit = Number.parseInt(hex, 16);
    for (let bit = 0; bit < 4; bit++) {
      const id = visited[place * 4 + bit];
      if (digit & (1 << bit) && typeof id === 'string') played.push(id);
    }
  });
  return played;
}

const LASTING = { s: 'selected', v: 'visited', d: 'disabled' } as const;
const LETTER = { selected: 's', visited: 'v', disabled: 'd' } as const;

/** Every object of a slide, in a fixed order: the base layer's, then each layer's. */
function slideObjectIds(slide: Course['slides'][number]): string[] {
  return [slide.base, ...slide.layers].flatMap((layer) => layer.objects.map((object) => object.id));
}

function encodeObjectStates(course: Course, state: PlayerState): Saved['os'] | null {
  const os: Record<string, string> = {};
  state.visited.forEach((slideId, index) => {
    const slide = course.slides.find((candidate) => candidate.id === slideId);
    if (!slide) return;
    const letters = slideObjectIds(slide)
      .map((id) => {
        const lasting = state.objectStates[id];
        return lasting ? LETTER[lasting] : '-';
      })
      .join('')
      .replace(/-+$/, '');
    if (letters) os[index.toString(36)] = letters;
  });
  return Object.keys(os).length ? os : null;
}

/** Saved object states, for the slides and objects the course still has. */
function readObjectStates(
  course: Course,
  visited: readonly unknown[],
  saved: Saved['os'],
): PlayerState['objectStates'] {
  if (!saved || typeof saved !== 'object') return {};
  const states: PlayerState['objectStates'] = {};
  for (const [key, letters] of Object.entries(saved)) {
    const slide = course.slides.find(
      (candidate) => candidate.id === visited[Number.parseInt(key, 36)],
    );
    if (!slide || typeof letters !== 'string') continue;
    const ids = slideObjectIds(slide);
    [...letters].forEach((letter, i) => {
      const lasting = LASTING[letter as keyof typeof LASTING];
      const id = ids[i];
      if (lasting && id) states[id] = lasting;
    });
  }
  return states;
}

function readQuiz(course: Course, saved: Saved['q'] | undefined): QuizState {
  if (!saved || typeof saved !== 'object') return EMPTY_QUIZ;
  const choiceExists = (slideId: string, choiceId: unknown) =>
    course.slides
      .find((slide) => slide.id === slideId)
      ?.question?.choices.some((choice) => choice.id === choiceId) ?? false;
  const kept = (slideId: string, value: unknown): string[] | null => {
    const ids = typeof value === 'string' ? [value] : Array.isArray(value) ? value : null;
    return ids?.every((id) => choiceExists(slideId, id)) ? (ids as string[]) : null;
  };
  const isQuestion = (slideId: string) =>
    course.slides.some((slide) => slide.id === slideId && slide.question);
  const selected: Record<string, string[]> = {};
  for (const [slideId, value] of Object.entries(saved.sel ?? {})) {
    const ids = kept(slideId, value);
    if (ids?.length) selected[slideId] = ids;
  }
  const answers: Record<string, QuizAnswer> = {};
  for (const [slideId, entry] of Object.entries(saved.ans ?? {})) {
    const ids = Array.isArray(entry) ? kept(slideId, entry[0]) : null;
    // A graded slide's answer has no choices (stage V).
    if (ids && isQuestion(slideId) && Array.isArray(entry)) {
      answers[slideId] = { choiceIds: ids, correct: entry[1] === 1 };
    }
  }
  const results: Record<string, QuizResult> = {};
  for (const [slideId, entry] of Object.entries(saved.rs ?? {})) {
    if (
      Array.isArray(entry) &&
      typeof entry[0] === 'number' &&
      course.slides.some((slide) => slide.id === slideId && slide.result)
    ) {
      results[slideId] = { score: entry[0], passed: entry[1] === 1 };
    }
  }
  // Saved before stage V: the one result belongs to the result slide the LMS hears about.
  const reported = reportedResultId(course);
  if (!saved.rs && typeof saved.sc === 'number' && reported) {
    results[reported] = { score: saved.sc, passed: saved.ps === 1 };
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
    results,
  };
}
