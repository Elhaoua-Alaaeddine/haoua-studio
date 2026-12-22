import {
  bankQuestions,
  type Course,
  drawOfSlide,
  LANGUAGES,
  type Language,
  reportedResultId,
  type VariableValue,
} from '@haoua/course-format';
import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { type Draws, keptDraws, playedCourse } from './draw';
import { changedQuizzes, fingerprints } from './fingerprint';
import { inLanguage } from './languages';
import { EMPTY_QUIZ, type QuizAnswer, type QuizResult, type QuizState } from './quiz';
import type { PlayerState } from './state';

/** Marks the format, so a later version can still read (or knowingly ignore) old data. */
const PREFIX = 'H1';

/** What the LMS keeps between sessions. Short keys: SCORM 1.2 allows only 4096 characters. */
interface Saved {
  /** English, Arabic or an added language's id (ADR 0053). */
  l: string;
  s: string;
  v: string[];
  ly: string[];
  vars: Record<string, VariableValue>;
  q: {
    /** Before Phase 5: one choice as its ID, several as a list. Read for older data. */
    sel?: Record<string, string | string[]>;
    ans?: Record<string, [string | string[], 0 | 1]>;
    /**
     * Phase 5: the choices picked, as their places in the question's list, one base-36 digit
     * each; left out for a question whose answer was submitted with the same choices.
     */
    ch?: Record<string, string>;
    /**
     * Phase 5: submitted answers, their choices as places, and whether right; then, for drag
     * and drop and matching, the pairs as places, or for text entry and numeric, what was typed.
     */
    an?: Record<string, [string, 0 | 1] | [string, 0 | 1, string]>;
    /** Phase 5: items placed so far, each pair as two base-36 places (item, then target). */
    pl?: Record<string, string>;
    /** Phase 5: words or a number typed so far, cut to 250 characters. */
    ty?: Record<string, string>;
    /** Before stage V: the one result. Read for older data, no longer written. */
    sc?: number | null;
    ps?: 0 | 1 | null;
    /** Stage V: each result slide's score and whether it passed, by its ID. */
    rs?: Record<string, [number, 0 | 1]>;
    /** Shuffled orders: each choice's place in the authored list, one base-36 digit each. */
    o?: Record<string, string>;
    /**
     * Phase 5: what each draw slide drew, by its ID: each question's place among its banks'
     * questions, two base-36 digits each.
     */
    d?: Record<string, string>;
    /** Phase 5: the tries each result slide has used, by its ID. */
    t?: Record<string, number>;
    /**
     * Each quiz's structure as a fingerprint, by its result slide's ID ('' for questions no
     * result scores): a quiz whose structure changed since starts again (30 Nov).
     */
    f?: Record<string, string>;
    /**
     * Phase 5: each timed quiz's clock, by its result slide's ID: the seconds used, then 1 when
     * extended, then 1 when its time ran out.
     */
    k?: Record<string, [number, 0 | 1, 0 | 1]>;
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

/** Every question a draw slide can draw, in its banks' order: what saved places count in. */
function drawable(course: Course, drawId: string): string[] {
  const draw = course.slides.find((slide) => slide.id === drawId)?.draw;
  return (draw?.from ?? []).flatMap((part) =>
    bankQuestions(course, part.bankId).map((slide) => slide.id),
  );
}

function encodeDraws(course: Course, draws: Draws): Record<string, string> {
  return Object.fromEntries(
    Object.entries(draws).flatMap(([drawId, ids]) => {
      const all = drawable(course, drawId);
      const places = ids.map((id) => all.indexOf(id));
      if (places.some((place) => place < 0 || place >= 36 * 36)) return [];
      return [[drawId, places.map((place) => place.toString(36).padStart(2, '0')).join('')]];
    }),
  );
}

function decodeDraws(course: Course, saved: Saved['q'] | undefined): Draws {
  const draws: Draws = {};
  for (const [drawId, code] of Object.entries(saved?.d ?? {})) {
    if (typeof code !== 'string' || !/^([0-9a-z]{2})+$/.test(code)) continue;
    const all = drawable(course, drawId);
    const ids = (code.match(/../g) ?? []).map((pair) => all[Number.parseInt(pair, 36)]);
    if (ids.every((id): id is string => !!id)) draws[drawId] = ids;
  }
  return keptDraws(course, draws);
}

/**
 * suspend_data for the LMS: versioned JSON, compressed to URI-safe ASCII. `authored` is the
 * course as published; slides are saved as the learner plays them, draws made (Phase 5).
 */
export function encodeResume(
  authored: Course,
  state: PlayerState,
  /** The most the LMS keeps (SCORM 1.2: 4,096 characters); none when not given. */
  limit = Number.POSITIVE_INFINITY,
): string {
  const course = playedCourse(authored, state.quiz.draws);
  const saved: Saved = {
    l: state.languageId ?? state.language,
    s: course.slides[state.slideIndex]?.id ?? '',
    v: state.visited,
    ly: state.visibleLayers,
    vars: state.variables,
    q: {
      // Choice IDs don't compress: places in the list take a character each (Phase 5).
      ch: Object.fromEntries(
        Object.entries(state.quiz.selected).flatMap(([slideId, ids]) => {
          const answered = state.quiz.answers[slideId]?.choiceIds;
          if (!ids.length || (answered && sameChoices(answered, ids))) return [];
          const places = placesOf(course, slideId, ids);
          return places === null ? [] : [[slideId, places]];
        }),
      ),
      an: Object.fromEntries(
        Object.entries(state.quiz.answers).flatMap(([slideId, answer]) => {
          const places = placesOf(course, slideId, answer.choiceIds);
          if (places === null) return [];
          const correct = answer.correct ? 1 : 0;
          const extra = answer.placed
            ? pairsOf(course, slideId, answer.placed)
            : answer.text !== undefined
              ? answer.text.slice(0, TYPED_LIMIT)
              : null;
          return [[slideId, extra === null ? [places, correct] : [places, correct, extra]]];
        }),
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
  // Phase 5: what is placed or typed on questions not yet submitted.
  const pl = Object.fromEntries(
    Object.entries(state.quiz.placed).flatMap(([slideId, placed]) => {
      if (state.quiz.answers[slideId] || !Object.keys(placed).length) return [];
      const code = pairsOf(course, slideId, placed);
      return code ? [[slideId, code]] : [];
    }),
  );
  if (Object.keys(pl).length) saved.q.pl = pl;
  const ty = Object.fromEntries(
    Object.entries(state.quiz.typed).flatMap(([slideId, text]) =>
      state.quiz.answers[slideId] || !text ? [] : [[slideId, text.slice(0, TYPED_LIMIT)]],
    ),
  );
  if (Object.keys(ty).length) saved.q.ty = ty;
  const draws = encodeDraws(authored, state.quiz.draws);
  if (Object.keys(draws).length) saved.q.d = draws;
  if (Object.keys(state.quiz.tries).length) saved.q.t = { ...state.quiz.tries };
  const shapes = fingerprints(authored);
  if (Object.keys(shapes).length) saved.q.f = shapes;
  if (Object.keys(state.quiz.clocks).length) {
    saved.q.k = Object.fromEntries(
      Object.entries(state.quiz.clocks).map(([resultId, clock]) => [
        resultId,
        [Math.round(clock.usedMs / 1000), clock.extended ? 1 : 0, clock.timedOut ? 1 : 0],
      ]),
    );
  }
  if (state.captions) saved.cc = 1;
  if (state.musicMuted) saved.mm = 1;
  const played = encodePlayed(state.visited, state.played);
  if (played) saved.p = played;
  const os = encodeObjectStates(course, state);
  if (os) saved.os = os;
  return withinLimit(saved, limit);
}

/**
 * Reads suspend_data back, keeping only what still exists in the course: a republished course
 * may have lost slides, layers, variables or choices. Unreadable data means "start fresh".
 */
export function decodeResume(authored: Course, text: string | null): PlayerState | null {
  if (!text?.startsWith(PREFIX)) return null;
  let saved: Partial<Saved>;
  try {
    saved = JSON.parse(decompressFromEncodedURIComponent(text.slice(PREFIX.length)) ?? '');
  } catch {
    return null;
  }
  if (!saved || typeof saved !== 'object') return null;
  // Phase 5: the draws first, since the slides played depend on them.
  // A quiz republished with another structure starts again: its saved parts are left out,
  // its tries kept, and nothing the LMS was told changes (30 Nov).
  const changed = changedQuizzes(authored, saved.q?.f);
  const restarted = new Set(changed.flatMap((quiz) => quiz.members));
  const restartedResults = new Set(changed.map((quiz) => quiz.key));
  const draws = Object.fromEntries(
    Object.entries(decodeDraws(authored, saved.q)).filter(([drawId]) => !restarted.has(drawId)),
  );
  const course = playedCourse(authored, draws);
  // A drawn question's place belongs to its draw slide's quiz.
  const left = (slideId: string) => !restarted.has(drawOfSlide(slideId) ?? slideId);
  let slideIndex = course.slides.findIndex((slide) => slide.id === saved.s);
  // Left on the result slide of a quiz that starts again: back to its first question, rather
  // than a result of nothing that would use a try.
  if (restartedResults.has(course.slides[slideIndex]?.id ?? '')) {
    const first = course.slides.findIndex((slide) => !left(slide.id));
    if (first >= 0) slideIndex = first;
  }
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

  const restored: PlayerState = {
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
    quiz: restart(readQuiz(course, saved.q), left, restartedResults, draws),
    captions: saved.cc === 1,
    musicMuted: saved.mm === 1,
    played: decodePlayed(Array.isArray(saved.v) ? saved.v : [], saved.p).filter((id) =>
      slideIds.has(id),
    ),
    objectStates: readObjectStates(course, Array.isArray(saved.v) ? saved.v : [], saved.os),
    review: null,
    slideMemory: {},
  };
  // An added language (ADR 0053) comes back in its layout's place, if the package offers it.
  return typeof saved.l === 'string' ? inLanguage(authored, restored, saved.l) : restored;
}

/** Phase 5: typed words kept for resume, as many as the LMS keeps of them. */
const TYPED_LIMIT = 250;

/** Phase 5: item-target pairs as places, two base-36 digits each pair; '' when one is gone. */
function pairsOf(course: Course, slideId: string, placed: Record<string, string>): string {
  const question = course.slides.find((slide) => slide.id === slideId)?.question;
  const items = question?.choices ?? [];
  const targets = question?.targets ?? [];
  let code = '';
  for (const [itemId, targetId] of Object.entries(placed)) {
    const item = items.findIndex((choice) => choice.id === itemId);
    const target = targets.findIndex((candidate) => candidate.id === targetId);
    if (item < 0 || target < 0 || item >= 36 || target >= 36) return '';
    code += item.toString(36) + target.toString(36);
  }
  return code;
}

/** Choices as their places in the question's list, one base-36 digit each (Phase 5). */
function placesOf(course: Course, slideId: string, ids: readonly string[]): string | null {
  const choices = course.slides.find((slide) => slide.id === slideId)?.question?.choices ?? [];
  const places = ids.map((id) => choices.findIndex((choice) => choice.id === id));
  return places.some((place) => place < 0 || place >= 36)
    ? null
    : places.map((place) => place.toString(36)).join('');
}

function sameChoices(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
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
  // Phase 5: choices saved as their places in the question's list.
  const fromPlaces = (slideId: string, code: unknown): string[] | null => {
    if (typeof code !== 'string' || !/^[0-9a-z]*$/.test(code)) return null;
    const choices = course.slides.find((slide) => slide.id === slideId)?.question?.choices;
    if (!choices) return null;
    const ids = [...code].map((digit) => choices[Number.parseInt(digit, 36)]?.id);
    return ids.every((id): id is string => !!id) ? ids : null;
  };
  const selected: Record<string, string[]> = {};
  for (const [slideId, value] of Object.entries(saved.sel ?? {})) {
    const ids = kept(slideId, value);
    if (ids?.length) selected[slideId] = ids;
  }
  for (const [slideId, code] of Object.entries(saved.ch ?? {})) {
    const ids = fromPlaces(slideId, code);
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
  // Phase 5: pairs saved as places.
  const fromPairs = (slideId: string, code: unknown): Record<string, string> | null => {
    if (typeof code !== 'string' || !/^([0-9a-z]{2})*$/.test(code)) return null;
    const question = course.slides.find((slide) => slide.id === slideId)?.question;
    const placed: Record<string, string> = {};
    for (const pair of code.match(/../g) ?? []) {
      const item = question?.choices[Number.parseInt(pair[0] as string, 36)]?.id;
      const target = question?.targets?.[Number.parseInt(pair[1] as string, 36)]?.id;
      if (!item || !target) return null;
      placed[item] = target;
    }
    return placed;
  };
  const kindOf = (slideId: string) =>
    course.slides.find((slide) => slide.id === slideId)?.question?.type;
  const order: Record<string, string[]> = {};
  for (const [slideId, entry] of Object.entries(saved.an ?? {})) {
    const ids = Array.isArray(entry) ? fromPlaces(slideId, entry[0]) : null;
    if (ids && isQuestion(slideId) && Array.isArray(entry)) {
      const kind = kindOf(slideId);
      const answer: QuizAnswer = { choiceIds: ids, correct: entry[1] === 1 };
      if (kind === 'dragDrop' || kind === 'matching') {
        answer.placed = fromPairs(slideId, entry[2]) ?? {};
      } else if (kind === 'textEntry' || kind === 'numeric') {
        answer.text = typeof entry[2] === 'string' ? entry[2] : '';
      }
      answers[slideId] = answer;
      // A sequence's answer is its order, shown as submitted.
      if (kind === 'sequence') order[slideId] = ids;
      // The choices submitted are the ones picked, unless saved otherwise.
      else if (ids.length && !selected[slideId]) selected[slideId] = ids;
    }
  }
  const placed: Record<string, Record<string, string>> = {};
  for (const [slideId, code] of Object.entries(saved.pl ?? {})) {
    const pairs = fromPairs(slideId, code);
    if (pairs && !answers[slideId]) placed[slideId] = pairs;
  }
  for (const [slideId, answer] of Object.entries(answers)) {
    if (answer.placed) placed[slideId] = answer.placed;
  }
  const typed: Record<string, string> = {};
  for (const [slideId, text] of Object.entries(saved.ty ?? {})) {
    if (typeof text === 'string' && isQuestion(slideId) && !answers[slideId]) {
      typed[slideId] = text.slice(0, TYPED_LIMIT);
    }
  }
  for (const [slideId, answer] of Object.entries(answers)) {
    if (answer.text !== undefined) typed[slideId] = answer.text;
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
  for (const [slideId, code] of Object.entries(saved.o ?? {})) {
    if (order[slideId]) continue;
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
    draws: {},
    placed,
    typed,
    // Phase 5: timed quizzes' clocks, for timed result slides the course still has.
    clocks: Object.fromEntries(
      Object.entries(saved.k ?? {}).flatMap(([slideId, entry]) => {
        const timed = course.slides.some(
          (slide) => slide.id === slideId && slide.result?.timeLimit,
        );
        if (!timed || !Array.isArray(entry) || !Number.isFinite(entry[0])) return [];
        return [
          [
            slideId,
            {
              usedMs: Math.max(0, entry[0]) * 1000,
              ...(entry[1] === 1 ? { extended: true as const } : {}),
              ...(entry[2] === 1 ? { timedOut: true as const } : {}),
            },
          ],
        ];
      }),
    ),
    // Phase 5: tries used, for result slides the course still has.
    tries: Object.fromEntries(
      Object.entries(saved.t ?? {}).filter(
        ([slideId, count]) =>
          Number.isInteger(count) &&
          count > 0 &&
          course.slides.some((slide) => slide.id === slideId && slide.result),
      ),
    ),
  };
}

/** The quiz state without the quizzes that start again (their tries kept), with the draws. */
function restart(
  quiz: QuizState,
  left: (slideId: string) => boolean,
  results: ReadonlySet<string>,
  draws: Draws,
): QuizState {
  const keep = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([slideId]) => left(slideId)));
  const notRestarted = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([resultId]) => !results.has(resultId)));
  return {
    ...quiz,
    selected: keep(quiz.selected),
    answers: keep(quiz.answers),
    order: keep(quiz.order),
    placed: keep(quiz.placed),
    typed: keep(quiz.typed),
    results: notRestarted(quiz.results),
    clocks: notRestarted(quiz.clocks),
    draws,
  };
}

const serialize = (saved: Saved) => PREFIX + compressToEncodedURIComponent(JSON.stringify(saved));

/**
 * Over the LMS's limit, parts are left out one by one, least missed first (30 Nov): words typed
 * but not submitted, then items placed and choices picked but not submitted, objects' states,
 * the slides played through, the words of submitted typed answers (whether they were right is
 * kept), the layers shown and shuffled orders. The learner's place, what they have seen, the
 * results, tries, draws and clocks are never left out: the LMS has the completion and score.
 */
function withinLimit(saved: Saved, limit: number): string {
  let data = serialize(saved);
  const steps: Array<() => void> = [
    () => delete saved.q.ty,
    () => delete saved.q.pl,
    () => delete saved.q.ch,
    () => delete saved.os,
    () => delete saved.p,
    () => {
      for (const [slideId, entry] of Object.entries(saved.q.an ?? {})) {
        // Pairs stay; typed words go.
        if (entry.length === 3 && saved.q.an && !/^([0-9a-z]{2})*$/.test(entry[2])) {
          saved.q.an[slideId] = [entry[0], entry[1], ''];
        }
      }
    },
    () => {
      saved.ly = [];
    },
    () => delete saved.q.o,
  ];
  for (const step of steps) {
    if (data.length <= limit) break;
    step();
    data = serialize(saved);
  }
  return data;
}
