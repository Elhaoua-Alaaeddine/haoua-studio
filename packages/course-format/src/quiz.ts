import { parseNumber } from './digits';
import { foldedEqual } from './fold';
import type { Course, Question, QuestionDraw, QuestionType, Slide } from './types';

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
  // A draw slide (Phase 5) stands for the questions it draws; bank slides are never in place.
  const isQuestion = (slide: Slide) => (!!slide.question || !!slide.draw) && !slide.bankId;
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

// Question banks and draws (Phase 5, ADR 0041) ------------------------------------------------

/** The slides the learner goes through, in order: everything but bank slides. */
export function flowSlides(course: Course): Slide[] {
  return course.slides.filter((slide) => !slide.bankId);
}

/** A bank's question slides, in the bank's order. */
export function bankQuestions(course: Course, bankId: string): Slide[] {
  return course.slides.filter((slide) => slide.bankId === bankId && slide.question);
}

/** How many questions a draw gives: each bank's count, or all of it, never more than it has. */
export function drawSize(course: Course, draw: QuestionDraw): number {
  return draw.from.reduce((sum, part) => {
    const has = bankQuestions(course, part.bankId).length;
    return sum + Math.min(has, part.count ?? has);
  }, 0);
}

/**
 * The ID of a drawn question's place in the played course: the draw slide's ID and the place,
 * from 1. Stable whatever is drawn, so resume and "Try again" can jump to it.
 */
export function drawnSlideId(drawId: string, place: number): string {
  return `${drawId}-${place}`;
}

/** The draw slide a drawn question's place belongs to, or null for any other slide. */
export function drawOfSlide(slideId: string): string | null {
  const dash = slideId.lastIndexOf('-');
  return dash > 0 && /^\d+$/.test(slideId.slice(dash + 1)) ? slideId.slice(0, dash) : null;
}

// The new kinds of question (Phase 5, stage 5C, ADR 0041) ------------------------------------

/** The kinds answered with choices, picked: one, or several. */
export function choosesChoices(type: QuestionType): boolean {
  return type === 'multipleChoice' || type === 'trueFalse' || type === 'multipleResponse';
}

/** What a learner gave to a question of a new kind (Phase 5). */
export interface QuestionResponse {
  /** Sequence: the choices in the learner's order. */
  order?: readonly string[];
  /** Drag and drop and matching: each item's target, by their IDs. */
  placed?: Readonly<Record<string, string>>;
  /** Text entry and numeric: what was typed. */
  text?: string;
}

/**
 * Text entry: right when what is typed matches one of the answers in either language,
 * ignoring case, spaces at the ends and double spaces, Arabic diacritics and tatweel, the
 * alef forms, taa marbuta and haa, yaa and alef maksura, and Arabic-Indic and Persian digits.
 * "Exact answer" keeps all of that but case and the spaces.
 */
export function typedAnswerIsRight(question: Question, typed: string): boolean {
  if (!typed.trim()) return false;
  const options = { matchCase: false, exactArabic: question.exact === true };
  const answers = [...(question.answers?.en ?? []), ...(question.answers?.ar ?? [])];
  return answers.some((answer) => answer.trim() && foldedEqual(typed, answer, options));
}

/** Numeric: right when what is typed is a number in the right range (decision 35). */
export function numberIsRight(question: Question, typed: string): boolean {
  const value = parseNumber(typed);
  const range = question.numeric;
  return value !== null && !!range && value >= range.from && value <= range.to;
}

/**
 * A new kind's response, all or nothing (answer 7): every item on its own target (an item
 * with none, a distractor, left unplaced), every item in order, or the typed answer right.
 */
export function responseIsRight(question: Question, response: QuestionResponse): boolean {
  switch (question.type) {
    case 'dragDrop':
    case 'matching': {
      const pairs = question.pairs ?? {};
      if (!Object.keys(pairs).length) return false;
      return question.choices.every(
        (choice) => (response.placed?.[choice.id] ?? null) === (pairs[choice.id] ?? null),
      );
    }
    case 'sequence': {
      const order = response.order ?? [];
      return (
        order.length === question.choices.length &&
        question.choices.every((choice, index) => order[index] === choice.id)
      );
    }
    case 'textEntry':
      return typedAnswerIsRight(question, response.text ?? '');
    case 'numeric':
      return numberIsRight(question, response.text ?? '');
    default:
      return false;
  }
}

/** The question has a right answer to compare with: what the check before publishing asks. */
export function hasRightAnswer(question: Question): boolean {
  switch (question.type) {
    case 'dragDrop':
      return (question.targets?.length ?? 0) > 0 && Object.keys(question.pairs ?? {}).length > 0;
    case 'matching':
      return (
        question.choices.length > 0 &&
        question.choices.every((choice) => !!question.pairs?.[choice.id])
      );
    case 'sequence':
      return question.choices.length >= 2;
    case 'textEntry':
      return [...(question.answers?.en ?? []), ...(question.answers?.ar ?? [])].some((answer) =>
        answer.trim(),
      );
    case 'numeric':
      return !!question.numeric;
    case 'graded':
      return !!question.correctWhen?.conditions.length;
    default:
      return rightChoiceIds(question).length > 0;
  }
}
