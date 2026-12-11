import {
  type Language,
  type LocalizedText,
  parseNumber,
  type RichText,
} from '@haoua/course-format';
import { cellLines, type ScriptLine, withoutStart } from './lines';
import type { SegmentDraft } from './pair';
import type { PlannedQuestion, PlannedSlide, ScriptIssue } from './plan';
import { linesToRich, type Placeholders } from './rich';
import type { WordTable } from './word';
/** "Review Quiz" on a result slide (stage V), in either language. */
export const REVIEW_QUIZ = /review\s+(?:the\s+)?quiz|مراجعة\s+(?:الاختبار|الإجابات)/i;

import { withoutChoiceLabel } from '../choice-label';

/**
 * The writing convention (stage K, user 21 Oct): a marker starts a line, the same ASCII
 * marker in both columns. A script that uses `[SLIDE]` imports strictly by its markers:
 * - `[SLIDE] Title` starts a slide;
 * - `[SCREEN]` on-screen text and `[VO]` narration, each for the lines after it;
 * - `[Q]`, `[A]`, `[B]`… and `[CORRECT] B` a question;
 * - `[SCENARIO]`, `[OPTION A]` and `[OUTCOME A]` a scenario;
 * - `[PASS] 80%` the pass mark;
 * - `[ATTEMPTS] 2` on the results slide, the tries allowed (Phase 5);
 * - `[TIME] 10` on the results slide, the quiz's time limit in minutes (Phase 5);
 * - `[TYPE] matching` a question's kind (Phase 5: drag and drop, matching, sequence, text entry,
 *   numeric), with `[1]`, `[2]`… for places or matches, `[CORRECT] A=1, B=2` for where items
 *   go, and `[ANSWER]` for a typed answer or a number;
 * - `[BANK] Name, draw 5` a question's bank (Phase 5): the bank's questions are drawn where
 *   its first question was, 5 of them (all without a number).
 * Slides pair by order in each column; within a slide, both languages must use the same
 * markers in the same order, or the slide is kept whole and listed.
 */
/** The markers the importer reads, by name; A stands for every answer letter (A to F). */
export const MARKER_NAMES = [
  'SLIDE',
  'SCREEN',
  'VO',
  'Q',
  'A',
  'CORRECT',
  'SCENARIO',
  'OPTION',
  'OUTCOME',
  'PASS',
  'ATTEMPTS',
  'TIME',
  'BANK',
  'TYPE',
  'ANSWER',
] as const;

const MARKER =
  /^\s*\[\s*(SLIDE|SCREEN|VO|Q|CORRECT|SCENARIO|PASS|ATTEMPTS|TIME|BANK|TYPE|ANSWER|[1-9]|OPTION\s+[A-F]|OUTCOME\s+[A-F]|[A-F])\s*\]\s*/i;

type Marker = string;

interface Section {
  marker: Marker;
  /** The marker's own line, without the marker; then the lines after it. */
  lines: ScriptLine[];
}

interface MarkedSlide {
  title: string;
  sections: Section[];
  /** Lines before the first marker, after `[SLIDE]`. */
  unmarked: ScriptLine[];
}

function markerOf(line: ScriptLine): { marker: Marker; rest: ScriptLine | null } | null {
  const match = line.text.match(MARKER);
  if (!match) return null;
  const marker = (match[1] ?? '').toUpperCase().replace(/\s+/g, ' ');
  const rest = withoutStart(line, match[0].length);
  return { marker, rest: rest.text ? rest : null };
}

/** True when the script uses the convention: a line starting with `[SLIDE]`. */
export function usesMarkers(table: WordTable): boolean {
  return table.rows.some((row) =>
    row.some((cell) => cellLines(cell).some((line) => markerOf(line)?.marker === 'SLIDE')),
  );
}

function slidesOf(lines: readonly ScriptLine[]): MarkedSlide[] {
  const slides: MarkedSlide[] = [];
  for (const line of lines) {
    const found = markerOf(line);
    if (found?.marker === 'SLIDE') {
      slides.push({ title: found.rest?.text ?? '', sections: [], unmarked: [] });
      continue;
    }
    const slide = slides[slides.length - 1];
    if (!slide) continue;
    if (found) slide.sections.push({ marker: found.marker, lines: found.rest ? [found.rest] : [] });
    else {
      const section = slide.sections[slide.sections.length - 1];
      if (section) section.lines.push(line);
      else slide.unmarked.push(line);
    }
  }
  return slides;
}

const text = (lines: readonly ScriptLine[]) =>
  lines
    .map((line) => line.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

export interface MarkedPlan {
  slides: PlannedSlide[];
  passMark: number | null;
}

export function planMarked(
  table: WordTable,
  columns: { en: number; ar: number },
  placeholdersFor: (slide: number) => Placeholders,
  issues: ScriptIssue[],
): MarkedPlan {
  const column = (index: number) => table.rows.flatMap((row) => cellLines(row[index] ?? []));
  const en = slidesOf(column(columns.en));
  const ar = slidesOf(column(columns.ar));
  if (en.length !== ar.length) issues.push({ kind: 'slidesDiffer', en: en.length, ar: ar.length });
  const slides: PlannedSlide[] = [];
  let passMark: number | null = null;
  const empty: MarkedSlide = { title: '', sections: [], unmarked: [] };

  for (let index = 0; index < Math.max(en.length, ar.length); index++) {
    const number = index + 1;
    const left = en[index] ?? empty;
    const right = ar[index] ?? empty;
    const placeholders = placeholdersFor(number);
    const rich = (lines: readonly ScriptLine[]) => linesToRich(lines, placeholders);
    const title: LocalizedText = { en: left.title, ar: right.title };
    if (left.unmarked.length || right.unmarked.length)
      issues.push({ kind: 'unmarkedLines', slide: number });
    for (const [language, slide] of [
      ['en', left],
      ['ar', right],
    ] as const) {
      if (!slide.sections.length && (language === 'en' ? right : left).sections.length) {
        issues.push({ kind: 'missingLanguage', slide: number, language });
      }
    }
    const sequence = (slide: MarkedSlide) =>
      slide.sections.map((section) => section.marker).join(',');
    const both = left.sections.length > 0 && right.sections.length > 0;
    if (both && sequence(left) !== sequence(right)) {
      issues.push({ kind: 'markersDiffer', slide: number });
      const all = (slide: MarkedSlide) => [
        ...slide.unmarked,
        ...slide.sections.flatMap((s) => s.lines),
      ];
      slides.push({
        number,
        title,
        kind: 'content',
        pairing: 'none',
        segments: [
          {
            kind: 'text',
            level: 0,
            paired: false,
            text: { en: rich(all(left)), ar: rich(all(right)) },
          },
        ],
        screen: [],
      });
      continue;
    }
    // Both languages have the same sections now (or one has none yet).
    const shape = left.sections.length ? left : right;
    const sections = shape.sections.map((section, at) => ({
      marker: section.marker,
      en: left.sections[at]?.lines ?? [],
      ar: right.sections[at]?.lines ?? [],
    }));
    const segment = (
      kind: SegmentDraft['kind'],
      s: { en: ScriptLine[]; ar: ScriptLine[] },
    ): SegmentDraft => ({
      kind,
      level: 0,
      paired: true,
      text: { en: rich(s.en), ar: rich(s.ar) },
    });
    const segments: SegmentDraft[] = [];
    if (left.unmarked.length || right.unmarked.length) {
      segments.push(segment('text', { en: left.unmarked, ar: right.unmarked }));
    }
    const screen: Array<Record<Language, RichText>> = [];
    const choices: LocalizedText[] = [];
    const options: LocalizedText[] = [];
    let prompt: LocalizedText | null = null;
    let situation: LocalizedText | null = null;
    let correct: { en: string; ar: string } | null = null;
    let bank: PlannedSlide['bank'] | null = null;
    let attempts: number | null = null;
    let minutes: number | null = null;
    // Phase 5: a new kind of question.
    let kind: string | null = null;
    const targets: LocalizedText[] = [];
    const answers: Record<Language, string[]> = { en: [], ar: [] };
    for (const section of sections) {
      const words = { en: text(section.en), ar: text(section.ar) };
      if (section.marker === 'VO') segments.push(segment('text', section));
      else if (section.marker === 'SCREEN')
        screen.push({ en: rich(section.en), ar: rich(section.ar) });
      else if (section.marker === 'Q') {
        prompt = words;
        segments.push(segment('question', section));
      } else if (/^[A-F]$/.test(section.marker)) {
        // "[A] A. Report it" keeps only its words (Session 3).
        choices.push({
          en: withoutChoiceLabel(words.en, 'en').trim(),
          ar: withoutChoiceLabel(words.ar, 'ar').trim(),
        });
        segments.push(segment('choice', section));
      } else if (section.marker === 'CORRECT') {
        correct = { en: words.en.toUpperCase(), ar: words.ar.toUpperCase() };
      } else if (section.marker === 'SCENARIO') {
        situation = words;
        segments.push(segment('text', section));
      } else if (section.marker.startsWith('OPTION')) {
        options.push(words);
        segments.push(segment('option', section));
      } else if (section.marker.startsWith('OUTCOME')) {
        segments.push(segment('outcome', section));
      } else if (section.marker === 'ATTEMPTS') {
        const value = Number(western(words.en || words.ar).match(/\d{1,2}/)?.[0]);
        if (value >= 1 && value <= 10) attempts = value;
      } else if (section.marker === 'TYPE') {
        kind = (words.en || words.ar).toLowerCase();
      } else if (/^[1-9]$/.test(section.marker)) {
        targets.push(words);
        segments.push(segment('choice', section));
      } else if (section.marker === 'ANSWER') {
        if (words.en) answers.en.push(words.en);
        if (words.ar) answers.ar.push(words.ar);
      } else if (section.marker === 'TIME') {
        const value = Number(western(words.en || words.ar).match(/\d{1,3}/)?.[0]);
        if (value >= 1 && value <= 120) minutes = value;
      } else if (section.marker === 'BANK') {
        bank = bankMarker(words);
      } else if (section.marker === 'PASS') {
        const value = Number(
          (words.en || words.ar)
            .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
            .match(/\d{1,3}/)?.[0],
        );
        if (Number.isFinite(value) && value <= 100) passMark = value;
      }
    }
    const base = { number, title, pairing: 'full' as const, segments, screen };
    const newKind = kind ? kindOf(kind) : null;
    if (prompt && newKind) {
      slides.push({
        ...base,
        kind: 'question',
        ...(bank ? { bank } : {}),
        question: newQuestion(
          newKind,
          kind ?? '',
          prompt,
          choices,
          targets,
          answers,
          correct,
          number,
          issues,
        ),
      });
    } else if (prompt) {
      // One letter, or several for multiple response (stage V): "[CORRECT] A, C".
      const letters = (value: string | undefined) =>
        [...(value ?? '').matchAll(/\b([A-F])\b/g)]
          .map((match) => (match[1] as string).charCodeAt(0) - 65)
          .filter((index) => index < choices.length);
      const fromEn = letters(correct?.en);
      const fromAr = letters(correct?.ar);
      const disagree =
        fromEn.length > 0 &&
        fromAr.length > 0 &&
        (fromEn.length !== fromAr.length || fromEn.some((index) => !fromAr.includes(index)));
      if (disagree) issues.push({ kind: 'answerDisagrees', slide: number });
      else if (!fromEn.length && !fromAr.length)
        issues.push({ kind: 'answerMissing', slide: number, language: 'en' });
      const right = disagree ? [] : fromEn.length ? fromEn : fromAr;
      slides.push({
        ...base,
        kind: 'question',
        ...(bank ? { bank } : {}),
        question: {
          prompt,
          choices,
          correct: right[0] ?? null,
          ...(right.length > 1 ? { correctAll: [...right].sort((a, b) => a - b) } : {}),
          trueFalse:
            choices.length === 2 &&
            /^true$/i.test(choices[0]?.en ?? '') &&
            /^false$/i.test(choices[1]?.en ?? ''),
        },
      });
    } else if (situation || options.length) {
      slides.push({
        ...base,
        kind: 'scenario',
        scenario: { prompt: situation ?? { en: '', ar: '' }, options },
      });
    } else if (sections.some((section) => section.marker === 'PASS')) {
      const review = sections.some(
        (section) => REVIEW_QUIZ.test(text(section.en)) || REVIEW_QUIZ.test(text(section.ar)),
      );
      slides.push({
        ...base,
        kind: 'result',
        review,
        ...(attempts ? { attempts } : {}),
        ...(minutes ? { minutes } : {}),
      });
    } else {
      slides.push({ ...base, kind: 'content' });
    }
  }
  return { slides, passMark };
}

/** Western digits for Arabic-Indic ones. */
const western = (value: string) =>
  value.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/**
 * Phase 5: `[BANK] Phishing basics, draw 5`: the bank's name in each language, and how many
 * questions to draw, from either language (all of them when neither gives a number).
 */
export function bankMarker(words: LocalizedText): NonNullable<PlannedSlide['bank']> {
  const COUNT = /\s*[,\u060C]\s*[^,\u060C]*?([\d\u0660-\u0669]+)[^,\u060C\d]*$/;
  const title = (value: string) => value.replace(COUNT, '').trim();
  const count = (value: string) => {
    const digits = value.match(COUNT)?.[1];
    return digits ? Number(western(digits)) : null;
  };
  const draw = count(words.en) ?? count(words.ar);
  return {
    title: { en: title(words.en), ar: title(words.ar) },
    draw: draw && draw > 0 ? draw : null,
  };
}

/** Phase 5: `[TYPE]` words as a kind of question, in English (the markers' language). */
function kindOf(words: string): NonNullable<PlannedQuestion['kind']> | null {
  if (/drag/.test(words)) return 'dragDrop';
  if (/match/.test(words)) return 'matching';
  if (/sequence|order/.test(words)) return 'sequence';
  if (/numer|number/.test(words)) return 'numeric';
  if (/text|typ|fill/.test(words)) return 'textEntry';
  return null;
}

/** `10`, `9.5-10.5`, `9.5 to 10.5` or `10 ± 0.5`, in either digits. */
export function numericAnswer(text: string): { from: number; to: number } | null {
  const margin = text.split(/\s*(?:±|\+\/-)\s*/);
  if (margin.length === 2) {
    const value = parseNumber(margin[0] ?? '');
    const by = parseNumber(margin[1] ?? '');
    return value === null || by === null ? null : { from: value - by, to: value + by };
  }
  const range = text.split(/\s+(?:to|-|–|إلى)\s+|(?<=\d)\s*[-–]\s*(?=[\d\u0660-\u0669])/);
  const from = parseNumber(range[0] ?? '');
  const to = parseNumber(range[1] ?? range[0] ?? '');
  return from === null || to === null ? null : { from: Math.min(from, to), to: Math.max(from, to) };
}

/** Phase 5: a new kind of question from its markers, with what is missing listed. */
function newQuestion(
  kind: NonNullable<PlannedQuestion['kind']>,
  words: string,
  prompt: LocalizedText,
  choices: LocalizedText[],
  targets: LocalizedText[],
  answers: Record<Language, string[]>,
  correct: { en: string; ar: string } | null,
  slide: number,
  issues: ScriptIssue[],
): PlannedQuestion {
  const question: PlannedQuestion = { prompt, choices, correct: null, trueFalse: false, kind };
  if (kind === 'dragDrop' || kind === 'matching') {
    const pairs: Array<[number, number]> = [];
    for (const match of (correct?.en || correct?.ar || '').matchAll(
      /\b([A-J])\s*[=:>→-]+\s*(\d)/g,
    )) {
      const item = (match[1] as string).charCodeAt(0) - 65;
      const target = Number(match[2]) - 1;
      if (item < choices.length && target >= 0 && target < targets.length)
        pairs.push([item, target]);
    }
    question.targets = targets;
    question.pairs = pairs;
    if (kind === 'matching' && /drop/.test(words)) question.matchBy = 'dropdown';
    if (!pairs.length) issues.push({ kind: 'answerMissing', slide, language: 'en' });
  } else if (kind === 'textEntry') {
    question.answers = answers;
    if (!answers.en.length && !answers.ar.length) {
      issues.push({ kind: 'answerMissing', slide, language: 'en' });
    }
  } else if (kind === 'numeric') {
    const range = numericAnswer(answers.en[0] ?? answers.ar[0] ?? '');
    if (range) question.numeric = range;
    else issues.push({ kind: 'answerMissing', slide, language: 'en' });
  }
  return question;
}
