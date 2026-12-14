import { type Course, LANGUAGES, type RichText } from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import { type FindMatch, replaceInRich, replaceMatches, scriptsOf, spansInCourse } from './find';
import type { WordBlock, WordDocument, WordParagraph } from './script-import/word';

/**
 * No-break spaces between words (Session 3 on 0.8.6, ADR 0052). Scripts written in Word carry
 * no-break spaces (U+00A0) and narrow no-break spaces (U+202F) between words, which glue the
 * words together on a slide so a line can't wrap where it should. Those between two words
 * become ordinary spaces; one at the start or end of a text, next to another space, or after a
 * number ("24 hours"), stays.
 */

const NO_BREAK = /[\u00A0\u202F]+/g;
/** Any space or invisible separator, the no-break ones included. */
const SPACE = /\s/;
const DIGIT = /\p{Nd}/u;

/** Where the no-break spaces between words are in `text`: one span per character. */
export function noBreakSpans(text: string): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  for (const run of text.matchAll(NO_BREAK)) {
    const start = run.index;
    const end = start + run[0].length;
    const before = text[start - 1];
    const after = text[end];
    if (before === undefined || after === undefined || SPACE.test(before) || SPACE.test(after)) {
      continue;
    }
    // After a number it is deliberate: "24 hours" stays on one line.
    if (DIGIT.test(before)) continue;
    for (let at = start; at < end; at++) spans.push({ start: at, end: at + 1 });
  }
  return spans;
}

/** `text` with its no-break spaces between words made ordinary, and how many there were. */
export function ordinarySpaces(text: string): { text: string; count: number } {
  const spans = noBreakSpans(text);
  if (spans.length === 0) return { text, count: 0 };
  const chars = text.split('');
  for (const span of spans) chars[span.start] = ' ';
  return { text: chars.join(''), count: spans.length };
}

/**
 * A Word document with the no-break spaces between words made ordinary, read a paragraph at a
 * time so a space between two runs counts too, and how many were changed.
 */
export function withOrdinarySpaces(document: WordDocument): {
  document: WordDocument;
  count: number;
} {
  let count = 0;
  const paragraph = (block: WordParagraph): WordParagraph => {
    const whole = block.runs.map((run) => run.text).join('');
    const spans = noBreakSpans(whole);
    if (spans.length === 0) return block;
    count += spans.length;
    const changed = new Set(spans.map((span) => span.start));
    let offset = 0;
    return {
      ...block,
      runs: block.runs.map((run) => {
        const from = offset;
        offset += run.text.length;
        let text = '';
        for (let i = 0; i < run.text.length; i++) {
          text += changed.has(from + i) ? ' ' : (run.text[i] as string);
        }
        return text === run.text ? run : { ...run, text };
      }),
    };
  };
  const blocks = (list: readonly WordBlock[]): WordBlock[] =>
    list.map((block) =>
      block.type === 'paragraph'
        ? paragraph(block)
        : { ...block, rows: block.rows.map((row) => row.map((cell) => blocks(cell))) },
    );
  const cleaned = { ...document, blocks: blocks(document.blocks) };
  return { document: cleaned, count };
}

/** The no-break spaces between words in the course's text and script, where they are. */
export function noBreakSpacesInCourse(course: CourseDoc, current: Course): FindMatch[] {
  return spansInCourse(current, noBreakSpans, { languages: LANGUAGES }, scriptsOf(course, current));
}

/**
 * The clean-up for courses imported before 0.8.7: every no-break space between words, in the
 * script and in the course's text, made ordinary, in one step. Returns how many.
 */
export function cleanNoBreakSpaces(course: CourseDoc, current: Course): number {
  const matches = noBreakSpacesInCourse(course, current);
  if (matches.length === 0) return 0;
  return course.transact(() => {
    let count = replaceMatches(course, current, matches, ' ');
    // The script is never replaced by Find; this changes only its spacing.
    const bySegment = new Map<string, FindMatch[]>();
    for (const match of matches) {
      if (match.field !== 'script' || !match.segmentId) continue;
      const key = `${match.segmentId}|${match.language}`;
      bySegment.set(key, [...(bySegment.get(key) ?? []), match]);
    }
    for (const group of bySegment.values()) {
      const [first] = group;
      if (!first?.segmentId || !first.slideId) continue;
      const segment = course.segments(first.slideId).find((s) => s.id === first.segmentId);
      if (!segment) continue;
      let text: RichText = segment.text[first.language];
      for (const match of [...group].sort(
        (a, b) => (b.stretch ?? 0) - (a.stretch ?? 0) || b.start - a.start,
      )) {
        text = replaceInRich(text, match.stretch ?? 0, match.start, match.end, ' ');
      }
      course.setSegmentText(first.segmentId, first.language, text);
      count += group.length;
    }
    return count;
  });
}
