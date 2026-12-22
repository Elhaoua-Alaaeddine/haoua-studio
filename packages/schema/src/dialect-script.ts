import {
  baseOf,
  isEmptyValue,
  type Language,
  type LanguageVariant,
  plainText,
  type RichText,
} from '@haoua/course-format';
import { partSegments, textPartsOf } from './clips';
import type { CourseDoc } from './course-doc';
import { readContent } from './read';
import { codePrefix } from './script';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordDocument, WordTable } from './script-import/word';
import { cellParagraphs, runsText } from './script-import/word';

/**
 * A dialect's script (ADR 0053): its words for slides the course already has, from a column of
 * the course's own script ("English | Arabic | Emirati") or from a separate script for that
 * language alone. Slides are matched by the script's own numbers ("Slide 4", "Q2"), parts in
 * order; recording codes never change. What can't be matched is listed, never guessed.
 */

export interface DialectScriptPlan {
  /** The parts that get the dialect's words, by slide. */
  slides: Array<{
    slideId: string;
    heading: string;
    parts: Array<{ segmentId: string; rich: RichText }>;
  }>;
  /** What wasn't imported, and why, in words. */
  unmatched: string[];
  /** The dialect's column in a table of several languages, when it was found by its header. */
  column: number | null;
}

const normal = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

/** The script's table: the one with the most rows, as the importer picks it. */
function biggestTable(document: WordDocument): WordTable | null {
  let best: WordTable | null = null;
  for (const block of document.blocks) {
    if (block.type !== 'table') continue;
    if (!best || block.rows.length > best.rows.length) best = block;
  }
  return best;
}

const cellText = (blocks: readonly WordBlock[]) =>
  cellParagraphs(blocks)
    .map((paragraph) => runsText(paragraph.runs))
    .join(' ');

/** The column whose header names the dialect: its name, code, file word or name for learners. */
export function dialectColumn(
  table: WordTable,
  variant: LanguageVariant,
  learnerName?: string,
): number | null {
  const names = [variant.name, variant.tag, variant.fileWord, learnerName ?? '']
    .map(normal)
    .filter(Boolean);
  for (const row of table.rows.slice(0, 3)) {
    const found = row.findIndex((cell) => names.includes(normal(cellText(cell))));
    if (found >= 0) return found;
  }
  return null;
}

/**
 * The script as two columns for the importer: the slide headings' column and the dialect's,
 * in its parent's place. A dialect column found by its header is used; otherwise the script is
 * one language's, as it comes.
 */
function asTwoColumns(
  document: WordDocument,
  variant: LanguageVariant,
  learnerName?: string,
): { document: WordDocument; column: number | null } {
  const table = biggestTable(document);
  if (!table) return { document, column: null };
  const column = dialectColumn(table, variant, learnerName);
  if (column === null) return { document, column: null };
  // The headings' column: the first that isn't the dialect's.
  const other = column === 0 ? 1 : 0;
  const rows = table.rows.map((row) => {
    const pair = [row[other] ?? [], row[column] ?? []];
    return variant.parent === 'ar' ? pair : [pair[1] ?? [], pair[0] ?? []];
  });
  return {
    document: {
      blocks: document.blocks.map((block) => (block === table ? { ...table, rows } : block)),
    },
    column,
  };
}

/**
 * The course's script without its dialects' columns, so the main import reads English and
 * Arabic as always; and the dialects whose columns it had.
 */
export function withoutDialectColumns(
  document: WordDocument,
  variants: readonly LanguageVariant[],
  names: Readonly<Record<string, string>> = {},
): { document: WordDocument; dialects: LanguageVariant[] } {
  const table = biggestTable(document);
  if (!table) return { document, dialects: [] };
  const found = variants.flatMap((variant) => {
    const column = dialectColumn(table, variant, names[variant.id]);
    return column === null ? [] : [{ variant, column }];
  });
  if (found.length === 0) return { document, dialects: [] };
  const columns = new Set(found.map((each) => each.column));
  const rows = table.rows.map((row) => row.filter((_, index) => !columns.has(index)));
  return {
    document: {
      blocks: document.blocks.map((block) => (block === table ? { ...table, rows } : block)),
    },
    dialects: found.map((each) => each.variant),
  };
}

/** What importing `document` as `variant`'s script would do, worked out before anything changes. */
export function planDialectScript(
  course: CourseDoc,
  document: WordDocument,
  variant: LanguageVariant,
  learnerName?: string,
): DialectScriptPlan {
  const { document: prepared, column } = asTwoColumns(document, variant, learnerName);
  const plan = planScriptImport(prepared);
  const parent = variant.parent as Language;
  // The course's slides by their parts' code prefix: S04, Q02.
  const byPrefix = new Map<string, string>();
  for (const slideId of course.slideIds()) {
    const prefix = course
      .segments(slideId)
      .map((segment) => codePrefix(segment.code))
      .find(Boolean);
    if (prefix && !byPrefix.has(prefix)) byPrefix.set(prefix, slideId);
  }
  const result: DialectScriptPlan = { slides: [], unmatched: [], column };
  for (const planned of plan.slides) {
    const heading = planned.heading?.text || planned.title[parent] || `${planned.number}`;
    const slideId = planned.heading ? byPrefix.get(planned.heading.prefix) : undefined;
    if (!slideId) {
      result.unmatched.push(`${heading}: no slide in the course has this number.`);
      continue;
    }
    const parts = course.segments(slideId);
    const words = planned.segments.filter((draft) => !isEmptyValue(draft.text[parent]));
    if (words.length !== parts.length) {
      result.unmatched.push(
        `${heading}: ${words.length} ${words.length === 1 ? 'part' : 'parts'} in this script, ${parts.length} in the course. Type its words in Translations, or pair the slide first.`,
      );
      continue;
    }
    result.slides.push({
      slideId,
      heading,
      parts: parts.map((segment, index) => ({
        segmentId: segment.id,
        rich: words[index]?.text[parent] ?? [],
      })),
    });
  }
  return result;
}

/**
 * Puts a dialect's script in, in one step: each matched part gets the dialect's words, and each
 * text box made from the script on those slides too, where a box holds one part's words or a
 * list of whole parts. Returns how many parts and boxes changed.
 */
export function applyDialectScript(
  course: CourseDoc,
  plan: DialectScriptPlan,
  variantId: string,
): { parts: number; boxes: number } {
  return course.transact(() => {
    let parts = 0;
    let boxes = 0;
    for (const slide of plan.slides) {
      for (const part of slide.parts) {
        course.setSegmentText(part.segmentId, variantId, part.rich);
        parts++;
      }
      boxes += dialectBoxes(course, slide.slideId, variantId);
    }
    return { parts, boxes };
  });
}

/** The slide's text boxes made from its script take the dialect's words of those parts. */
function dialectBoxes(course: CourseDoc, slideId: string, variantId: string): number {
  const parent = baseOf(variantId);
  const segments = course.segments(slideId);
  const own = (code: string) => {
    const segment = segments.find((each) => each.code === code);
    const rich = segment
      ? (segment.text as Record<string, RichText | undefined>)[variantId]
      : undefined;
    return rich && !isEmptyValue(rich) ? rich : null;
  };
  let changed = 0;
  for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
    for (const objectId of course.objectIds(slideId, layerId)) {
      const object = course.object(slideId, layerId, objectId);
      if (!object.get('content')) continue;
      const content = readContent(object)[parent];
      if (!plainText(content).trim()) continue;
      const codes = partSegments(content, segments, parent);
      if (codes.some((code) => code === null)) continue;
      const unique = [...new Set(codes as string[])];
      let rich: RichText | null = null;
      if (unique.length === 1 && unique[0]) {
        // The box holds one part's words.
        rich = own(unique[0]);
      } else if (
        content.length === 1 &&
        content[0]?.type !== 'paragraph' &&
        textPartsOf(content).length === unique.length
      ) {
        // A list whose items are whole parts, in order.
        const items = unique.map(own);
        const list = content[0];
        if (items.every(Boolean) && list) {
          rich = [
            {
              ...list,
              items: items.map((item) =>
                (item as RichText).flatMap((block) => (block.type === 'paragraph' ? [block] : [])),
              ),
            },
          ];
        }
      }
      if (rich) {
        course.setRichText({ slideId, layerId, objectId }, variantId, rich);
        changed++;
      }
    }
  }
  return changed;
}
