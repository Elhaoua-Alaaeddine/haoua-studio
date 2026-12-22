import {
  BUILT_IN_VARIABLES,
  type Course,
  type Language,
  type LastingState,
  type VariableValue,
} from '@haoua/course-format';
import { EMPTY_QUIZ, type QuizState, shownScore } from './quiz';
import type { Review } from './review';

/** Everything that changes while a learner plays a course. Plain data, so it can be saved for resume. */
export interface PlayerState {
  /** The layout the learner's language plays in: English, or Arabic for right to left. */
  language: Language;
  /**
   * Added languages (ADR 0053): the language the learner is in when it is an added one, played
   * in `language`'s place. Absent in English and Arabic.
   */
  languageId?: string;
  slideIndex: number;
  /** Named layers shown on the current slide, in the order they were shown. */
  visibleLayers: string[];
  /** Objects shown (true) or hidden (false) by triggers on the current slide. */
  objectVisibility: Record<string, boolean>;
  /** User variables by ID. Built-ins are derived, not stored. */
  variables: Record<string, VariableValue>;
  /** Slide IDs the learner has reached, in first-visit order. */
  visited: string[];
  quiz: QuizState;
  /** Captions on (the CC button), for the rest of the course (stage N). */
  captions: boolean;
  /** The course's music muted by the learner, for the rest of the course (stage U). */
  musicMuted: boolean;
  /**
   * Slides whose own timeline has played to its end (stage U): the seekbar moves freely on
   * them. Kept for resume (user, 4 Nov), so finished slides needn't be watched again.
   */
  played: string[];
  /**
   * Objects not in their normal state, by ID (stage Q): selected, visited or disabled. Kept
   * when the learner leaves the slide and comes back, as Storyline does, and for resume.
   */
  objectStates: Record<string, Exclude<LastingState, 'normal'>>;
  /**
   * Stage V: going through a result slide's questions with the learner's answers. Not kept
   * for resume: a learner who comes back is on the slide they left, out of review.
   */
  review: Review | null;
  /**
   * Stage W: how each slide whose revisit is "resume" was left: its shown layers and what
   * triggers showed or hid. Not kept for resume: it lasts the visit.
   */
  slideMemory: Record<string, { layers: string[]; visibility: Record<string, boolean> }>;
}

export function initialState(
  course: Course,
  options: { language?: Language; slideId?: string } = {},
): PlayerState {
  const start = Math.max(
    0,
    course.slides.findIndex((slide) => slide.id === options.slideId),
  );
  const first = course.slides[start];
  return {
    language: options.language ?? course.settings.defaultLanguage,
    slideIndex: start,
    visibleLayers: [],
    objectVisibility: {},
    variables: Object.fromEntries(course.variables.map((v) => [v.id, v.defaultValue])),
    visited: first ? [first.id] : [],
    quiz: EMPTY_QUIZ,
    captions: false,
    musicMuted: false,
    played: [],
    objectStates: {},
    review: null,
    slideMemory: {},
  };
}

/** Share of slides visited, 0 to 100. */
export function progressPercent(course: Course, state: PlayerState): number {
  if (course.slides.length === 0) return 0;
  return Math.round((state.visited.length / course.slides.length) * 100);
}

/** A variable's current value, including the built-ins the player derives. */
export function variableValue(
  course: Course,
  state: PlayerState,
  id: string,
): VariableValue | undefined {
  switch (id) {
    case BUILT_IN_VARIABLES.language:
      return state.languageId ?? state.language;
    case BUILT_IN_VARIABLES.score:
      return shownScore(course, state.quiz, course.slides[state.slideIndex]);
    case BUILT_IN_VARIABLES.progress:
      return progressPercent(course, state);
    default:
      return state.variables[id];
  }
}
