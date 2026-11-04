import type { Course } from '@haoua/course-format';
import { scoredQuestions } from './quiz';
import type { PlayerState } from './state';

/**
 * Quiz review (stage V, ADR 0026): the learner goes through a result slide's questions with
 * their answers, which can't change. Next and Previous move through the questions; Next after
 * the last goes back to the result slide, and so does any other way off them.
 */
export interface Review {
  /** The result slide whose questions are reviewed. */
  resultId: string;
}

/** The questions under review, in course order. */
export function reviewedQuestions(course: Course, review: Review): string[] {
  return scoredQuestions(course, review.resultId);
}

/** True while the learner reviews and is on one of the questions. */
export function inReview(course: Course, state: PlayerState): boolean {
  const slide = course.slides[state.slideIndex];
  return !!state.review && !!slide && reviewedQuestions(course, state.review).includes(slide.id);
}

/**
 * Where Next (1) or Previous (-1) goes in review: the next or previous question, the result
 * slide after the last, nowhere before the first.
 */
export function reviewStep(course: Course, state: PlayerState, step: 1 | -1): string | null {
  if (!state.review) return null;
  const questions = reviewedQuestions(course, state.review);
  const at = questions.indexOf(course.slides[state.slideIndex]?.id ?? '');
  if (at < 0) return null;
  return questions[at + step] ?? (step === 1 ? state.review.resultId : null);
}
