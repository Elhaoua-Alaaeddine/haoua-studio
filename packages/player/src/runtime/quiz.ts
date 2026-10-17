import type { Course, Question, Slide } from '@haoua/course-format';

export interface QuizAnswer {
  choiceId: string;
  correct: boolean;
}

export interface QuizState {
  /** The choice picked on each question slide, by slide ID. */
  selected: Record<string, string>;
  /** Submitted answers, by question slide ID. They can't change until a retry. */
  answers: Record<string, QuizAnswer>;
  /**
   * The choice IDs of each shuffled question in the order this attempt shows them, by slide
   * ID: fixed once shown, kept for resume and across a language switch, new after a retry.
   */
  order: Record<string, string[]>;
  /** Percent, once results are submitted. */
  score: number | null;
  passed: boolean | null;
}

export const EMPTY_QUIZ: QuizState = {
  selected: {},
  answers: {},
  order: {},
  score: null,
  passed: null,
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

/** Picks a choice, unless the question was already submitted. */
export function select(quiz: QuizState, slideId: string, choiceId: string): QuizState {
  if (quiz.answers[slideId]) return quiz;
  return { ...quiz, selected: { ...quiz.selected, [slideId]: choiceId } };
}

/** Grades the picked choice. Returns null when nothing is picked or it was already submitted. */
export function submitAnswer(
  quiz: QuizState,
  slide: Slide,
): { quiz: QuizState; answer: QuizAnswer } | null {
  const question = slide.question;
  const choiceId = quiz.selected[slide.id];
  if (!question || !choiceId || quiz.answers[slide.id]) return null;
  const answer = { choiceId, correct: choiceId === question.correctChoiceId };
  return { quiz: { ...quiz, answers: { ...quiz.answers, [slide.id]: answer } }, answer };
}

/** Score in percent: points of correct answers over points of all questions in the course. */
export function scorePercent(course: Course, quiz: QuizState): number {
  const questions = questionSlides(course);
  const total = questions.reduce((sum, slide) => sum + slide.question.points, 0);
  if (total <= 0) return 0;
  const earned = questions.reduce(
    (sum, slide) => sum + (quiz.answers[slide.id]?.correct ? slide.question.points : 0),
    0,
  );
  return Math.round((earned / total) * 100);
}

export function submitResults(course: Course, quiz: QuizState): QuizState {
  const score = scorePercent(course, quiz);
  return { ...quiz, score, passed: score >= course.settings.quiz.passMarkPercent };
}
