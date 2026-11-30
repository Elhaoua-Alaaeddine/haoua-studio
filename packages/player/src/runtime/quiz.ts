import {
  type Course,
  choicesAreRight,
  drawOfSlide,
  type Question,
  reportedResultId,
  resultQuestionIds,
  type Slide,
} from '@haoua/course-format';
import type { QuizClock } from './clock';
import type { Draws } from './draw';

export interface QuizAnswer {
  /** The choices submitted: one, or several for multiple response; none on a graded slide. */
  choiceIds: string[];
  correct: boolean;
}

/** A result slide's result (stage V: each result slide has its own). */
export interface QuizResult {
  /** Percent. */
  score: number;
  passed: boolean;
}

export interface QuizState {
  /** The choices picked on each question slide, by slide ID. */
  selected: Record<string, string[]>;
  /** Submitted answers, by question slide ID. They can't change until a retry. */
  answers: Record<string, QuizAnswer>;
  /**
   * The choice IDs of each shuffled question in the order this attempt shows them, by slide
   * ID: fixed once shown, kept for resume and across a language switch, new after a retry.
   */
  order: Record<string, string[]>;
  /** Submitted results, by result slide ID. */
  results: Record<string, QuizResult>;
  /**
   * Phase 5: what each draw slide drew this attempt, by its ID: kept for resume and across a
   * language switch, new after a retry.
   */
  draws: Draws;
  /**
   * Phase 5: how many times each result slide's results were submitted, by its ID: the tries
   * used, kept for resume and through "Try again".
   */
  tries: Record<string, number>;
  /** Phase 5: each timed result slide's clock this try, by its ID; kept for resume. */
  clocks: Record<string, QuizClock>;
}

export const EMPTY_QUIZ: QuizState = {
  selected: {},
  answers: {},
  order: {},
  results: {},
  draws: {},
  tries: {},
  clocks: {},
};

/**
 * Gives a shuffled question its own choice order the first time this attempt shows it.
 * `random` returns a number in [0, 1), as Math.random does; tests pass a fixed sequence.
 */
export function orderChoices(
  quiz: QuizState,
  slide: Slide | undefined,
  random: () => number,
): QuizState {
  const question = slide?.question;
  if (!slide || !question?.shuffle || quiz.order[slide.id]) return quiz;
  const ids = question.choices.map((choice) => choice.id);
  // Fisher–Yates: every order equally likely.
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const held = ids[i] as string;
    ids[i] = ids[j] as string;
    ids[j] = held;
  }
  return { ...quiz, order: { ...quiz.order, [slide.id]: ids } };
}

export function questionSlides(course: Course): Array<Slide & { question: Question }> {
  return course.slides.filter((slide): slide is Slide & { question: Question } => !!slide.question);
}

/**
 * Picks a choice, unless the question was already submitted. Multiple response turns the
 * choice on or off; the others pick just this one.
 */
export function select(quiz: QuizState, slide: Slide, choiceId: string): QuizState {
  if (quiz.answers[slide.id] || !slide.question) return quiz;
  const picked = quiz.selected[slide.id] ?? [];
  const next =
    slide.question.type !== 'multipleResponse'
      ? [choiceId]
      : picked.includes(choiceId)
        ? picked.filter((id) => id !== choiceId)
        : // In the authored order, so the LMS always gets the same response for the same answer.
          slide.question.choices
            .map((choice) => choice.id)
            .filter((id) => id === choiceId || picked.includes(id));
  return { ...quiz, selected: { ...quiz.selected, [slide.id]: next } };
}

/** Grades the picked choices. Returns null when nothing is picked or it was already submitted. */
export function submitAnswer(
  quiz: QuizState,
  slide: Slide,
): { quiz: QuizState; answer: QuizAnswer } | null {
  const question = slide.question;
  const choiceIds = quiz.selected[slide.id] ?? [];
  if (!question || question.type === 'graded' || !choiceIds.length || quiz.answers[slide.id]) {
    return null;
  }
  return answered(quiz, slide.id, { choiceIds, correct: choicesAreRight(question, choiceIds) });
}

/** A graded slide's answer (stage V), right or not as its conditions said. */
export function submitGraded(
  quiz: QuizState,
  slide: Slide,
  correct: boolean,
): { quiz: QuizState; answer: QuizAnswer } | null {
  if (slide.question?.type !== 'graded' || quiz.answers[slide.id]) return null;
  return answered(quiz, slide.id, { choiceIds: [], correct });
}

function answered(quiz: QuizState, slideId: string, answer: QuizAnswer) {
  return { quiz: { ...quiz, answers: { ...quiz.answers, [slideId]: answer } }, answer };
}

/**
 * The result slide a quiz action on this slide is about: the slide itself when it is a result
 * slide, or else the one reported to the LMS. Null when the course has none.
 */
export function resultFor(course: Course, slide: Slide | undefined): string | null {
  return slide?.result ? slide.id : reportedResultId(course);
}

/** The questions a result scores; with no result slide at all, every question. */
export function scoredQuestions(course: Course, resultId: string | null): string[] {
  return resultId
    ? resultQuestionIds(course, resultId)
    : questionSlides(course).map((slide) => slide.id);
}

/** Score in percent: points of correct answers over points of all the questions it scores. */
export function scorePercent(course: Course, quiz: QuizState, resultId: string | null): number {
  const scored = new Set(scoredQuestions(course, resultId));
  const questions = questionSlides(course).filter((slide) => scored.has(slide.id));
  const total = questions.reduce((sum, slide) => sum + slide.question.points, 0);
  if (total <= 0) return 0;
  const earned = questions.reduce(
    (sum, slide) => sum + (quiz.answers[slide.id]?.correct ? slide.question.points : 0),
    0,
  );
  return Math.round((earned / total) * 100);
}

export function submitResults(
  course: Course,
  quiz: QuizState,
  resultId: string | null,
): { quiz: QuizState; result: QuizResult } {
  const score = scorePercent(course, quiz, resultId);
  const result = { score, passed: score >= course.settings.quiz.passMarkPercent };
  const key = resultId ?? '';
  return {
    quiz: {
      ...quiz,
      results: { ...quiz.results, [key]: result },
      tries: { ...quiz.tries, [key]: (quiz.tries[key] ?? 0) + 1 },
    },
    result,
  };
}

/**
 * Phase 5: the tries a result slide has left, or null when it has no limit. Only submitted
 * results count, so a learner who leaves mid-quiz hasn't used a try.
 */
export function triesLeft(course: Course, quiz: QuizState, resultId: string | null): number | null {
  const limit = course.slides.find((slide) => slide.id === resultId)?.result?.attempts;
  if (!limit) return null;
  return Math.max(0, limit - (quiz.tries[resultId ?? ''] ?? 0));
}

/** "Try again" works: the course allows it and, with a limit, a try is left (Phase 5). */
export function canRetry(course: Course, quiz: QuizState, resultId: string | null): boolean {
  const left = triesLeft(course, quiz, resultId);
  return course.settings.quiz.allowRetry && (left === null || left > 0);
}

/** Clears the answers to a result's questions and the result itself, for a retry. */
export function clearResult(course: Course, quiz: QuizState, resultId: string | null): QuizState {
  const cleared = new Set(scoredQuestions(course, resultId));
  const keep = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => !cleared.has(id)));
  const { [resultId ?? '']: _gone, ...results } = quiz.results;
  // A draw whose questions start again draws again (Phase 5).
  const redraw = new Set([...cleared].map(drawOfSlide).filter((id) => id !== null));
  return {
    selected: keep(quiz.selected),
    answers: keep(quiz.answers),
    order: keep(quiz.order),
    results,
    draws: Object.fromEntries(Object.entries(quiz.draws).filter(([id]) => !redraw.has(id))),
    tries: quiz.tries,
    // A new try, a new clock (Phase 5).
    clocks: Object.fromEntries(
      Object.entries(quiz.clocks).filter(([id]) => id !== (resultId ?? '')),
    ),
  };
}

/**
 * The score the built-in Score variable shows: on a result slide its own, elsewhere the
 * reported one's; 0 until submitted.
 */
export function shownScore(course: Course, quiz: QuizState, slide: Slide | undefined): number {
  return quiz.results[resultFor(course, slide) ?? '']?.score ?? 0;
}
