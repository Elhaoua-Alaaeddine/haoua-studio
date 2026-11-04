import type { Course, Question, Slide } from './types';

// Quiz rules the player, the schema and the editor share (stage V, ADR 0026).

/** The right choices: one for multiple choice and true/false, any number for multiple response. */
export function rightChoiceIds(question: Question): string[] {
  if (question.type === 'graded') return [];
  if (question.type === 'multipleResponse') {
    const ids = new Set(question.choices.map((choice) => choice.id));
    return (question.correctChoiceIds ?? []).filter((id) => ids.has(id));
  }
  return question.correctChoiceId ? [question.correctChoiceId] : [];
}

/** Multiple response is right only with every right choice and no other, as in Storyline. */
export function choicesAreRight(question: Question, chosen: readonly string[]): boolean {
  const right = rightChoiceIds(question);
  return (
    right.length > 0 && chosen.length === right.length && right.every((id) => chosen.includes(id))
  );
}

/**
 * The question slides a result slide scores, in course order: the ones it lists, or without a
 * list, the ones after the result slide before it (or the course's start) and before it.
 */
export function resultQuestionIds(course: Course, resultSlideId: string): string[] {
  const at = course.slides.findIndex((slide) => slide.id === resultSlideId);
  const result = course.slides[at]?.result;
  if (!result) return [];
  const isQuestion = (slide: Slide) => !!slide.question;
  if (result.questions) {
    const chosen = new Set(result.questions);
    return course.slides
      .filter((slide) => isQuestion(slide) && chosen.has(slide.id))
      .map((s) => s.id);
  }
  let from = at - 1;
  while (from >= 0 && !course.slides[from]?.result) from--;
  return course.slides
    .slice(from + 1, at)
    .filter(isQuestion)
    .map((slide) => slide.id);
}

/** The result slide whose result goes to the LMS: the one chosen, or the last. */
export function reportedResultId(course: Course): string | null {
  const results = course.slides.filter((slide) => slide.result);
  const chosen = course.settings.quiz.reportedResultId;
  if (chosen && results.some((slide) => slide.id === chosen)) return chosen;
  return results.at(-1)?.id ?? null;
}
