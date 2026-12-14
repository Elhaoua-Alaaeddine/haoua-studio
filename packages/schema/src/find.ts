import {
  type Course,
  type FoldOptions,
  findAll,
  type Inline,
  type Language,
  type RichText,
  type TextMarks,
} from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import type { Segment } from './script';

/**
 * Find and replace (Phase 5, ADR 0041) in both languages: titles, slide and layer text, alt
 * text and answer choices, and the script, which is found but never replaced (decision 41: it
 * is the client's words the slides are held to). Arabic is matched leniently unless "Exact
 * Arabic" is on (`foldText`). Variable and company-detail references are parts of the text,
 * not text, so a match never crosses or changes one; reporting IDs, file names and codes
 * aren't searched.
 */

export type FindField = 'courseTitle' | 'slideTitle' | 'text' | 'altText' | 'choice' | 'script';

export interface FindOptions extends FoldOptions {
  wholeWord?: boolean;
  /** The languages to look in. */
  languages: readonly Language[];
  /** This slide only; else the whole course. */
  slideId?: string;
}

export interface FindMatch {
  field: FindField;
  language: Language;
  slideId?: string;
  layerId?: string;
  objectId?: string;
  choiceId?: string;
  /** The script segment, for a match in the script. */
  segmentId?: string;
  /** Phase 5: a table cell, as `<row ID>:<column ID>`. */
  cellId?: string;
  /** For rich text: which stretch of text, in reading order (see `stretches`). */
  stretch?: number;
  /** The text the match is in, and where in it. */
  context: string;
  start: number;
  end: number;
  /** False in the script: it is found, never replaced. */
  replaceable: boolean;
}

/**
 * Rich text as stretches a match may fall in: each the text of neighbouring runs in one
 * paragraph, up to a variable or a line break. Paragraphs and list items in reading order.
 */
export function stretches(rich: RichText): string[] {
  const out: string[] = [];
  const visit = (blocks: RichText) => {
    for (const block of blocks) {
      if (block.type !== 'paragraph') {
        for (const item of block.items) visit(item);
        continue;
      }
      let current = '';
      for (const inline of block.content) {
        if (inline.type === 'text') current += inline.text;
        else {
          out.push(current);
          current = '';
        }
      }
      out.push(current);
    }
  };
  visit(rich);
  return out;
}

export function findInCourse(
  course: Course,
  query: string,
  options: FindOptions,
  scripts: ReadonlyMap<string, readonly Segment[]> = new Map(),
): FindMatch[] {
  if (query.trim() === '') return [];
  return spansInCourse(course, (text) => findAll(query, text, options), options, scripts);
}

/**
 * Every place in the course's text where `spansOf` finds something, in the same places Find
 * looks (Session 3 on 0.8.6: also the no-break spaces between words).
 */
export function spansInCourse(
  course: Course,
  spansOf: (text: string) => ReadonlyArray<{ start: number; end: number }>,
  options: Pick<FindOptions, 'languages' | 'slideId'>,
  scripts: ReadonlyMap<string, readonly Segment[]> = new Map(),
): FindMatch[] {
  const matches: FindMatch[] = [];
  const plain = (
    text: string,
    where: Omit<FindMatch, 'context' | 'start' | 'end' | 'replaceable'>,
    replaceable = true,
  ) => {
    for (const span of spansOf(text)) {
      matches.push({ ...where, context: text, ...span, replaceable });
    }
  };
  const rich = (
    text: RichText,
    where: Omit<FindMatch, 'context' | 'start' | 'end' | 'replaceable' | 'stretch'>,
    replaceable = true,
  ) => {
    stretches(text).forEach((stretch, index) => {
      for (const span of spansOf(stretch)) {
        matches.push({ ...where, stretch: index, context: stretch, ...span, replaceable });
      }
    });
  };
  for (const language of options.languages) {
    if (!options.slideId) plain(course.title[language], { field: 'courseTitle', language });
    for (const slide of course.slides) {
      if (options.slideId && slide.id !== options.slideId) continue;
      plain(slide.title[language], { field: 'slideTitle', language, slideId: slide.id });
      for (const layer of [slide.base, ...slide.layers]) {
        for (const object of layer.objects) {
          const at = { language, slideId: slide.id, layerId: layer.id, objectId: object.id };
          if ('content' in object) rich(object.content[language], { field: 'text', ...at });
          if (object.type === 'table') {
            for (const row of object.rows) {
              for (const cell of row.cells) {
                rich(cell.content[language], { field: 'text', ...at, cellId: cell.id });
              }
            }
          }
          plain(object.altText[language], { field: 'altText', ...at });
        }
      }
      // Phase 5: places and matches as choices.
      for (const choice of [
        ...(slide.question?.choices ?? []),
        ...(slide.question?.targets ?? []),
      ]) {
        plain(choice.text[language], {
          field: 'choice',
          language,
          slideId: slide.id,
          choiceId: choice.id,
        });
      }
      for (const segment of scripts.get(slide.id) ?? []) {
        rich(
          segment.text[language],
          { field: 'script', language, slideId: slide.id, segmentId: segment.id },
          false,
        );
      }
    }
  }
  return matches;
}

/**
 * Rich text with the characters `start` to `end` of stretch `index` replaced. The new words
 * take the formatting (and link) of the first character they replace.
 */
export function replaceInRich(
  rich: RichText,
  index: number,
  start: number,
  end: number,
  replacement: string,
): RichText {
  let stretch = 0;
  const visit = (blocks: RichText): RichText =>
    blocks.map((block) => {
      if (block.type !== 'paragraph') return { ...block, items: block.items.map(visit) };
      const content: Inline[] = [];
      let offset = 0;
      let placed = false;
      // The formatting of the first replaced character; "none" counts as known.
      let marks: TextMarks | undefined;
      let known = false;
      for (const inline of block.content) {
        if (inline.type !== 'text') {
          stretch++;
          offset = 0;
          content.push(inline);
          continue;
        }
        if (stretch !== index) {
          content.push(inline);
          continue;
        }
        const from = offset;
        const to = offset + inline.text.length;
        offset = to;
        if (to <= start || from >= end) {
          if (from >= end && !placed) {
            pushText(content, replacement, marks);
            placed = true;
          }
          content.push(inline);
          continue;
        }
        if (!known && start >= from && start < to) {
          marks = inline.marks;
          known = true;
        }
        const keepBefore = inline.text.slice(0, Math.max(0, start - from));
        const keepAfter = inline.text.slice(Math.max(0, end - from));
        if (keepBefore) pushText(content, keepBefore, inline.marks);
        if (!placed && end <= to) {
          pushText(content, replacement, known ? marks : inline.marks);
          placed = true;
        }
        if (keepAfter) pushText(content, keepAfter, inline.marks);
      }
      if (stretch === index && !placed) pushText(content, replacement, marks);
      stretch++;
      return { ...block, content: merge(content) };
    });
  return visit(rich);
}

function pushText(content: Inline[], text: string, marks: TextMarks | undefined): void {
  if (text === '') return;
  content.push(marks ? { type: 'text', text, marks } : { type: 'text', text });
}

/** Neighbouring runs with the same formatting become one. */
function merge(content: Inline[]): Inline[] {
  const out: Inline[] = [];
  for (const inline of content) {
    const last = out[out.length - 1];
    if (
      last?.type === 'text' &&
      inline.type === 'text' &&
      JSON.stringify(last.marks ?? {}) === JSON.stringify(inline.marks ?? {})
    ) {
      out[out.length - 1] = { ...last, text: last.text + inline.text };
    } else out.push(inline);
  }
  return out;
}

/** Same place, same language: matches in one text, replaced together from the end back. */
function placeKey(match: FindMatch): string {
  return [
    match.field,
    match.language,
    match.slideId,
    match.layerId,
    match.objectId,
    match.choiceId,
    match.cellId,
  ].join('|');
}

/**
 * Replaces the matches, in one undo step. Matches in the script are left. Within one text they
 * are applied from the last to the first, so earlier ones keep their place. Returns how many
 * were replaced.
 */
export function replaceMatches(
  course: CourseDoc,
  current: Course,
  matches: readonly FindMatch[],
  replacement: string,
): number {
  const groups = new Map<string, FindMatch[]>();
  for (const match of matches) {
    if (!match.replaceable) continue;
    const key = placeKey(match);
    groups.set(key, [...(groups.get(key) ?? []), match]);
  }
  let count = 0;
  course.transact(() => {
    for (const group of groups.values()) {
      const ordered = [...group].sort(
        (a, b) => (b.stretch ?? 0) - (a.stretch ?? 0) || b.start - a.start,
      );
      const first = ordered[0];
      if (!first) continue;
      const { language, slideId, layerId, objectId, choiceId } = first;
      if (first.field === 'text' && slideId && layerId && objectId) {
        const slide = current.slides.find((s) => s.id === slideId);
        const layer = slide ? [slide.base, ...slide.layers].find((l) => l.id === layerId) : null;
        const found = layer?.objects.find((o) => o.id === objectId);
        const cellId = first.cellId;
        const cell =
          cellId && found?.type === 'table'
            ? found.rows.flatMap((row) => row.cells).find((c) => c.id === cellId)
            : undefined;
        const source = cell
          ? cell.content[language]
          : found && 'content' in found
            ? found.content[language]
            : null;
        if (!source) continue;
        let text = source;
        for (const match of ordered) {
          text = replaceInRich(text, match.stretch ?? 0, match.start, match.end, replacement);
        }
        if (cellId) course.setCellText({ slideId, layerId, objectId }, cellId, language, text);
        else course.setRichText({ slideId, layerId, objectId }, language, text);
        count += ordered.length;
        continue;
      }
      let value = first.context;
      for (const match of ordered) {
        value = value.slice(0, match.start) + replacement + value.slice(match.end);
      }
      if (first.field === 'courseTitle') course.setCourseTitle(language, value);
      else if (first.field === 'slideTitle' && slideId)
        course.setSlideTitle(slideId, language, value);
      else if (first.field === 'choice' && slideId && choiceId) {
        course.setChoiceText(slideId, choiceId, language, value);
      } else if (first.field === 'altText' && slideId && layerId && objectId) {
        course.setAltText({ slideId, layerId, objectId }, language, value);
      } else continue;
      count += ordered.length;
    }
  });
  return count;
}

/** The script's text of every slide, for finding in it. */
export function scriptsOf(course: CourseDoc, current: Course): Map<string, Segment[]> {
  return new Map(current.slides.map((slide) => [slide.id, course.segments(slide.id)]));
}
