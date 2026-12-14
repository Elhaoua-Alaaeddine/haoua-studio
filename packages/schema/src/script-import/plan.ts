import type { Language, LocalizedText, RichText } from '@haoua/course-format';
import { choiceLabelLength, withoutChoiceLabel } from '../choice-label';
import { isScenarioVideoTitle } from '../scenario-video';
import { withOrdinarySpaces } from '../spaces';
import { withoutDirections } from './directions';
import { cellLines, type ScriptLine, withoutStart } from './lines';
import { planMarked, REVIEW_QUIZ, usesMarkers } from './markers';
import { type Pairing, pairLines, type SegmentDraft } from './pair';
import { linesToRich, type Placeholders } from './rich';
import {
  cellParagraphs,
  runsText,
  type WordBlock,
  type WordDocument,
  type WordTable,
} from './word';

/**
 * What importing a script would do (stage K), worked out before anything changes so the author
 * can see it first. Scripts without the writing convention's markers import by rules measured
 * on our scripts: rows are paired by order, segments by heading-aware grouping, and anything
 * uncertain is listed, never guessed.
 */
export interface ScriptPlan {
  slides: PlannedSlide[];
  /** From the results row, when both languages agree (or only one gives it). */
  passMark: number | null;
  issues: ScriptIssue[];
  /** The script uses the writing convention's markers and was imported by them. */
  marked: boolean;
  /**
   * Session 3 on 0.8.6 (ADR 0052): the no-break spaces between words made ordinary spaces, so
   * they can't stop text from wrapping.
   */
  spaces?: number;
}

/** Stage AE: `scenarioVideo` is a script's "Interactive scenario" slide, a video (ADR 0045). */
export type PlannedSlideKind = 'content' | 'question' | 'scenario' | 'result' | 'scenarioVideo';

export interface PlannedSlide {
  /** 1-based, in the script's order. */
  number: number;
  kind: PlannedSlideKind;
  title: LocalizedText;
  segments: SegmentDraft[];
  pairing: Pairing;
  question?: PlannedQuestion;
  scenario?: PlannedScenario;
  /** Stage V: a result slide whose script shows "Review Quiz" keeps its Review quiz button. */
  review?: boolean;
  /** `[SCREEN]` blocks of a marked script: on-screen text, one text box each. */
  screen?: Array<Record<Language, RichText>>;
  /**
   * Phase 5: a question's `[BANK]`: it goes in the bank of that name, which is drawn from where
   * its first question was, `draw` questions (all when null).
   */
  bank?: { title: LocalizedText; draw: number | null };
  /** Phase 5: a result slide's `[ATTEMPTS]`, the tries allowed, 1 to 10. */
  attempts?: number;
  /** Phase 5: a result slide's `[TIME]`, its quiz's time limit in minutes, 1 to 120. */
  minutes?: number;
  /**
   * Stage AD: the slide's own number in the script, as its heading writes it ("Slide 4", "Q2"),
   * and the code prefix it gives the slide's parts ("S04", "Q02"), so the studio's recordings
   * and the script's headings line up.
   */
  heading?: { text: string; prefix: string };
}

export interface PlannedQuestion {
  prompt: LocalizedText;
  choices: LocalizedText[];
  /** Index of the right answer, or null when the script doesn't say. */
  correct: number | null;
  /**
   * Stage V: every right answer, when the script names more than one ("Correct answers: A,
   * C", or several green Arabic choices): a multiple response question.
   */
  correctAll?: number[];
  trueFalse: boolean;
  /** Phase 5: a new kind, from `[TYPE]`; its parts below. */
  kind?: 'dragDrop' | 'matching' | 'sequence' | 'textEntry' | 'numeric';
  /** Places or matches, from `[1]`, `[2]`… */
  targets?: LocalizedText[];
  /** Each item's place or match, by their places in the lists. */
  pairs?: Array<[number, number]>;
  matchBy?: 'drag' | 'dropdown';
  answers?: Record<Language, string[]>;
  numeric?: { from: number; to: number };
}

export interface PlannedScenario {
  prompt: LocalizedText;
  options: LocalizedText[];
}

export type ScriptIssue =
  | { kind: 'unpaired'; slide: number }
  | { kind: 'pointsTogether'; slide: number }
  | { kind: 'missingLanguage'; slide: number; language: Language }
  | { kind: 'answerDisagrees'; slide: number }
  | { kind: 'answerMissing'; slide: number; language: Language }
  | { kind: 'choicesDiffer'; slide: number }
  | { kind: 'optionsDiffer'; slide: number }
  | { kind: 'passMarkDisagrees'; slide: number }
  | { kind: 'unknownPlaceholder'; slide: number; name: string }
  | { kind: 'unrecognisedRow'; row: number }
  | { kind: 'markersDiffer'; slide: number }
  | { kind: 'unmarkedLines'; slide: number }
  | { kind: 'slidesDiffer'; en: number; ar: number }
  /** Stage AC: the script's header row has the slide's title in one language only. */
  | { kind: 'titleMissing'; slide: number; language: Language }
  /** Stage AC: directions to the builder ("Narration:", "Prompt on screen:") left out. */
  | { kind: 'directionsRemoved'; slide: number; count: number }
  /**
   * Stage AD: lines of a question or scenario slide that aren't its question, answers, options
   * or outcomes. Nothing is dropped silently: they are kept as a part of the slide's script.
   */
  | { kind: 'notInQuestion'; slide: number; count: number }
  /**
   * Session 3 on 0.8.3: a question with lettered answers whose script says no answer is right,
   * which comes in as a content slide with each line its own part, for Make a question.
   */
  | { kind: 'questionNoAnswer'; slide: number }
  /** Stage AE: a scenario video, which needs the video team's file. */
  | { kind: 'scenarioVideo'; slide: number };

export class NoScriptTableError extends Error {
  constructor() {
    super(
      'This document has no script table. A script is a table with an English column and an Arabic column, a row for each slide.',
    );
    this.name = 'NoScriptTableError';
  }
}

export interface PlanOptions {
  /** The course variable a `{Name}` placeholder refers to. */
  variableId?(name: string): string | undefined;
}

const ARABIC = /[؀-ۿ]/g;
const LATIN = /[A-Za-z]/g;
const SLIDE_HEADER_EN = /^\s*(?:slide|screen)\s*(\d+)\s*[:.\-–—]?\s*(.*)$/is;
// Arabic headers sometimes lose their number ("الشريحة : الخلاصة"); questions are "السؤال 1" or "س 2".
const SLIDE_HEADER_AR =
  /^\s*((?:الشريحة|الشاشة)\s*[0-9٠-٩]*|(?:السؤال|س)\s*[0-9٠-٩]+)\s*[:.\-–—]?\s*(.*)$/s;
const QUESTION_HEADER = /^\s*(?:Q|question)\s*(\d+)\b\s*[:.\-–—]?\s*(.*)$/is;
const LANGUAGE_LABEL = /^\s*(english|arabic|en|ar|عربي|العربية|الإنجليزية|الانجليزية|إنجليزي)\s*$/i;

export function planScriptImport(document: WordDocument, options: PlanOptions = {}): ScriptPlan {
  const cleaned = withOrdinarySpaces(document);
  return { ...planCleanScript(cleaned.document, options), spaces: cleaned.count };
}

function planCleanScript(document: WordDocument, options: PlanOptions): ScriptPlan {
  const table = scriptTable(document.blocks);
  if (!table) throw new NoScriptTableError();
  const columns = languageColumns(table);
  const issues: ScriptIssue[] = [];
  if (usesMarkers(table)) {
    const seen = new Set<string>();
    const marked = planMarked(
      table,
      columns,
      (slide) => ({
        variableId: (name) => options.variableId?.(name),
        onUnknown: (name) => {
          if (seen.has(`${slide}:${name}`)) return;
          seen.add(`${slide}:${name}`);
          issues.push({ kind: 'unknownPlaceholder', slide, name });
        },
      }),
      issues,
    );
    markScenarioVideos(marked.slides, issues);
    return { ...marked, issues, marked: true };
  }
  const slides: PlannedSlide[] = [];
  let passMarks: { en: number | null; ar: number | null; slide: number } | null = null;

  // Rows: a header row starts a slide; the rows under it are its script.
  type Row = { en: WordBlock[]; ar: WordBlock[] };
  const groups: { header: Row; body: Row[] }[] = [];
  table.rows.forEach((cells, index) => {
    const row = { en: cells[columns.en] ?? [], ar: cells[columns.ar] ?? [] };
    if (isHeader(row.en, row.ar)) {
      groups.push({ header: row, body: [] });
      return;
    }
    const current = groups[groups.length - 1];
    if (current) {
      current.body.push(row);
      return;
    }
    const text = `${blocksText(row.en)}${blocksText(row.ar)}`.trim();
    const label = [blocksText(row.en), blocksText(row.ar)].every(
      (cell) => !cell.trim() || LANGUAGE_LABEL.test(cell),
    );
    if (text && !label) issues.push({ kind: 'unrecognisedRow', row: index + 1 });
  });

  groups.forEach((group, index) => {
    const number = index + 1;
    const unknown = new Set<string>();
    const placeholders: Placeholders = {
      variableId: (name) => options.variableId?.(name),
      onUnknown: (name) => unknown.add(name),
    };
    const read = (cells: WordBlock[][]) =>
      withoutDirections(cells.flatMap((cell) => cellLines(cell)));
    const fromEn = read(group.body.map((row) => row.en));
    const fromAr = read(group.body.map((row) => row.ar));
    const en = fromEn.lines;
    const ar = fromAr.lines;
    const removed = fromEn.removed + fromAr.removed;
    if (removed > 0) issues.push({ kind: 'directionsRemoved', slide: number, count: removed });
    const slide = planSlide(number, title(group.header), en, ar, placeholders, issues);
    const heading = scriptHeading(group.header);
    if (heading) slide.heading = heading;
    // A question row headed only "Q2" or "Question 1" is named after its question.
    if (slide.kind === 'question' && slide.question) {
      for (const language of ['en', 'ar'] as const) {
        if (!slide.title[language] || QUESTION_LABEL[language].test(slide.title[language])) {
          slide.title = { ...slide.title, [language]: shortTitle(slide.question.prompt[language]) };
        }
      }
    }
    for (const language of ['en', 'ar'] as const) {
      const other = language === 'en' ? 'ar' : 'en';
      const body = language === 'en' ? en : ar;
      // A slide with no text at all in the language is listed once, below.
      if (body.length > 0 && !slide.title[language].trim() && slide.title[other].trim()) {
        issues.push({ kind: 'titleMissing', slide: number, language });
      }
    }
    if (slide.kind === 'result') {
      const found = { en: passMark(en, 'en'), ar: passMark(ar, 'ar') };
      if (found.en !== null || found.ar !== null) passMarks = { ...found, slide: number };
    }
    for (const language of ['en', 'ar'] as const) {
      if ((language === 'en' ? en : ar).length === 0 && (language === 'en' ? ar : en).length > 0) {
        issues.push({ kind: 'missingLanguage', slide: number, language });
      }
    }
    for (const name of unknown) issues.push({ kind: 'unknownPlaceholder', slide: number, name });
    slides.push(slide);
  });

  let mark: number | null = null;
  if (passMarks) {
    const { en, ar, slide } = passMarks;
    if (en !== null && ar !== null && en !== ar) issues.push({ kind: 'passMarkDisagrees', slide });
    else mark = en ?? ar;
  }
  markScenarioVideos(slides, issues);
  return { slides, passMark: mark, issues, marked: false };
}

/**
 * Stage AE (ADR 0045): a slide titled "Interactive scenario" is a video of the scenario. Its
 * script stays, with its parts' kinds (situation, options, outcomes), so it can still become an
 * interactive scenario; the slide itself gets only a place for the video.
 */
function markScenarioVideos(slides: PlannedSlide[], issues: ScriptIssue[]): void {
  for (const slide of slides) {
    if (slide.kind !== 'content' && slide.kind !== 'scenario') continue;
    if (!isScenarioVideoTitle(slide.title)) continue;
    slide.kind = 'scenarioVideo';
    delete slide.scenario;
    delete slide.screen;
    issues.push({ kind: 'scenarioVideo', slide: slide.number });
  }
}

// The table ------------------------------------------------------------------------------------

function blocksText(blocks: readonly WordBlock[]): string {
  return cellParagraphs(blocks)
    .map((paragraph) => runsText(paragraph.runs))
    .join('\n');
}

/** The script template's guide page tables (haoua-docx), never a script. */
export const GUIDE_CAPTION = 'Haoua script guide';

/** The largest table with at least two columns: the script, not a cover-page table. */
function scriptTable(blocks: readonly WordBlock[]): WordTable | null {
  let best: WordTable | null = null;
  for (const block of blocks) {
    if (block.type !== 'table' || block.caption === GUIDE_CAPTION) continue;
    if (Math.max(0, ...block.rows.map((row) => row.length)) < 2) continue;
    if (!best || block.rows.length > best.rows.length) best = block;
  }
  return best;
}

/**
 * The course's title as the script's cover gives it (Session 3, ADR 0048): the lines before
 * the script's table, and its rows before the first slide, not counting language labels. The
 * Arabic title is the first line with Arabic in it, from its first Arabic letter to its last;
 * the English, the first line with Latin letters and none. Our covers give the English title
 * twice, so the Arabic is often null, and New project asks for it.
 */
export function scriptCoverTitles(given: WordDocument): Record<Language, string | null> {
  const { document } = withOrdinarySpaces(given);
  const table = scriptTable(document.blocks);
  const lines: string[] = [];
  const read = (blocks: readonly WordBlock[]) => {
    for (const paragraph of cellParagraphs(blocks)) {
      lines.push(...runsText(paragraph.runs).split('\n'));
    }
  };
  for (const block of document.blocks) {
    if (block === table) break;
    if (block.type === 'paragraph') read([block]);
    else if (block.caption !== GUIDE_CAPTION)
      for (const row of block.rows) for (const cell of row) read(cell);
  }
  if (table) {
    const columns = languageColumns(table);
    for (const cells of table.rows) {
      const row = { en: cells[columns.en] ?? [], ar: cells[columns.ar] ?? [] };
      if (isHeader(row.en, row.ar)) break;
      read(row.en);
      read(row.ar);
    }
  }
  const words = lines
    .map((line) => line.trim())
    .filter((line) => line && !LANGUAGE_LABEL.test(line));
  const arabicLine = words.find((line) => /[\u0621-\u064A]/.test(line));
  const arabic = arabicLine
    ? (/[\u0621-\u064A][\s\S]*[\u0621-\u064A\u064B-\u0652]/.exec(arabicLine)?.[0] ?? null)
    : null;
  const english = words.find((line) => /[A-Za-z]/.test(line) && !/[\u0600-\u06FF]/.test(line));
  return { en: english ?? null, ar: arabic };
}

/** The column with the most Arabic letters is Arabic; the one with the most Latin letters, English. */
function languageColumns(table: WordTable): { en: number; ar: number } {
  const width = Math.max(...table.rows.map((row) => row.length));
  const count = (pattern: RegExp) =>
    Array.from({ length: width }, (_, column) =>
      table.rows.reduce(
        (sum, row) => sum + (blocksText(row[column] ?? []).match(pattern)?.length ?? 0),
        0,
      ),
    );
  const arabic = count(ARABIC);
  const latin = count(LATIN);
  // A script with no Arabic yet reads as English first, Arabic second.
  const most = Math.max(...arabic);
  const ar = most > 0 ? arabic.indexOf(most) : Math.min(1, width - 1);
  const others = latin.map((value, column) => (column === ar ? -1 : value));
  return { en: others.indexOf(Math.max(...others)), ar };
}

function isHeader(en: readonly WordBlock[], ar: readonly WordBlock[]): boolean {
  const short = (blocks: readonly WordBlock[]) =>
    cellParagraphs(blocks).filter((p) => runsText(p.runs).trim()).length <= 2;
  if (!short(en) || !short(ar)) return false;
  const left = blocksText(en).trim();
  const right = blocksText(ar).trim();
  return SLIDE_HEADER_EN.test(left) || QUESTION_HEADER.test(left) || SLIDE_HEADER_AR.test(right);
}

/** A title that is only a question's label: "Q2", "Question 1", "السؤال 3", "س 2". */
const QUESTION_LABEL: Record<Language, RegExp> = {
  en: /^\s*(?:q|question)\s*\d+\s*$/i,
  ar: /^\s*(?:السؤال|س)\s*[0-9٠-٩]+\s*$/,
};

/** A question as a slide title: its first sentence, cut at a word to 60 characters. */
function shortTitle(prompt: string): string {
  const sentence = prompt.trim().match(/^.*?[?؟.!](?=\s|$)/)?.[0] ?? prompt.trim();
  if (sentence.length <= 60) return sentence;
  const cut = sentence.slice(0, 60);
  const space = cut.lastIndexOf(' ');
  return `${(space > 30 ? cut.slice(0, space) : cut).trim()}…`;
}

/**
 * Stage AD: a slide's own number in the script: "Slide 4" gives S04, "Q2" or "Question 2"
 * gives Q02, and an Arabic heading's number when the English has none. Null without a number.
 */
export function scriptHeading(header: {
  en: WordBlock[];
  ar: WordBlock[];
}): { text: string; prefix: string } | null {
  const western = (digits: string) =>
    digits.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
  const make = (letter: 'S' | 'Q', digits: string, text: string) => {
    const number = Number(western(digits));
    if (!Number.isInteger(number) || number < 1) return null;
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      prefix: `${letter}${String(number).padStart(2, '0')}`,
    };
  };
  const en = blocksText(header.en).replace(/\s+/g, ' ').trim();
  const slide = /^\s*((?:slide|screen)\s*(\d+))/i.exec(en);
  if (slide?.[1] && slide[2]) return make('S', slide[2], slide[1]);
  const question = /^\s*((?:q|question)\s*(\d+))\b/i.exec(en);
  if (question?.[1] && question[2]) return make('Q', question[2], question[1]);
  const ar = blocksText(header.ar).replace(/\s+/g, ' ').trim();
  const arabic = /^\s*((الشريحة|الشاشة|السؤال|س)\s*([0-9٠-٩]+))/.exec(ar);
  if (arabic?.[1] && arabic[2] && arabic[3]) {
    return make(arabic[2] === 'السؤال' || arabic[2] === 'س' ? 'Q' : 'S', arabic[3], arabic[1]);
  }
  return null;
}

/** "Slide 2: Warning signs" gives "Warning signs"; "Q1" stays "Q1". */
function title(header: { en: WordBlock[]; ar: WordBlock[] }): LocalizedText {
  const clean = (text: string, pattern: RegExp) => {
    const single = text.replace(/\s+/g, ' ').trim();
    const rest = single.match(pattern)?.[2]?.trim();
    return rest || single;
  };
  const en = blocksText(header.en);
  return {
    en: clean(en, QUESTION_HEADER.test(en) ? QUESTION_HEADER : SLIDE_HEADER_EN),
    ar: clean(blocksText(header.ar), SLIDE_HEADER_AR),
  };
}

// Slides ---------------------------------------------------------------------------------------

// "Correct answer: B", or for multiple response (stage V) "Correct answers: A, C" or "A and C".
const CORRECT_EN =
  /correct\s+answers?\s*[:\-–]?\s*\(?([A-F](?:\s*(?:,|and|&)\s*\(?[A-F](?![a-z]))*)(?![a-z])/i;
const CHOICE_EN = /^\s*\(?([A-F])[.)]\s+/;
const CHOICE_AR = /^\s*\(?([أبجدهو])\s*[-.)–]\s*/;
const OPTION_EN = /^\s*option\s+([A-F])\b/i;
const OPTION_AR = /^\s*الخيار\s+([أبجدهو])(?=\s|$|[-–:(])/;
const PASS_EN = /(?:passing\s+(?:score|mark|grade)|pass\s*mark)\s*[:\-–]?\s*(\d{1,3})\s*%/i;
const PASS_AR = /(?:درجة|علامة|نسبة)\s+النجاح\s*[:\-–]?\s*([0-9٠-٩]{1,3})\s*[%٪]/;

function planSlide(
  number: number,
  title: LocalizedText,
  en: ScriptLine[],
  ar: ScriptLine[],
  placeholders: Placeholders,
  issues: ScriptIssue[],
): PlannedSlide {
  const all = (lines: ScriptLine[]) => lines.map((line) => line.text).join('\n');
  const base = { number, title };
  if (CORRECT_EN.test(all(en)) || (choiceLines(en, 'en').length > 1 && greenChoices(ar).length)) {
    return planQuestion(base, en, ar, placeholders, issues);
  }
  if (PASS_EN.test(all(en)) || PASS_AR.test(all(ar))) {
    return {
      ...base,
      kind: 'result',
      review: REVIEW_QUIZ.test(all(en)) || REVIEW_QUIZ.test(all(ar)),
      pairing: 'full',
      segments: [whole(en, ar, placeholders, true)],
    };
  }
  if (
    en.some((line) => OPTION_EN.test(line.text)) ||
    ar.some((line) => OPTION_AR.test(line.text))
  ) {
    return planScenario(base, en, ar, placeholders, issues);
  }
  const unanswered = unansweredQuestion(en, ar, placeholders);
  if (unanswered) {
    issues.push({ kind: 'questionNoAnswer', slide: number });
    return { ...base, kind: 'content', segments: unanswered, pairing: 'full' };
  }
  const { segments, pairing } = pairLines(en, ar, placeholders);
  if (en.length > 0 && ar.length > 0) {
    if (pairing === 'none') issues.push({ kind: 'unpaired', slide: number });
    if (pairing === 'groups') issues.push({ kind: 'pointsTogether', slide: number });
  }
  return { ...base, kind: 'content', segments, pairing };
}

function whole(
  en: readonly ScriptLine[],
  ar: readonly ScriptLine[],
  placeholders: Placeholders,
  paired: boolean,
): SegmentDraft {
  return {
    kind: 'text',
    level: 0,
    paired,
    text: { en: linesToRich(en, placeholders), ar: linesToRich(ar, placeholders) },
  };
}

/**
 * Session 3 on 0.8.3: a question whose script doesn't say which answer is right, its lettered
 * answers on their own lines in both languages, comes in as a content slide with the question
 * as one part and each answer as its own, ready for Make a question. Grouping by headings
 * would join some of its short lines and not others, and leave it one unpaired part.
 */
function unansweredQuestion(
  en: readonly ScriptLine[],
  ar: readonly ScriptLine[],
  placeholders: Placeholders,
): SegmentDraft[] | null {
  const split = (lines: readonly ScriptLine[], language: Language) => {
    const pattern = language === 'en' ? CHOICE_EN : CHOICE_AR;
    const first = lines.findIndex((line) => pattern.test(line.text));
    if (first < 1) return null;
    const answers = choiceLines(lines.slice(first), language);
    const all = lines.slice(first).every((line) => pattern.test(line.text));
    return all && answers.length >= 2 ? { prompt: lines.slice(0, first), answers } : null;
  };
  const left = split(en, 'en');
  const right = split(ar, 'ar');
  if (!left || !right || left.answers.length !== right.answers.length) return null;
  return [
    { ...whole(left.prompt, right.prompt, placeholders, true), kind: 'question' },
    ...left.answers.map(
      (line, index): SegmentDraft => ({
        ...whole([line], [right.answers[index] as ScriptLine], placeholders, true),
        kind: 'choice',
      }),
    ),
  ];
}

/** A line with several choices ("A. Yes B. No") counts as one line per choice. */
function choiceLines(lines: readonly ScriptLine[], language: Language): ScriptLine[] {
  const pattern = language === 'en' ? CHOICE_EN : CHOICE_AR;
  return lines
    .flatMap((line) =>
      language === 'en' && CHOICE_EN.test(line.text) ? splitInlineChoices(line) : [line],
    )
    .filter((line) => pattern.test(line.text));
}

function splitInlineChoices(line: ScriptLine): ScriptLine[] {
  const parts = line.text.split(/\s+(?=[B-F][.)]\s)/);
  if (parts.length < 2) return [line];
  return parts.map((text) => ({ ...line, text, runs: [{ text }] }));
}

/**
 * The Arabic choices written in green: how our Arabic scripts mark the right answer; several
 * for multiple response (stage V).
 */
function greenChoices(lines: readonly ScriptLine[]): number[] {
  const choices = choiceLines(lines, 'ar');
  return choices
    .map((line, index) =>
      line.runs.some((run) => run.text.trim() && isGreen(run.color)) ? index : -1,
    )
    .filter((index) => index >= 0);
}

/** The letters a "correct answer" line names, as places: A is 0. */
function letters(text: string | undefined): number[] {
  return [...(text ?? '').toUpperCase().matchAll(/\b([A-F])\b/g)].map(
    (match) => (match[1] as string).charCodeAt(0) - 65,
  );
}

/** Two answers agree when they name the same choices. */
function sameAnswer(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((index) => b.includes(index));
}

function isGreen(color: string | undefined): boolean {
  if (!color) return false;
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
  return g >= 96 && g > r * 1.5 && g > b * 1.2;
}

/** A choice without its label ("A. ", "أ- ", "1) "; Session 3, ADR 0048). */
function stripChoice(text: string, language: Language): string {
  return withoutChoiceLabel(text, language).trim();
}

/** A choice line without its label, its formatting kept. */
function choiceBody(line: ScriptLine, language: Language): ScriptLine {
  return withoutStart(line, choiceLabelLength(line.text, language));
}

function planQuestion(
  base: { number: number; title: LocalizedText },
  en: ScriptLine[],
  ar: ScriptLine[],
  placeholders: Placeholders,
  issues: ScriptIssue[],
): PlannedSlide {
  const { number } = base;
  const choices = { en: choiceLines(en, 'en'), ar: choiceLines(ar, 'ar') };
  const promptOf = (lines: ScriptLine[], language: Language) => {
    const pattern = language === 'en' ? CHOICE_EN : CHOICE_AR;
    const first = lines.findIndex((line) => pattern.test(line.text));
    return (first === -1 ? lines : lines.slice(0, first)).filter(
      (line) => !CORRECT_EN.test(line.text),
    );
  };
  const prompt = { en: promptOf(en, 'en'), ar: promptOf(ar, 'ar') };
  const fromEn = letters(all(en).match(CORRECT_EN)?.[1]);
  const fromAr = greenChoices(ar);
  if (en.length && !fromEn.length)
    issues.push({ kind: 'answerMissing', slide: number, language: 'en' });
  if (ar.length && !fromAr.length)
    issues.push({ kind: 'answerMissing', slide: number, language: 'ar' });
  const disagree = fromEn.length > 0 && fromAr.length > 0 && !sameAnswer(fromEn, fromAr);
  if (disagree) issues.push({ kind: 'answerDisagrees', slide: number });
  const right = disagree ? [] : fromEn.length ? fromEn : fromAr;
  if (en.length && ar.length && choices.en.length !== choices.ar.length) {
    issues.push({ kind: 'choicesDiffer', slide: number });
  }
  const count = Math.max(choices.en.length, choices.ar.length);
  const text = (line: ScriptLine | undefined, language: Language) =>
    line ? stripChoice(line.text, language) : '';
  const planned: PlannedQuestion = {
    prompt: { en: plain(prompt.en), ar: plain(prompt.ar) },
    choices: Array.from({ length: count }, (_, index) => ({
      en: text(choices.en[index], 'en'),
      ar: text(choices.ar[index], 'ar'),
    })),
    correct: right[0] ?? null,
    ...(right.length > 1 ? { correctAll: [...right].sort((a, b) => a - b) } : {}),
    trueFalse:
      count === 2 &&
      /^true$/i.test(text(choices.en[0], 'en')) &&
      /^false$/i.test(text(choices.en[1], 'en')),
  };
  const paired = choices.en.length === choices.ar.length || !en.length || !ar.length;
  const segments: SegmentDraft[] = [
    { ...whole(prompt.en, prompt.ar, placeholders, true), kind: 'question' },
  ];
  // Stage AD: what is neither the question, an answer nor the right answer's line, such as
  // feedback after the choices, stays as a part of the script, and the import lists it.
  const rest = {
    en: unused(en, prompt.en, (line) => CHOICE_EN.test(line.text) || CORRECT_EN.test(line.text)),
    ar: unused(ar, prompt.ar, (line) => CHOICE_AR.test(line.text)),
  };
  if (paired) {
    for (let index = 0; index < count; index++) {
      const pick = (lines: ScriptLine[], language: Language) => {
        const line = lines[index];
        return line ? [choiceBody(line, language)] : [];
      };
      segments.push({
        ...whole(pick(choices.en, 'en'), pick(choices.ar, 'ar'), placeholders, true),
        kind: 'choice',
      });
    }
  } else {
    segments.push({ ...whole(choices.en, choices.ar, placeholders, false), kind: 'choice' });
  }
  keepRest(rest, number, segments, placeholders, issues);
  return {
    ...base,
    kind: 'question',
    segments,
    pairing: paired ? 'full' : 'none',
    question: planned,
  };
}

/** The lines not in `used`, nor matching `skip`, in their order. */
function unused(
  lines: readonly ScriptLine[],
  used: readonly ScriptLine[],
  skip: (line: ScriptLine) => boolean = () => false,
): ScriptLine[] {
  const taken = new Set(used.map((line) => line.text));
  return lines.filter((line) => !taken.has(line.text) && !skip(line) && line.text.trim());
}

/** Stage AD: lines nothing else took, as a part of the script, and listed. */
function keepRest(
  rest: Record<Language, ScriptLine[]>,
  number: number,
  segments: SegmentDraft[],
  placeholders: Placeholders,
  issues: ScriptIssue[],
): void {
  const count = Math.max(rest.en.length, rest.ar.length);
  if (count === 0) return;
  segments.push(whole(rest.en, rest.ar, placeholders, true));
  issues.push({ kind: 'notInQuestion', slide: number, count });
}

function all(lines: readonly ScriptLine[]): string {
  return lines.map((line) => line.text).join('\n');
}

function plain(lines: readonly ScriptLine[]): string {
  return lines
    .map((line) => line.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A scenario: the situation, the options the learner picks from, and what each option leads
 * to (from "Option A" to the next option, or "الخيار أ" in Arabic).
 */
function planScenario(
  base: { number: number; title: LocalizedText },
  en: ScriptLine[],
  ar: ScriptLine[],
  placeholders: Placeholders,
  issues: ScriptIssue[],
): PlannedSlide {
  const { number } = base;
  const split = (lines: ScriptLine[], language: Language) => {
    const option = language === 'en' ? OPTION_EN : OPTION_AR;
    const firstOutcome = lines.findIndex((line) => option.test(line.text));
    const before = firstOutcome === -1 ? lines : lines.slice(0, firstOutcome);
    const outcomes: ScriptLine[][] = [];
    for (const line of firstOutcome === -1 ? [] : lines.slice(firstOutcome)) {
      if (option.test(line.text)) outcomes.push([]);
      else outcomes[outcomes.length - 1]?.push(line);
    }
    const choices = choiceLines(before, language);
    const firstChoice = before.findIndex((line) => choices.includes(line));
    const setup = firstChoice === -1 ? before : before.slice(0, firstChoice);
    // The question the learner answers: the last line before the choices that asks one.
    const asks = [...setup].reverse().find((line) => /[?؟]\s*$/.test(line.text));
    // Stage AD: lines among the options that aren't options are kept, not dropped.
    const rest = unused(before, setup, (line) =>
      (language === 'en' ? CHOICE_EN : CHOICE_AR).test(line.text),
    );
    return { setup, choices, outcomes, rest, prompt: asks ? stripLabel(asks.text) : '' };
  };
  const left = split(en, 'en');
  const right = split(ar, 'ar');
  const both = en.length > 0 && ar.length > 0;
  const optionsPair = !both || left.choices.length === right.choices.length;
  const outcomesPair = !both || left.outcomes.length === right.outcomes.length;
  if (!optionsPair || !outcomesPair) issues.push({ kind: 'optionsDiffer', slide: number });
  const segments: SegmentDraft[] = [whole(left.setup, right.setup, placeholders, true)];
  const pairs = (
    a: ScriptLine[][],
    b: ScriptLine[][],
    kind: 'option' | 'outcome',
    together: boolean,
  ) => {
    if (together) {
      segments.push({ ...whole(a.flat(), b.flat(), placeholders, false), kind });
      return;
    }
    for (let index = 0; index < Math.max(a.length, b.length); index++) {
      segments.push({ ...whole(a[index] ?? [], b[index] ?? [], placeholders, true), kind });
    }
  };
  const strip = (lines: ScriptLine[], language: Language) =>
    lines.map((line) => [choiceBody(line, language)]);
  pairs(strip(left.choices, 'en'), strip(right.choices, 'ar'), 'option', !optionsPair);
  pairs(left.outcomes, right.outcomes, 'outcome', !outcomesPair);
  keepRest({ en: left.rest, ar: right.rest }, number, segments, placeholders, issues);
  const count = Math.max(left.choices.length, right.choices.length);
  return {
    ...base,
    kind: 'scenario',
    segments,
    pairing: optionsPair && outcomesPair ? 'full' : 'none',
    scenario: {
      prompt: { en: left.prompt, ar: right.prompt },
      options: Array.from({ length: count }, (_, index) => ({
        en: left.choices[index] ? stripChoice(left.choices[index].text, 'en') : '',
        ar: right.choices[index] ? stripChoice(right.choices[index].text, 'ar') : '',
      })),
    },
  };
}

/** A question after a direction label and its colon gives the question itself. */
function stripLabel(text: string): string {
  const colon = text.indexOf(':');
  return colon > 0 && colon < 30 ? text.slice(colon + 1).trim() : text.trim();
}

function passMark(lines: readonly ScriptLine[], language: Language): number | null {
  const match = all(lines).match(language === 'en' ? PASS_EN : PASS_AR)?.[1];
  if (!match) return null;
  const western = match.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
  const value = Number(western);
  return value >= 0 && value <= 100 ? value : null;
}
