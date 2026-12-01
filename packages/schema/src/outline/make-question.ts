import { LANGUAGES, type Language, plainText } from '@haoua/course-format';
import type { CourseDoc } from '../course-doc';
import type { Segment } from '../script';
import { numericAnswer } from '../script-import/markers';
import {
  OUTLINE_FORMAT,
  OUTLINE_VERSION,
  type OutlineQuestion,
  type OutlineQuestionType,
  type OutlineSourced,
} from './format';

/**
 * "Make a question" (stage AD, ADR 0044): the parts of a slide's script the author marked in
 * the Script tab's role menu, written as a one-slide outline with a question, as Make a reveal
 * writes its reveal. The outline's checker and builder do the rest, so every word is the
 * script's and the slide becomes a question in place, in one undo step.
 */
export type MadeQuestion =
  | {
      outline: unknown;
      /** The kinds of question these parts can make, the first the likeliest. */
      types: OutlineQuestionType[];
      type: OutlineQuestionType;
      /** The items' words and the places' words, in English, for the preview's choices. */
      items: string[];
      places: string[];
      /** Drag and drop and matching: where each item goes, by place (from 0), or null. */
      pairs: Array<number | null>;
      /** The right answers, by place among the items. */
      right: number[];
    }
  | {
      problem: 'notContent' | 'scenario' | 'noQuestion' | 'severalQuestions' | 'noAnswers';
    };

export interface QuestionChoice {
  type?: OutlineQuestionType;
  pairs?: Array<number | null>;
  /**
   * The right answers, by place among the items, as ticked in the preview: answers written in
   * one part of the script can't each be marked in the role menu.
   */
  right?: number[];
}

const LETTER: Record<Language, RegExp> = {
  en: /^\s*\(?[A-F][.)]\s+/,
  ar: /^\s*\(?[أبجدهو]\s*[-.)–]\s*/,
};

/** A part's lines in each language, without empty ones. */
function lines(segment: Segment): Record<Language, string[]> {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      plainText(segment.text[language])
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    ]),
  ) as Record<Language, string[]>;
}

/**
 * The strings a part gives: one per line when both languages have as many lines (several
 * answers in one paragraph), else the whole part. Answers lose their letters ("A. ").
 */
function strings(segment: Segment, letters: boolean): OutlineSourced[] {
  const text = lines(segment);
  const clean = (line: string, language: Language) =>
    letters ? line.replace(LETTER[language], '') : line;
  if (text.en.length > 1 && text.en.length === text.ar.length) {
    return text.en.map((line, index) => ({
      en: clean(line, 'en'),
      ar: clean(text.ar[index] ?? '', 'ar'),
      source: segment.code,
    }));
  }
  return [
    {
      en: text.en.map((line) => clean(line, 'en')).join('\n'),
      ar: text.ar.map((line) => clean(line, 'ar')).join('\n'),
      source: segment.code,
    },
  ];
}

export function questionOutline(
  course: CourseDoc,
  slideId: string,
  choice: QuestionChoice = {},
): MadeQuestion {
  if (course.slide(slideId).get('kind') !== 'content' || course.bankOf(slideId)) {
    return { problem: 'notContent' };
  }
  const segments = course.segments(slideId);
  if (segments.some((segment) => segment.kind === 'outcome')) return { problem: 'scenario' };
  const prompts = segments.filter((segment) => segment.kind === 'question');
  if (prompts.length === 0) return { problem: 'noQuestion' };
  if (prompts.length > 1) return { problem: 'severalQuestions' };
  const [prompt] = prompts;
  const items = segments
    .filter((segment) => segment.kind === 'choice' || segment.kind === 'rightChoice')
    .flatMap((segment) =>
      strings(segment, true).map((text) => ({ ...text, right: segment.kind === 'rightChoice' })),
    );
  const places = segments
    .filter((segment) => segment.kind === 'target')
    .flatMap((segment) => strings(segment, true));
  const answers = segments
    .filter((segment) => segment.kind === 'answer')
    .flatMap((segment) => strings(segment, false));
  const feedback = (kind: 'feedbackCorrect' | 'feedbackIncorrect') => {
    const segment = segments.find((each) => each.kind === kind);
    return segment ? strings(segment, false)[0] : undefined;
  };

  // What these parts can make, the likeliest first.
  const right = (
    choice.right ?? items.flatMap((item, index) => (item.right ? [index] : []))
  ).filter((index) => index >= 0 && index < items.length);
  const number = answers.length ? numericAnswer(answers[0]?.en ?? '') : null;
  let types: OutlineQuestionType[];
  if (answers.length) types = number ? ['numeric', 'textEntry'] : ['textEntry'];
  else if (places.length && items.length) types = ['dragDrop', 'matching'];
  else if (items.length >= 2) {
    // With several right answers, multiple response first; with none marked yet, a sequence
    // is possible too, and the preview asks which are right.
    const choices: OutlineQuestionType[] =
      right.length > 1
        ? ['multipleResponse', 'multipleChoice']
        : ['multipleChoice', 'multipleResponse'];
    types = [
      ...choices,
      ...(items.length === 2 ? (['trueFalse'] as const) : []),
      ...(right.length === 0 ? (['sequence'] as const) : []),
    ];
  } else return { problem: 'noAnswers' };
  const type =
    choice.type && types.includes(choice.type) ? choice.type : (types[0] as OutlineQuestionType);

  const placed = type === 'dragDrop' || type === 'matching';
  const pairs = items.map((_, index) => {
    const chosen = choice.pairs?.[index];
    if (chosen !== undefined) return chosen !== null && chosen < places.length ? chosen : null;
    if (type === 'matching') return Math.min(index, places.length - 1);
    return index < places.length ? index : null;
  });
  const question: OutlineQuestion = {
    type,
    prompt: strings(prompt as Segment, false)[0] as OutlineSourced,
    ...(type !== 'textEntry' && type !== 'numeric'
      ? {
          choices: items.map(({ right: _role, ...text }, index) => ({
            ...text,
            ...(right.includes(index) &&
            ['multipleChoice', 'multipleResponse', 'trueFalse'].includes(type)
              ? { right: true }
              : {}),
            ...(placed && pairs[index] !== null ? { place: (pairs[index] as number) + 1 } : {}),
          })),
        }
      : {}),
    ...(placed ? { places } : {}),
    ...(type === 'textEntry' ? { answers } : {}),
    ...(type === 'numeric' && number ? { number } : {}),
  };
  const correct = feedback('feedbackCorrect');
  const incorrect = feedback('feedbackIncorrect');
  if (correct || incorrect) {
    question.feedback = { ...(correct ? { correct } : {}), ...(incorrect ? { incorrect } : {}) };
  }
  return {
    types,
    type,
    items: items.map((item) => item.en),
    places: places.map((item) => item.en),
    pairs,
    right,
    outline: {
      format: OUTLINE_FORMAT,
      version: OUTLINE_VERSION,
      slides: [{ id: slideId, layout: 'custom', question }],
    },
  };
}
