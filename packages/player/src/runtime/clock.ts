import type { Course, Slide } from '@haoua/course-format';
import { jump } from './interpreter';
import { type QuizState, scoredQuestions } from './quiz';
import type { PlayerState } from './state';

// Time limits on a result slide's quiz (Phase 5, stage 5B3, ADR 0041).
//
// A result slide's clock starts at the first of its questions the learner reaches, and runs
// until its results are submitted or the time runs out. Only time with the course open counts:
// the time used is saved for resume, and a learner who closes the course and comes back has
// the time that was left (answer 5). "Try again" starts a new clock.

/** One result slide's clock, this try. */
export interface QuizClock {
  /** Time counted so far with the course open, in milliseconds. */
  usedMs: number;
  /** The learner took the extra time (WCAG 2.2.1): ten times the limit in all. */
  extended?: true;
  /** The time ran out: unanswered questions counted wrong, the result slide shown. */
  timedOut?: true;
}

/** How much more time "more time" gives: the limit becomes ten times as long. */
export const MORE_TIME_FACTOR = 10;
/** How long before the end the learner is offered more time (WCAG 2.2.1: at least 20 s). */
export const MORE_TIME_NOTICE_MS = 20_000;

function resultSlide(course: Course, resultId: string): Slide | undefined {
  return course.slides.find((slide) => slide.id === resultId && slide.result);
}

/** The time a result slide's quiz allows in all, in milliseconds, or null when untimed. */
export function limitMs(course: Course, resultId: string, clock?: QuizClock): number | null {
  const minutes = resultSlide(course, resultId)?.result?.timeLimit?.minutes;
  if (!minutes) return null;
  return minutes * 60_000 * (clock?.extended ? MORE_TIME_FACTOR : 1);
}

/** The timed result slides that score this slide's question. */
export function timedResultsFor(course: Course, slideId: string | undefined): string[] {
  if (!slideId) return [];
  return course.slides
    .filter((slide) => slide.result?.timeLimit)
    .map((slide) => slide.id)
    .filter((resultId) => scoredQuestions(course, resultId).includes(slideId));
}

/** A clock counts while it has started, its results aren't in and its time hasn't run out. */
export function clockRunning(quiz: QuizState, resultId: string): boolean {
  const clock = quiz.clocks[resultId];
  return !!clock && !clock.timedOut && !quiz.results[resultId];
}

/** Starts the clocks of the timed quizzes this slide belongs to, if they haven't started. */
export function startClocks(
  course: Course,
  quiz: QuizState,
  slideId: string | undefined,
): QuizState {
  const starting = timedResultsFor(course, slideId).filter(
    (resultId) => !quiz.clocks[resultId] && !quiz.results[resultId],
  );
  if (!starting.length) return quiz;
  const clocks = { ...quiz.clocks };
  for (const resultId of starting) clocks[resultId] = { usedMs: 0 };
  return { ...quiz, clocks };
}

/** Adds time counted with the course open to the running clocks. */
export function countTime(quiz: QuizState, elapsedMs: number): QuizState {
  if (elapsedMs <= 0) return quiz;
  const running = Object.keys(quiz.clocks).filter((resultId) => clockRunning(quiz, resultId));
  if (!running.length) return quiz;
  const clocks = { ...quiz.clocks };
  for (const resultId of running) {
    const clock = clocks[resultId] as QuizClock;
    clocks[resultId] = { ...clock, usedMs: clock.usedMs + elapsedMs };
  }
  return { ...quiz, clocks };
}

/** The time left on a running clock, in milliseconds (never below 0), or null. */
export function timeLeftMs(course: Course, quiz: QuizState, resultId: string): number | null {
  if (!clockRunning(quiz, resultId)) return null;
  const clock = quiz.clocks[resultId] as QuizClock;
  const limit = limitMs(course, resultId, clock);
  return limit === null ? null : Math.max(0, limit - clock.usedMs);
}

/** The learner can still be offered more time on this clock. */
export function canAskForMoreTime(course: Course, quiz: QuizState, resultId: string): boolean {
  const clock = quiz.clocks[resultId];
  return (
    !!clock &&
    !clock.extended &&
    clockRunning(quiz, resultId) &&
    resultSlide(course, resultId)?.result?.timeLimit?.moreTime !== false
  );
}

export function extendClock(quiz: QuizState, resultId: string): QuizState {
  const clock = quiz.clocks[resultId];
  if (!clock || clock.extended) return quiz;
  return { ...quiz, clocks: { ...quiz.clocks, [resultId]: { ...clock, extended: true } } };
}

/**
 * The time ran out: the quiz's questions not yet submitted count as wrong, and the learner goes
 * to its result slide, whose own triggers submit the results as usual.
 */
export function timeUp(course: Course, state: PlayerState, resultId: string): PlayerState {
  const quiz = state.quiz;
  const clock = quiz.clocks[resultId];
  if (!clock || !clockRunning(quiz, resultId)) return state;
  const answers = { ...quiz.answers };
  for (const slideId of scoredQuestions(course, resultId)) {
    if (!answers[slideId]) answers[slideId] = { choiceIds: [], correct: false };
  }
  const timedOut = {
    ...state,
    quiz: {
      ...quiz,
      answers,
      clocks: { ...quiz.clocks, [resultId]: { ...clock, timedOut: true as const } },
    },
    // A feedback layer left open closes: the learner moves on.
    visibleLayers: [],
  };
  return jump(course, timedOut, { kind: 'slide', slideId: resultId });
}
