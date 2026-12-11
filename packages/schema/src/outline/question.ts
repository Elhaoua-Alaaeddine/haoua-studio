import { LANGUAGES, type Language, plainText, type RichText } from '@haoua/course-format';
import { withoutChoiceLabel } from '../choice-label';
import type { CourseDoc } from '../course-doc';
import { readLocalized } from '../localized';
import { getEntity } from '../roots';
import type { Segment } from '../script';
import { makeQuestionOnSlide } from '../templates';
import {
  OUTLINE_QUESTION_TYPES,
  type OutlineQuestion,
  type OutlineQuestionType,
  type OutlineSlide,
  type OutlineSourced,
} from './format';
import type { OutlinePlan, PlannedOutlineText, TextRole } from './plan';
import { findText } from './plan';
import { findSpan } from './verbatim';

/**
 * A question marked on a content slide (stage AD, ADR 0044), by an assistant's outline or by
 * the Script tab's Make a question. Its words come only from the slide's script: every string
 * is found there by the verbatim rule, or the whole question is left out. Its right answer must
 * agree with the script where the script states one; where it doesn't, the author confirms it.
 */
export interface PlannedOutlineQuestion {
  type: OutlineQuestionType;
  prompt: PlannedOutlineText;
  /** Answers, or the items of drag and drop, matching and sequence. */
  choices: PlannedOutlineText[];
  /** The right answers, by place in `choices`. */
  right: number[];
  places: PlannedOutlineText[];
  /** Drag and drop and matching: each item and the place it goes, from 0. */
  pairs: Array<[number, number]>;
  answers: PlannedOutlineText[];
  number?: { from: number; to: number };
  matchBy?: 'drag' | 'dropdown';
  feedback: { correct?: PlannedOutlineText; incorrect?: PlannedOutlineText };
  /** The script states no right answer to hold it to: the author confirms it before building. */
  confirm: boolean;
  /** Every string was found in both languages, and the number in the script: it is built. */
  usable: boolean;
}

/** A question an outline marks on a content slide: more than the read-only "type". */
export function marksQuestion(slide: OutlineSlide): boolean {
  const question = slide.question as Partial<OutlineQuestion> | undefined;
  return !!question && typeof question === 'object' && question.prompt !== undefined;
}

const quote = (text: string) => `"${text}"`;
const MAX_CHOICES = 8;

/** Every string of a question, in order, with how the author refers to it. */
export function questionTexts(question: PlannedOutlineQuestion): PlannedOutlineText[] {
  return [
    question.prompt,
    ...question.choices,
    ...question.places,
    ...question.answers,
    ...(question.feedback.correct ? [question.feedback.correct] : []),
    ...(question.feedback.incorrect ? [question.feedback.incorrect] : []),
  ];
}

function isSourced(value: unknown): value is OutlineSourced {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as OutlineSourced).en === 'string' &&
    typeof (value as OutlineSourced).ar === 'string'
  );
}

/** Numbers written in a text, Western or Arabic-Indic digits. */
function numbersIn(text: string): number[] {
  const western = text.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
  return [...western.matchAll(/-?\d+(?:[.,]\d+)?/g)].map((match) =>
    Number(match[0].replace(',', '.')),
  );
}

// "Correct answer: B", or "Correct answers: A, C", as the importer reads it.
const CORRECT =
  /correct\s+answers?\s*[:\-–]?\s*\(?([A-F](?:\s*(?:,|and|&)\s*\(?[A-F](?![a-z]))*)(?![a-z])/i;
const CHOICE = /^\s*\(?([A-F])[.)]\s+(.*)$/;

/**
 * The right answers the slide's script states, by place in `choices`: its "Correct answer"
 * letters, matched to the choices by the script's own lettered lines. Null when the script
 * states none, or names a letter none of the choices has.
 */
function statedAnswer(segments: readonly Segment[], choices: readonly string[]): number[] | null {
  const lines = segments.flatMap((segment) => plainText(segment.text.en).split('\n'));
  const letters = lines
    .map((line) => CORRECT.exec(line)?.[1])
    .find(Boolean)
    ?.toUpperCase()
    .match(/[A-F]/g);
  if (!letters?.length) return null;
  const bodies = new Map<string, string>();
  for (const line of lines) {
    const match = CHOICE.exec(line);
    if (match?.[1] && match[2] && !bodies.has(match[1].toUpperCase())) {
      bodies.set(match[1].toUpperCase(), match[2]);
    }
  }
  const places: number[] = [];
  for (const letter of letters) {
    const body = bodies.get(letter);
    const place = body ? choices.findIndex((choice) => findSpan(choice, body) !== null) : -1;
    if (place < 0) return null;
    places.push(place);
  }
  return [...new Set(places)].sort((a, b) => a - b);
}

/**
 * Plans the question an outline marks on a content slide. Problems with its shape stop the
 * outline, as any other; strings not found in the script leave this question out, whole.
 */
export function planQuestion(
  slide: OutlineSlide,
  place: number,
  course: CourseDoc,
  slideId: string,
  segments: readonly Segment[],
  plan: OutlinePlan,
): PlannedOutlineQuestion | null {
  const at = `Slide ${place}, question`;
  const problem = (text: string) => plan.problems.push({ slide: place, text: `${at}: ${text}` });
  const question = slide.question as Partial<OutlineQuestion>;
  const before = plan.problems.length;

  if (segments.some((segment) => segment.kind === 'outcome')) {
    problem('this slide is a scenario. Leave its "question" out.');
    return null;
  }
  for (const key of [
    'points',
    'secondColumn',
    'layers',
    'table',
    'subtitle',
    'scrolling',
  ] as const) {
    if (slide[key] !== undefined) {
      problem(`a slide with a question has only its question. Leave "${key}" out.`);
    }
  }
  if (slide.graded !== undefined || slide.next !== undefined) {
    problem('a question is graded by Submit. Leave "graded" and "next" out.');
  }
  const type = question.type as OutlineQuestionType;
  if (!OUTLINE_QUESTION_TYPES.includes(type)) {
    problem(`"type" must be one of: ${OUTLINE_QUESTION_TYPES.map(quote).join(', ')}.`);
    return null;
  }
  if (!isSourced(question.prompt)) problem('"prompt" must have "en" and "ar", each a string.');
  const choices = Array.isArray(question.choices) ? question.choices : [];
  const places = Array.isArray(question.places) ? question.places : [];
  const answers = Array.isArray(question.answers) ? question.answers : [];
  for (const [name, list] of [
    ['choices', question.choices],
    ['places', question.places],
    ['answers', question.answers],
  ] as const) {
    if (list !== undefined && !Array.isArray(list)) problem(`"${name}" must be a list.`);
  }
  choices.forEach((choice, index) => {
    if (!isSourced(choice)) problem(`choice ${index + 1} must have "en" and "ar", each a string.`);
  });
  places.forEach((item, index) => {
    if (!isSourced(item)) problem(`place ${index + 1} must have "en" and "ar", each a string.`);
  });
  answers.forEach((item, index) => {
    if (!isSourced(item)) problem(`answer ${index + 1} must have "en" and "ar", each a string.`);
  });
  const right = choices.flatMap((choice, index) => (choice?.right === true ? [index] : []));
  const withChoices = type !== 'textEntry' && type !== 'numeric';
  if (withChoices && (choices.length < 2 || choices.length > MAX_CHOICES)) {
    problem(`a question of this type has 2 to ${MAX_CHOICES} "choices".`);
  }
  if (type === 'trueFalse' && choices.length !== 2) problem('true/false has exactly 2 "choices".');
  if ((type === 'multipleChoice' || type === 'trueFalse') && right.length !== 1) {
    problem('mark exactly one choice "right": true.');
  }
  if (type === 'multipleResponse' && right.length === 0) {
    problem('mark each right choice "right": true.');
  }
  if (!['multipleChoice', 'multipleResponse', 'trueFalse'].includes(type) && right.length) {
    problem(`"right" is for multiple choice, multiple response and true/false only.`);
  }
  const pairs: Array<[number, number]> = [];
  if (type === 'dragDrop' || type === 'matching') {
    if (places.length === 0 || places.length > MAX_CHOICES) {
      problem(`drag and drop and matching need 1 to ${MAX_CHOICES} "places".`);
    }
    choices.forEach((choice, index) => {
      const target = choice?.place;
      if (target === undefined) {
        if (type === 'matching') problem(`choice ${index + 1} needs its "place", from 1.`);
        return;
      }
      if (!Number.isInteger(target) || target < 1 || target > places.length) {
        problem(`choice ${index + 1}: "place" is a number from 1 to ${places.length}.`);
        return;
      }
      pairs.push([index, target - 1]);
    });
    if (type === 'dragDrop' && pairs.length === 0) {
      problem('give at least one choice the "place" it goes.');
    }
  } else if (places.length) {
    problem('"places" are for drag and drop and matching only.');
  }
  if (type === 'textEntry' && answers.length === 0) problem('text entry needs "answers".');
  if (type !== 'textEntry' && answers.length) problem('"answers" are for text entry only.');
  const number = question.number;
  if (type === 'numeric') {
    if (
      !number ||
      typeof number.from !== 'number' ||
      typeof number.to !== 'number' ||
      !Number.isFinite(number.from) ||
      !Number.isFinite(number.to) ||
      number.from > number.to
    ) {
      problem('numeric needs "number": { "from": …, "to": … }, from no more than to.');
    }
  } else if (number !== undefined) {
    problem('"number" is for numeric questions only.');
  }
  if (
    question.matchBy !== undefined &&
    (type !== 'matching' || !['drag', 'dropdown'].includes(question.matchBy))
  ) {
    problem('"matchBy" is "drag" or "dropdown", for matching only.');
  }
  const feedback = question.feedback;
  for (const which of ['correct', 'incorrect'] as const) {
    if (feedback?.[which] !== undefined && !isSourced(feedback[which])) {
      problem(`"feedback" "${which}" must have "en" and "ar", each a string.`);
    }
  }
  if (plan.problems.length > before) return null;

  // Every string, found in the slide's script; the misses are listed as for any text.
  const titles = readLocalized(getEntity(course.slide(slideId), 'title'));
  const misses = plan.misses.length;
  const find = (role: TextRole, index: number, label: string, text: OutlineSourced) =>
    findText(
      {
        role,
        index,
        label,
        typed: { en: text.en, ar: text.ar },
        ...(typeof text.source === 'string' ? { source: text.source } : {}),
      },
      segments,
      titles,
      `${at}, ${label}`,
      place,
      plan,
    );
  const planned: PlannedOutlineQuestion = {
    type,
    prompt: find('prompt', 0, 'prompt', question.prompt as OutlineSourced),
    // A choice's label ("A. ", "أ- ") isn't part of it (Session 3), even copied from the script.
    choices: choices.map((choice, index) =>
      find('choice', index, `choice ${index + 1}`, {
        ...choice,
        en: withoutChoiceLabel(choice.en, 'en'),
        ar: withoutChoiceLabel(choice.ar, 'ar'),
      }),
    ),
    right,
    places: places.map((item, index) => find('place', index, `place ${index + 1}`, item)),
    pairs,
    answers: answers.map((item, index) => find('answer', index, `answer ${index + 1}`, item)),
    ...(type === 'numeric' && number ? { number: { from: number.from, to: number.to } } : {}),
    ...(type === 'matching' ? { matchBy: question.matchBy ?? 'drag' } : {}),
    feedback: {
      ...(feedback?.correct
        ? { correct: find('feedback', 0, 'feedback if right', feedback.correct) }
        : {}),
      ...(feedback?.incorrect
        ? { incorrect: find('feedback', 1, 'feedback if wrong', feedback.incorrect) }
        : {}),
    },
    confirm: true,
    usable: true,
  };
  // A numeric question's number must be in the script too.
  if (planned.number) {
    const written = segments.flatMap((segment) =>
      LANGUAGES.flatMap((language) => numbersIn(plainText(segment.text[language]))),
    );
    for (const value of new Set([planned.number.from, planned.number.to])) {
      if (!written.includes(value)) {
        plan.misses.push({
          slide: place,
          text: `${at}, number: ${value} isn't in the slide's script. The number must be the script's.`,
        });
      }
    }
  }
  planned.usable =
    plan.misses.length === misses &&
    questionTexts(planned).every((text) => LANGUAGES.every((language) => text.found[language]));
  if (!planned.usable) {
    plan.misses.push({
      slide: place,
      text: `${at}: left out whole, because some of its words aren't in the script (above). A question is built only when every word is the script's.`,
    });
    return planned;
  }
  // The right answer, held to the script where the script states one.
  if (type === 'multipleChoice' || type === 'multipleResponse' || type === 'trueFalse') {
    const stated = statedAnswer(
      segments,
      planned.choices.map((choice) => choice.typed.en),
    );
    if (stated) {
      const agrees =
        stated.length === right.length && stated.every((index, i) => right[i] === index);
      if (!agrees) {
        const named = (indexes: number[]) =>
          indexes.map((index) => quote(planned.choices[index]?.typed.en ?? '')).join(' and ');
        problem(
          `the script says the right answer is ${named(stated)}, not ${named(right)}. Mark the script's right answer.`,
        );
        return null;
      }
      planned.confirm = false;
    }
  }
  return planned;
}

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

function richOf(text: PlannedOutlineText, language: Language): RichText {
  const found = text.found[language];
  return found?.rich ?? paragraph(found?.exact ?? '');
}

function exactOf(text: PlannedOutlineText, language: Language): string {
  return text.found[language]?.exact ?? '';
}

export interface BuiltQuestionText {
  text: PlannedOutlineText;
  layerId: string;
  objectId: string | null;
}

/**
 * Builds a planned question on its slide, which becomes a question slide in place: the
 * script's words in the question box, the choices and places, the right answer, and feedback
 * on the Correct and Incorrect layers, heard there. A question left out builds nothing.
 */
export function buildQuestion(
  course: CourseDoc,
  slideId: string,
  question: PlannedOutlineQuestion,
): BuiltQuestionText[] {
  const base = course.baseLayerId(slideId);
  if (!question.usable) {
    return questionTexts(question).map((text) => ({ text, layerId: base, objectId: null }));
  }
  const parts = makeQuestionOnSlide(course, slideId, question.type);
  const built: BuiltQuestionText[] = [];
  for (const language of LANGUAGES) {
    course.setRichText(
      { slideId, layerId: base, objectId: parts.prompt },
      language,
      richOf(question.prompt, language),
    );
  }
  built.push({ text: question.prompt, layerId: base, objectId: parts.prompt });

  if (question.choices.length) {
    // The template's first choices give way to the script's.
    let choices = course.choiceIds(slideId);
    if (question.type !== 'trueFalse') {
      while (choices.length > question.choices.length) {
        course.removeChoice(slideId, choices[choices.length - 1] as string);
        choices = course.choiceIds(slideId);
      }
      while (choices.length < question.choices.length) {
        course.addChoice(slideId, {});
        choices = course.choiceIds(slideId);
      }
    }
    question.choices.forEach((choice, index) => {
      const id = choices[index];
      if (!id) return;
      for (const language of LANGUAGES) {
        course.setChoiceText(slideId, id, language, exactOf(choice, language));
      }
      built.push({ text: choice, layerId: base, objectId: parts.choices });
    });
    const rightIds = question.right.flatMap((index) => choices[index] ?? []);
    if (question.type === 'multipleResponse') {
      course.updateQuestion(slideId, { correctChoiceIds: rightIds });
    } else if (rightIds[0]) {
      course.updateQuestion(slideId, { correctChoiceId: rightIds[0] });
    }
  }
  if (question.places.length) {
    let targets = course.targetIds(slideId);
    while (targets.length > question.places.length) {
      course.removeTarget(slideId, targets[targets.length - 1] as string);
      targets = course.targetIds(slideId);
    }
    while (targets.length < question.places.length) {
      course.addTarget(slideId, {});
      targets = course.targetIds(slideId);
    }
    question.places.forEach((item, index) => {
      const id = targets[index];
      if (!id) return;
      for (const language of LANGUAGES) {
        course.setTargetText(slideId, id, language, exactOf(item, language));
      }
      built.push({ text: item, layerId: base, objectId: parts.choices });
    });
    const choices = course.choiceIds(slideId);
    course.updateQuestion(slideId, {
      pairs: Object.fromEntries(
        question.pairs.flatMap(([item, target]) => {
          const itemId = choices[item];
          const targetId = targets[target];
          return itemId && targetId ? [[itemId, targetId]] : [];
        }),
      ),
      ...(question.matchBy ? { matchBy: question.matchBy } : {}),
    });
  }
  if (question.answers.length) {
    course.updateQuestion(slideId, {
      answers: Object.fromEntries(
        LANGUAGES.map((language) => [
          language,
          question.answers.map((answer) => exactOf(answer, language)),
        ]),
      ) as Record<Language, string[]>,
    });
    for (const answer of question.answers) {
      built.push({ text: answer, layerId: base, objectId: parts.choices });
    }
  }
  if (question.number) course.updateQuestion(slideId, { numeric: question.number });

  // Feedback from the script on its layer, and heard there.
  for (const [which, layerId] of [
    ['correct', parts.correct],
    ['incorrect', parts.incorrect],
  ] as const) {
    const text = question.feedback[which];
    if (!text) continue;
    const box = course
      .objectIds(slideId, layerId)
      .find((id) => course.object(slideId, layerId, id).get('name') === 'Feedback');
    if (box) {
      for (const language of LANGUAGES) {
        course.setRichText({ slideId, layerId, objectId: box }, language, richOf(text, language));
      }
    }
    const code = text.found.en?.code ?? text.found.ar?.code;
    const segment = code ? course.segments(slideId).find((each) => each.code === code) : undefined;
    if (segment) course.setSegmentLayer(segment.id, layerId);
    built.push({ text, layerId, objectId: box ?? null });
  }
  return built;
}
