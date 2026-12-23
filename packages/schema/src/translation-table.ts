import {
  addedLanguages,
  type Block,
  type Course,
  type CourseObject,
  courseVariants,
  type Inline,
  isBaseLanguage,
  isEmptyValue,
  LANGUAGES,
  type Language,
  type LanguageId,
  type LocalizedText,
  languageButtons,
  languageLines,
  ownValue,
  type Paragraph,
  parentLanguage,
  plainText,
  type RichText,
  slotFor,
  type TextMarks,
  type TextStyle,
  textLinks,
  type VariableFormat,
} from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import { richTextHasContent } from './translation';

/**
 * The translation table (ADR 0013): every text a learner sees, one row each, with the Excel
 * round trip. The editor shows the rows, `translationTable` turns them into a sheet of
 * formatted cells for `haoua-sheet` to save, and `planTranslationImport` reads a sheet back
 * into changes the author confirms before `applyTranslationImport` makes them.
 */

// The sheet, as haoua-sheet writes and reads it -----------------------------------------------

export interface SheetRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** `#RRGGBB`; none for Excel's automatic colour. */
  color?: string;
  font?: string;
  /** Points. */
  size?: number;
}

export type SheetCell = SheetRun[];

export interface SheetColumn {
  header: string;
  width?: number;
  rightToLeft?: boolean;
  hidden?: boolean;
}

export interface SheetTable {
  sheet: string;
  columns: SheetColumn[];
  rows: SheetCell[][];
}

// Rows ----------------------------------------------------------------------------------------

export type TranslationField = 'courseTitle' | 'slideTitle' | 'text' | 'altText' | 'choice';

interface RowPlace {
  /** Stable address of the text, kept in the sheet to find it again on import. */
  key: string;
  field: TranslationField;
  slideId?: string;
  /** 0-based position of the slide in the course. */
  slideIndex?: number;
  layerId?: string;
  /** The layer's name; null for the base layer. */
  layerName?: string | null;
  objectId?: string;
  objectName?: string;
  choiceId?: string;
  /** 0-based position of the choice in its question. */
  choiceIndex?: number;
  /** Phase 5: a table cell, as `<row ID>:<column ID>`, with its row and column from 0. */
  cellId?: string;
  cellRow?: number;
  cellColumn?: number;
  /**
   * A button that chooses a language (ADR 0057): its words are that language's name for
   * learners, shown in an added language that has none of its own.
   */
  chooses?: LanguageId;
  /**
   * A slide named by its text shown in every language (ADR 0059): that text's line in each
   * language, as plain text, which names the slide in an added language without a title of its
   * own. Such a title is never missing in an added language.
   */
  lines?: Record<LanguageId, string>;
}

/** Rich text of a text box, shape or button, with the box's own text style. */
export interface RichRow extends RowPlace {
  rich: true;
  value: Record<Language, RichText>;
  style: TextStyle;
}

/** Titles, alt text and choices: plain text. */
export interface PlainRow extends RowPlace {
  rich: false;
  value: LocalizedText;
}

export type TranslationRow = RichRow | PlainRow;

const RICH_TYPES = new Set<CourseObject['type']>(['text', 'shape', 'button']);

/**
 * Every text a learner sees, in course order: the course title; then for each slide its title,
 * the text of its boxes, shapes and buttons on every layer, their alt text, and its answer
 * choices. Boxes with no text in either language are left out, as is the alt text of
 * anything but a picture unless one language has some. Player labels aren't here: they ship
 * in both languages and are changed in Course settings.
 */
export function translationRows(course: Course): TranslationRow[] {
  const rows: TranslationRow[] = [
    { key: 'courseTitle', field: 'courseTitle', rich: false, value: course.title },
  ];
  course.slides.forEach((slide, slideIndex) => {
    const at = { slideId: slide.id, slideIndex };
    const buttons = languageButtons(slide);
    const [titleLines] = languageLines(course, slide).values();
    rows.push({
      key: `slideTitle:${slide.id}`,
      field: 'slideTitle',
      rich: false,
      value: slide.title,
      ...at,
      ...(titleLines
        ? {
            lines: Object.fromEntries(
              titleLines.map((line) => [line.id, plainText(line.content).trim()]),
            ),
          }
        : {}),
    });
    for (const layer of [slide.base, ...slide.layers]) {
      const layerName = layer.id === slide.base.id ? null : layer.name;
      for (const object of layer.objects) {
        const place = {
          ...at,
          layerId: layer.id,
          layerName,
          objectId: object.id,
          objectName: object.name,
        };
        const address = `${slide.id}:${layer.id}:${object.id}`;
        if (
          RICH_TYPES.has(object.type) &&
          'content' in object &&
          LANGUAGES.some((language) => richTextHasContent(object.content[language]))
        ) {
          const chooses = buttons.get(object.id);
          rows.push({
            key: `text:${address}`,
            field: 'text',
            rich: true,
            value: object.content,
            style: object.style.text,
            ...place,
            ...(chooses === undefined ? {} : { chooses }),
          });
        }
        // Phase 5: each table cell with text is a row of its own.
        if (object.type === 'table') {
          object.rows.forEach((row, cellRow) => {
            row.cells.forEach((cell, cellColumn) => {
              if (!LANGUAGES.some((language) => richTextHasContent(cell.content[language]))) return;
              rows.push({
                key: `cell:${address}:${cell.id}`,
                field: 'text',
                rich: true,
                value: cell.content,
                style: object.style.text,
                ...place,
                cellId: cell.id,
                cellRow,
                cellColumn,
              });
            });
          });
        }
        const hasAlt = LANGUAGES.some((language) => object.altText[language].trim() !== '');
        if (!object.decorative && (object.type === 'image' || hasAlt)) {
          rows.push({
            key: `altText:${address}`,
            field: 'altText',
            rich: false,
            value: object.altText,
            ...place,
          });
        }
      }
    }
    // Phase 5: places and matches after the items, as choices.
    [...(slide.question?.choices ?? []), ...(slide.question?.targets ?? [])].forEach(
      (choice, choiceIndex) => {
        rows.push({
          key: `choice:${slide.id}:${choice.id}`,
          field: 'choice',
          rich: false,
          value: choice.text,
          ...at,
          choiceId: choice.id,
          choiceIndex,
        });
      },
    );
  });
  return rows;
}

// Cells ---------------------------------------------------------------------------------------

/** Variables in a cell, so translators see them and keep them. */
export const VARIABLE_COLOUR = '#7C3AED';
/**
 * Linked words (Phase 5), in Excel's own hyperlink blue and underlined. Their addresses are in
 * the hidden Links column, in order, so translators change the words and leave the addresses.
 */
export const LINK_COLOUR = '#0563C1';
/** Slide pixels to Excel points. */
const POINTS_PER_PIXEL = 0.75;
const BLACK = '#000000';

export interface CellContext {
  /** The course's font for the cell's language. */
  font: string;
  /** How `{Name}` names a variable: the author's name, or the built-in's. */
  variableName(variableId: string): string;
}

/** A plain text in one run, in the language's font. */
export function plainCell(text: string, context: CellContext): SheetCell {
  return text === '' ? [] : [{ text, font: context.font }];
}

/**
 * Rich text as Excel runs, variables as `{Name}` in purple, every run in the font and size it has
 * on the slide. List items start `• ` or `1. `, two spaces deeper per level, one per line.
 * - Format 2 (22 Oct): a blank line separates paragraphs (and a list from the text around it);
 *   a single line break stays inside its paragraph. An empty paragraph is one more blank line
 *   pair.
 * - Format 1 (the first exports): one line per paragraph and per line break. Kept to read
 *   files exported before format 2.
 */
export function richTextCell(
  rich: RichText,
  style: TextStyle,
  context: CellContext,
  format: SheetFormat = SHEET_FORMAT,
): SheetCell {
  const runs: SheetRun[] = [];
  const base = (marks?: TextMarks): SheetRun => ({
    text: '',
    font: marks?.font ?? context.font,
    size: round((marks?.size ?? style.size) * POINTS_PER_PIXEL),
  });
  const all = lines(rich);
  all.forEach((line, index) => {
    const previous = all[index - 1];
    if (previous) {
      const sameParagraphOrList = line.kind === 'continuation' || (line.inList && previous.inList);
      runs.push({ ...base(), text: format === 1 || sameParagraphOrList ? '\n' : '\n\n' });
    }
    if (line.prefix) runs.push({ ...base(), text: line.prefix });
    for (const inline of line.content) {
      if (inline.type === 'text') {
        const marks = inline.marks;
        runs.push({
          ...base(marks),
          text: inline.text,
          ...(marks?.bold ? { bold: true } : {}),
          ...(marks?.italic ? { italic: true } : {}),
          ...(marks?.link
            ? { underline: true, color: LINK_COLOUR }
            : {
                ...(marks?.underline ? { underline: true } : {}),
                ...(marks?.color ? { color: marks.color.toUpperCase() } : {}),
              }),
        });
      } else if (inline.type === 'variable') {
        runs.push({
          ...base(),
          text: `{${context.variableName(inline.variableId)}}`,
          color: VARIABLE_COLOUR,
        });
      }
    }
  });
  return mergeRuns(runs.filter((run) => run.text !== ''));
}

/** How a rich cell lays out paragraphs (see `richTextCell`). */
export type SheetFormat = 1 | 2;
export const SHEET_FORMAT: SheetFormat = 2;

interface Line {
  prefix: string;
  content: Inline[];
  paragraph?: Paragraph;
  /** A paragraph's first line, or the line after a line break inside it. */
  kind: 'paragraph' | 'continuation';
  /** Inside a list item. */
  inList: boolean;
}

/** Rich text as lines: paragraphs split at line breaks, list items with their prefix. */
function lines(blocks: RichText, depth = 0): Line[] {
  const inList = depth > 0;
  return blocks.flatMap((block): Line[] => {
    if (block.type === 'paragraph') {
      const out: Line[] = [
        { prefix: '', content: [], paragraph: block, kind: 'paragraph', inList },
      ];
      for (const inline of block.content) {
        if (inline.type === 'lineBreak') {
          out.push({ prefix: '', content: [], paragraph: block, kind: 'continuation', inList });
        } else out[out.length - 1]?.content.push(inline);
      }
      return out;
    }
    return block.items.flatMap((item, index) => {
      const marker = block.type === 'bulletList' ? '•' : `${index + 1}.`;
      const inner = lines(item, depth + 1);
      const first = inner[0];
      if (first && first.prefix === '') first.prefix = `${'  '.repeat(depth)}${marker} `;
      return inner;
    });
  });
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function sameFormat(a: SheetRun, b: SheetRun): boolean {
  return (
    !!a.bold === !!b.bold &&
    !!a.italic === !!b.italic &&
    !!a.underline === !!b.underline &&
    a.color === b.color &&
    a.font === b.font &&
    a.size === b.size
  );
}

function mergeRuns(runs: SheetRun[]): SheetCell {
  const merged: SheetRun[] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && sameFormat(last, run)) last.text += run.text;
    else merged.push({ ...run });
  }
  return merged;
}

/** A cell's text without formatting. */
export function cellText(cell: SheetCell): string {
  return cell.map((run) => run.text).join('');
}

// What a cell means ---------------------------------------------------------------------------

type Segment =
  | { kind: 'text'; text: string; marks: TextMarks }
  | { kind: 'variable'; name: string };

const TOKEN = /\{([^{}\n]+)\}/g;

/**
 * A rich cell as the course sees it: text with bold, italic, underline and colour, and
 * `{Name}` variables. Font and size don't count (ADR 0013). A colour equal to the box's own
 * text colour, or black, or automatic, is no colour. Words in the link colour are a link,
 * the first stretch taking the first of `hrefs`, and so on; a stretch with no address left
 * is plain text.
 */
function segments(cell: SheetCell, ownColour: string, hrefs: readonly string[] = []): Segment[] {
  const own = ownColour.toUpperCase();
  const out: Segment[] = [];
  let linkIndex = -1;
  let inLink = false;
  for (const run of cell) {
    const colour = run.color?.toUpperCase();
    const linked = colour === LINK_COLOUR;
    if (linked && !inLink) linkIndex++;
    inLink = linked;
    const href = linked ? hrefs[linkIndex] : undefined;
    const marks: TextMarks = {
      ...(run.bold ? { bold: true } : {}),
      ...(run.italic ? { italic: true } : {}),
      ...(linked
        ? href !== undefined
          ? { link: { href } }
          : {}
        : {
            ...(run.underline ? { underline: true } : {}),
            ...(colour && colour !== own && colour !== BLACK && colour !== VARIABLE_COLOUR
              ? { color: colour }
              : {}),
          }),
    };
    let at = 0;
    for (const match of run.text.matchAll(TOKEN)) {
      if (match.index > at)
        out.push({ kind: 'text', text: run.text.slice(at, match.index), marks });
      out.push({ kind: 'variable', name: match[1] ?? '' });
      at = match.index + match[0].length;
    }
    if (at < run.text.length) out.push({ kind: 'text', text: run.text.slice(at), marks });
  }
  // Neighbours with the same marks are one stretch of text.
  const merged: Segment[] = [];
  for (const segment of out) {
    const last = merged[merged.length - 1];
    if (
      last?.kind === 'text' &&
      segment.kind === 'text' &&
      JSON.stringify(last.marks) === JSON.stringify(segment.marks)
    ) {
      last.text += segment.text;
    } else merged.push(segment.kind === 'text' ? { ...segment } : segment);
  }
  return merged;
}

/** What a cell says, as a string that is equal for cells that mean the same. */
function meaning(row: TranslationRow, cell: SheetCell, hrefs: readonly string[] = []): string {
  if (!row.rich) return plainFromCell(cell);
  return JSON.stringify(segments(cell, row.style.color, hrefs));
}

/**
 * A column after English and Arabic (ADR 0053): a dialect, whose empty cell follows its
 * language, or an added language, whose words are only its own, table cells included.
 */
export interface TableLanguage {
  id: LanguageId;
  tag: string;
  name: string;
  /** The language a dialect follows where it has no words; null for an added language. */
  follows: LanguageId | null;
  /** The layout it reads in, for its font and direction. */
  slot: Language;
}

/**
 * The course's columns after English and Arabic: the dialects of English and Arabic, in their
 * order, then each added language followed by its dialects.
 */
export function tableLanguages(course: Course): TableLanguage[] {
  const variants = courseVariants(course);
  const dialect = (variant: (typeof variants)[number]): TableLanguage => ({
    id: variant.id,
    tag: variant.tag,
    name: variant.name,
    follows: variant.parent,
    slot: parentLanguage(course, variant.parent),
  });
  return [
    ...variants.filter((variant) => isBaseLanguage(variant.parent)).map(dialect),
    ...addedLanguages(course).flatMap((language) => [
      {
        id: language.id,
        tag: language.tag,
        name: language.name,
        follows: null,
        slot: slotFor(language.direction),
      },
      ...variants.filter((variant) => variant.parent === language.id).map(dialect),
    ]),
  ];
}

/** Link addresses per language, in order; a dialect's under its id, where it has its own. */
type Links = Record<Language, string[]> & Record<string, string[] | undefined>;

/** A rich row's link addresses per language and dialect, in order (Phase 5). */
function rowLinks(row: TranslationRow, variants: readonly TableLanguage[] = []): Links {
  const links = Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      row.rich ? textLinks(row.value[language]).map((link) => link.href) : [],
    ]),
  ) as Links;
  for (const variant of variants) {
    const own =
      row.rich && (!row.cellId || variant.follows === null)
        ? ownValue<RichText>(row.value, variant.id)
        : undefined;
    const hrefs = own ? textLinks(own).map((link) => link.href) : [];
    if (hrefs.length > 0) links[variant.id] = hrefs;
  }
  return links;
}

/** The Links column's text for a row: none without links, else the addresses as JSON. */
function linksCell(links: Links): string {
  return Object.values(links).some((list) => (list?.length ?? 0) > 0) ? JSON.stringify(links) : '';
}

/** A Links cell back as addresses per language and dialect; nothing for a cell that isn't one. */
function readLinksCell(text: string): Links {
  const empty = Object.fromEntries(LANGUAGES.map((l) => [l, []])) as unknown as Links;
  if (text.trim() === '') return empty;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    for (const language of new Set([...LANGUAGES, ...Object.keys(parsed)])) {
      const list = parsed[language];
      empty[language] = Array.isArray(list)
        ? list.filter((href): href is string => typeof href === 'string')
        : [];
    }
  } catch {
    // Not ours: no links.
  }
  return empty;
}

/** A plain cell's text: lines joined with spaces, without trailing space. */
function plainFromCell(cell: SheetCell): string {
  return cellText(cell)
    .replace(/\s*\n\s*/g, ' ')
    .trimEnd();
}

/** FNV-1a: a short fingerprint of what a cell meant when it was exported. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// The sheet -----------------------------------------------------------------------------------

export interface TableLabels {
  sheet: string;
  where: string;
  language: Record<Language, string>;
  key: string;
  exported: string;
  /** Phase 5: the hidden column with each row's link addresses. */
  links: string;
  /** Where a row's text is, for people: "Slide 2 · Body". */
  describe(row: TranslationRow): string;
  /** A dialect's or an added language's column (ADR 0053): "Emirati (ar-AE)" when not given. */
  dialect?(variant: Pick<TableLanguage, 'name' | 'tag'>): string;
}

export interface TableContext {
  labels: TableLabels;
  /** The course's font per language. */
  fonts: Record<Language, string>;
  variableName(variableId: string): string;
  /**
   * The course's dialects (before 0.8.8) and added languages (ADR 0053), a column each after
   * English and Arabic: `tableLanguages`.
   */
  variants?: readonly TableLanguage[];
}

function dialectHeader(labels: TableLabels, variant: TableLanguage): string {
  return labels.dialect?.(variant) ?? `${variant.name} (${variant.tag})`;
}

/**
 * A dialect's or an added language's cell: its own words only. Empty, a dialect follows its
 * language, as in the table; an added language has none yet. Table cells have no words of their
 * own in a dialect, so theirs is always empty; an added language's are its own.
 */
function dialectCell(
  row: TranslationRow,
  variant: TableLanguage,
  context: TableContext,
  format: SheetFormat = SHEET_FORMAT,
): SheetCell {
  const own =
    row.cellId && variant.follows !== null
      ? undefined
      : ownValue<RichText | string>(row.value, variant.id);
  if (own === undefined || isEmptyValue(own)) return [];
  const cell = {
    font: context.fonts[variant.slot],
    variableName: context.variableName,
  };
  return row.rich
    ? richTextCell(own as RichText, row.style, cell, format)
    : plainCell(own as string, cell);
}

function cellOf(
  row: TranslationRow,
  language: Language,
  context: TableContext,
  format: SheetFormat = SHEET_FORMAT,
): SheetCell {
  const cell = { font: context.fonts[language], variableName: context.variableName };
  return row.rich
    ? richTextCell(row.value[language], row.style, cell, format)
    : plainCell(row.value[language], cell);
}

/**
 * The sheet to save: Where, English, Arabic (right to left), then two hidden columns the
 * import needs: each row's key, and a fingerprint of both texts as exported.
 */
export function translationTable(
  rows: TranslationRow[],
  context: TableContext,
  /** Only tests ask for an older format, to stand in for an old export. */
  format: SheetFormat = SHEET_FORMAT,
): SheetTable {
  const { labels } = context;
  const variants = context.variants ?? [];
  return {
    sheet: labels.sheet,
    columns: [
      { header: labels.where, width: 28 },
      ...LANGUAGES.map((language) => ({
        header: labels.language[language],
        width: 60,
        rightToLeft: language === 'ar',
      })),
      ...variants.map((variant) => ({
        header: dialectHeader(labels, variant),
        width: 60,
        rightToLeft: variant.slot === 'ar',
      })),
      { header: labels.key, hidden: true },
      { header: labels.exported, hidden: true },
      { header: labels.links, hidden: true },
    ],
    rows: rows.map((row) => {
      const links = rowLinks(row, variants);
      const cells = LANGUAGES.map((language) => cellOf(row, language, context, format));
      const prints = cells.map((cell, i) =>
        fingerprint(meaning(row, cell, links[LANGUAGES[i] as Language])),
      );
      // A dialect's fingerprint is named, after the languages', so older Haoua reads the file.
      const dialects = variants.map((variant) => dialectCell(row, variant, context, format));
      dialects.forEach((cell, i) => {
        const id = variants[i]?.id ?? '';
        prints.push(`${id}=${fingerprint(meaning(row, cell, links[id]))}`);
      });
      const linksText = linksCell(links);
      return [
        plainCell(labels.describe(row), { font: 'Calibri', variableName: context.variableName }),
        ...cells,
        ...dialects,
        [{ text: row.key }],
        // The format comes first, so an import knows how this file lays out paragraphs.
        [{ text: format === 1 ? prints.join(' ') : `v${format} ${prints.join(' ')}` }],
        linksText === '' ? [] : [{ text: linksText }],
      ];
    }),
  };
}

// Import --------------------------------------------------------------------------------------

export interface TranslationChange {
  row: TranslationRow;
  /** English, Arabic, a dialect (before 0.8.8) or an added language (ADR 0053). */
  language: LanguageId;
  /** A dialect's change: its language, whose words it uses where it has none of its own. */
  parent?: LanguageId;
  /** The text now and after the import, without formatting, for the summary. */
  before: string;
  after: string;
  value: RichText | string;
  /** The old text had a font or size on part of it, which the import drops. */
  loosesFontOrSize: boolean;
  /** The words changed (not only their formatting). */
  textChanged: boolean;
  /** Bold, italic, underline or colour that changed, so a formatting-only change shows. */
  formatting: FormattingChange[];
}

export type FormattingChange =
  | { mark: 'bold' | 'italic' | 'underline'; change: 'added' | 'removed' }
  | { mark: 'color'; change: 'changed' };

/** One character of rich text with the marks that can travel through Excel. */
interface Styled {
  char: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
}

function styledChars(rich: RichText): Styled[] {
  const out: Styled[] = [];
  const plainMarks = { bold: false, italic: false, underline: false, color: '' };
  const walk = (blocks: RichText) => {
    for (const block of blocks) {
      if (block.type !== 'paragraph') {
        for (const item of block.items) walk(item);
        continue;
      }
      if (out.length > 0) out.push({ char: '\n', ...plainMarks });
      for (const inline of block.content) {
        if (inline.type === 'text') {
          const marks = {
            bold: !!inline.marks?.bold,
            italic: !!inline.marks?.italic,
            underline: !!inline.marks?.underline,
            color: inline.marks?.color?.toUpperCase() ?? '',
          };
          for (const char of inline.text) out.push({ char, ...marks });
        } else {
          out.push({
            char: inline.type === 'variable' ? `{${inline.variableId}}` : '\n',
            ...plainMarks,
          });
        }
      }
    }
  };
  walk(rich);
  return out;
}

/**
 * What formatting differs between two rich texts. With the same words, letter by letter:
 * bold added to a word shows even when nothing else changed. With different words, by which
 * formatting each uses at all.
 */
export function formattingChanges(
  before: RichText,
  after: RichText,
): {
  textChanged: boolean;
  formatting: FormattingChange[];
} {
  const a = styledChars(before);
  const b = styledChars(after);
  const textChanged = a.map((c) => c.char).join('') !== b.map((c) => c.char).join('');
  const formatting: FormattingChange[] = [];
  for (const mark of ['bold', 'italic', 'underline'] as const) {
    let added: boolean;
    let removed: boolean;
    if (!textChanged) {
      added = a.some((c, i) => !c[mark] && b[i]?.[mark]);
      removed = a.some((c, i) => c[mark] && !b[i]?.[mark]);
    } else {
      added = !a.some((c) => c[mark]) && b.some((c) => c[mark]);
      removed = a.some((c) => c[mark]) && !b.some((c) => c[mark]);
    }
    if (added) formatting.push({ mark, change: 'added' });
    if (removed) formatting.push({ mark, change: 'removed' });
  }
  const colours = (chars: Styled[]) => [...new Set(chars.map((c) => c.color))].sort().join(' ');
  const colourChanged = textChanged
    ? colours(a) !== colours(b)
    : a.some((c, i) => c.color !== b[i]?.color);
  if (colourChanged) formatting.push({ mark: 'color', change: 'changed' });
  return { textChanged, formatting };
}

export interface ImportPlan {
  changes: TranslationChange[];
  /** Changed in the file and, since the export, in the course too: left alone. */
  conflicts: Array<{ row: TranslationRow; language: LanguageId }>;
  /** Words typed in a dialect's column for a table cell, which takes its language's: left alone. */
  dialectCells: Array<{ row: TranslationRow; language: LanguageId }>;
  /** Changed rows whose variables differ from the other language's: left alone. */
  variableMismatches: TranslationRow[];
  /** Keys of rows whose text no longer exists in the course. */
  gone: string[];
}

export type ImportProblem = 'notExported';

export interface ImportContext extends TableContext {
  /** The variable a `{Name}` means, if any. */
  variableId(name: string): string | undefined;
}

/**
 * What importing `table` would change. A cell counts as changed when it means something else
 * than when it was exported; a change in the course since then makes it a conflict. Without
 * fingerprints (a sheet made by hand), a cell is changed when it differs from the course.
 */
export function planTranslationImport(
  course: Course,
  table: SheetTable,
  context: ImportContext,
): ImportPlan | ImportProblem {
  const { labels } = context;
  const column = (header: string) => table.columns.findIndex((c) => c.header.trim() === header);
  const keyColumn = column(labels.key);
  if (keyColumn === -1) return 'notExported';
  const exportedColumn = column(labels.exported);
  const linksColumn = column(labels.links);
  const languageColumns = LANGUAGES.map((language) => column(labels.language[language]));
  // Each dialect's and added language's column, by its header, or by its name or code alone.
  const variants = tableLanguages(course);
  const dialectColumns = variants.map((variant) => {
    const names = [dialectHeader(labels, variant), variant.name, variant.tag].map((name) =>
      name.trim().toLowerCase(),
    );
    return table.columns.findIndex((c) => names.includes(c.header.trim().toLowerCase()));
  });

  const current = new Map(translationRows(course).map((row) => [row.key, row]));
  const plan: ImportPlan = {
    changes: [],
    conflicts: [],
    dialectCells: [],
    variableMismatches: [],
    gone: [],
  };
  const seen = new Set<string>();
  for (const cells of table.rows) {
    const key = cellText(cells[keyColumn] ?? []).trim();
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    const row = current.get(key);
    if (!row) {
      plan.gone.push(key);
      continue;
    }
    // "v2 1a2b3c4d 5e6f7a8b": the sheet format, then a fingerprint per language. Files from
    // before format 2 have no "v…": they lay out paragraphs one per line (format 1). A sheet
    // without fingerprints is read in the current format.
    const tokens = cellText(cells[exportedColumn] ?? [])
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const version = /^v(\d+)$/.exec(tokens[0] ?? '')?.[1];
    const format: SheetFormat =
      version === '2' ? 2 : exportedColumn === -1 || tokens.length === 0 ? SHEET_FORMAT : 1;
    const prints = (version ? tokens.slice(1) : tokens).filter((token) => !token.includes('='));
    const dialectPrints = new Map(
      tokens.flatMap((token) => {
        const at = token.indexOf('=');
        return at > 0 ? [[token.slice(0, at), token.slice(at + 1)] as const] : [];
      }),
    );
    const ourLinks = rowLinks(row, variants);
    // A file from before links has no Links column: its addresses are ours.
    const theirLinks =
      linksColumn === -1 ? ourLinks : readLinksCell(cellText(cells[linksColumn] ?? []));
    const rowChanges: TranslationChange[] = [];
    LANGUAGES.forEach((language, i) => {
      const at = languageColumns[i] ?? -1;
      if (at === -1) return;
      const theirs = meaning(row, cells[at] ?? [], theirLinks[language]);
      const ours = meaning(row, cellOf(row, language, context, format), ourLinks[language]);
      const base = exportedColumn === -1 ? undefined : prints[i];
      const changedInFile = base ? fingerprint(theirs) !== base : theirs !== ours;
      if (!changedInFile || theirs === ours) return;
      if (base && fingerprint(ours) !== base) {
        plan.conflicts.push({ row, language });
        return;
      }
      rowChanges.push(
        change(row, language, cells[at] ?? [], context, format, theirLinks[language]),
      );
    });
    // Dialects (before 0.8.8): the same rule, against their own words; an empty cell, or one
    // that says what its language says, follows the language.
    variants.forEach((variant, i) => {
      const at = dialectColumns[i] ?? -1;
      if (at === -1) return;
      const cell = cells[at] ?? [];
      const theirs = meaning(row, cell, theirLinks[variant.id]);
      const ours = meaning(row, dialectCell(row, variant, context, format), ourLinks[variant.id]);
      const base = exportedColumn === -1 ? undefined : dialectPrints.get(variant.id);
      const changedInFile = base ? fingerprint(theirs) !== base : theirs !== ours;
      if (!changedInFile || theirs === ours) return;
      // An added language follows nothing: its empty cell means it has no words.
      const parentMeaning =
        variant.follows === null
          ? null
          : meaning(row, followedCell(row, variant, context, format), ourLinks[variant.follows]);
      const follows = cellText(cell).trim() === '' || theirs === parentMeaning;
      if (row.cellId && variant.follows !== null) {
        if (!follows) plan.dialectCells.push({ row, language: variant.id });
        return;
      }
      if (base && fingerprint(ours) !== base) {
        plan.conflicts.push({ row, language: variant.id });
        return;
      }
      const change = dialectChange(row, variant, follows ? [] : cell, context, format, {
        hrefs: theirLinks[variant.id] ?? [],
        follows,
      });
      // Already following its language, and still: nothing to change.
      if (follows && ownValue(row.value, variant.id) === undefined) return;
      rowChanges.push(change);
    });
    if (rowChanges.length === 0) continue;
    if (row.rich && !sameVariables(row, rowChanges)) {
      plan.variableMismatches.push(row);
      continue;
    }
    plan.changes.push(...rowChanges);
  }
  return plan;
}

function change(
  row: TranslationRow,
  language: Language,
  cell: SheetCell,
  context: ImportContext,
  format: SheetFormat,
  hrefs: readonly string[] = [],
): TranslationChange {
  if (!row.rich) {
    const value = plainFromCell(cell);
    return {
      row,
      language,
      before: row.value[language],
      after: value,
      value,
      loosesFontOrSize: false,
      textChanged: true,
      formatting: [],
    };
  }
  const other = LANGUAGES.find((l) => l !== language) ?? language;
  const previous = row.value[language];
  const value = richFromCell(cell, row.style, previous, row.value[other], context, format, hrefs);
  return {
    row,
    language,
    before: plainText(previous).trimEnd(),
    after: plainFromCell(cell),
    value,
    loosesFontOrSize: hasFontOrSize(previous),
    ...formattingChanges(previous, value),
  };
}

/** What a dialect's language says in a row: English's or Arabic's, or an added language's own. */
function followedCell(
  row: TranslationRow,
  variant: TableLanguage,
  context: TableContext,
  format: SheetFormat,
): SheetCell {
  const followed = variant.follows ?? variant.id;
  return isBaseLanguage(followed)
    ? cellOf(row, followed, context, format)
    : dialectCell(row, { ...variant, id: followed, follows: null }, context, format);
}

/**
 * A dialect's or an added language's cell back as its own words; none when a dialect follows its
 * language, or an added language's cell is empty.
 */
function dialectChange(
  row: TranslationRow,
  variant: TableLanguage,
  cell: SheetCell,
  context: ImportContext,
  format: SheetFormat,
  { hrefs = [], follows }: { hrefs?: readonly string[]; follows: boolean },
): TranslationChange {
  const language = variant.id;
  const parent = variant.follows;
  const parentOf = parent === null ? {} : { parent };
  if (!row.rich) {
    const own = ownValue<string>(row.value, language) ?? '';
    const value = follows ? '' : plainFromCell(cell);
    return {
      row,
      language,
      ...parentOf,
      before: own,
      after: value,
      value,
      loosesFontOrSize: false,
      textChanged: true,
      formatting: [],
    };
  }
  const own = ownValue<RichText>(row.value, language);
  // A dialect's words start from its language's; an added language's from its layout's, for
  // formatting only.
  const followed =
    parent === null ? row.value[variant.slot] : (ownValue<RichText>(row.value, parent) ?? []);
  const previous = own ?? followed;
  const value = follows
    ? []
    : richFromCell(cell, row.style, previous, followed, context, format, hrefs);
  return {
    row,
    language,
    ...parentOf,
    before: own ? plainText(own).trimEnd() : '',
    after: follows ? '' : plainFromCell(cell),
    value,
    loosesFontOrSize: !follows && !!own && hasFontOrSize(own),
    ...(follows || !own ? { textChanged: true, formatting: [] } : formattingChanges(own, value)),
  };
}

/**
 * Both languages of a row show the same variables, as many times each, after the import, and
 * so does a dialect given words of its own.
 */
function sameVariables(row: RichRow, changes: TranslationChange[]): boolean {
  const after = (language: Language): RichText =>
    (changes.find((c) => c.language === language)?.value as RichText | undefined) ??
    row.value[language];
  const [first, ...others] = LANGUAGES.map((language) =>
    variableIds(after(language)).sort().join(' '),
  );
  const dialects = changes
    .filter((c) => !isBaseLanguage(c.language) && !isEmptyValue(c.value))
    .map((c) =>
      variableIds(c.value as RichText)
        .sort()
        .join(' '),
    );
  return [...others, ...dialects].every((ids) => ids === first);
}

function eachInline(blocks: RichText, visit: (inline: Inline) => void): void {
  for (const block of blocks) {
    if (block.type === 'paragraph') block.content.forEach(visit);
    else for (const item of block.items) eachInline(item, visit);
  }
}

function variableIds(rich: RichText): string[] {
  const ids: string[] = [];
  eachInline(rich, (inline) => {
    if (inline.type === 'variable') ids.push(inline.variableId);
  });
  return ids;
}

function hasFontOrSize(rich: RichText): boolean {
  let found = false;
  eachInline(rich, (inline) => {
    if (inline.type === 'text' && (inline.marks?.font || inline.marks?.size)) found = true;
  });
  return found;
}

const LIST_ITEM = /^( *)(•|\d+[.)])[  ]+/;

/**
 * A rich cell back as rich text. Lines starting `• ` or `1. ` are list items, nested by two
 * spaces. `{Name}` of a variable becomes that variable, with the format it had (percent). Each
 * paragraph keeps the alignment and direction of the paragraph it replaces, in order.
 * - Format 2: a blank line starts a new paragraph, and each extra blank line pair is an empty
 *   paragraph; a single line break stays inside its paragraph (Alt+Enter once in Excel).
 * - Format 1: every line is a paragraph.
 */
function richFromCell(
  cell: SheetCell,
  style: TextStyle,
  previous: RichText,
  other: RichText,
  context: ImportContext,
  format: SheetFormat,
  hrefs: readonly string[] = [],
): RichText {
  const formats = variableFormats(previous, other);
  const used = new Map<string, number>();
  const oldParagraphs = lines(previous)
    .filter((line) => format === 1 || line.kind === 'paragraph')
    .map((line) => line.paragraph);

  /** One line's text and variables, and its list marker if it has one. */
  const read = (line: Segment[]) => {
    const first = line[0];
    const match = first?.kind === 'text' ? LIST_ITEM.exec(first.text) : null;
    if (match && first?.kind === 'text') {
      const rest = first.text.slice(match[0].length);
      line = rest === '' ? line.slice(1) : [{ ...first, text: rest }, ...line.slice(1)];
    }
    const content: Inline[] = line.map((segment): Inline => {
      if (segment.kind === 'text') {
        return Object.keys(segment.marks).length > 0
          ? { type: 'text', text: segment.text, marks: segment.marks }
          : { type: 'text', text: segment.text };
      }
      const variableId = context.variableId(segment.name);
      if (!variableId) return { type: 'text', text: `{${segment.name}}` };
      const n = used.get(variableId) ?? 0;
      used.set(variableId, n + 1);
      const shown = formats.get(variableId)?.[n] ?? formats.get(variableId)?.[0];
      return shown
        ? { type: 'variable', variableId, format: shown }
        : { type: 'variable', variableId };
    });
    const list = match
      ? { depth: Math.floor((match[1]?.length ?? 0) / 2), ordered: match[2] !== '•' }
      : null;
    return { content, list };
  };

  const parsed: ParsedLine[] = [];
  const start = (content: Inline[], list: ParsedLine['list']) => {
    const old = oldParagraphs[parsed.length];
    parsed.push({
      paragraph: {
        type: 'paragraph',
        ...(old?.align ? { align: old.align } : {}),
        ...(old?.dir ? { dir: old.dir } : {}),
        content: mergeText(content),
      },
      list,
    });
  };

  let blank = 0;
  for (const line of splitLines(segments(cell, style.color, hrefs))) {
    const empty = line.every((segment) => segment.kind === 'text' && segment.text.trim() === '');
    if (format === 1) {
      const { content, list } = read(line);
      start(content, list);
      continue;
    }
    if (empty) {
      blank++;
      continue;
    }
    const { content, list } = read(line);
    const current = parsed[parsed.length - 1];
    if (current && !list && blank === 0) {
      current.paragraph.content = mergeText([
        ...current.paragraph.content,
        { type: 'lineBreak' },
        ...content,
      ]);
    } else {
      if (current) for (let k = 0; k < Math.floor((blank - 1) / 2); k++) start([], null);
      start(content, list);
    }
    blank = 0;
  }
  return buildBlocks(parsed);
}

function splitLines(segments: Segment[]): Segment[][] {
  const out: Segment[][] = [[]];
  for (const segment of segments) {
    if (segment.kind !== 'text') {
      out[out.length - 1]?.push(segment);
      continue;
    }
    segment.text.split('\n').forEach((piece, index) => {
      if (index > 0) out.push([]);
      if (piece !== '') out[out.length - 1]?.push({ ...segment, text: piece });
    });
  }
  return out;
}

function mergeText(content: Inline[]): Inline[] {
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

/** The formats each variable is shown with, in order, from the old text then the other language. */
function variableFormats(...texts: RichText[]): Map<string, VariableFormat[]> {
  const formats = new Map<string, VariableFormat[]>();
  for (const text of texts) {
    const seen = new Map<string, VariableFormat[]>();
    eachInline(text, (inline) => {
      if (inline.type === 'variable' && inline.format) {
        seen.set(inline.variableId, [...(seen.get(inline.variableId) ?? []), inline.format]);
      }
    });
    for (const [id, list] of seen) if (!formats.has(id)) formats.set(id, list);
  }
  return formats;
}

interface ParsedLine {
  paragraph: Paragraph;
  list: { depth: number; ordered: boolean } | null;
}

/** Paragraphs and list items back into blocks, lists nested by depth. */
function buildBlocks(parsed: ParsedLine[]): Block[] {
  const blocks: Block[] = [];
  // The open lists, outermost first, each with the blocks of its last item.
  const open: Array<{ ordered: boolean; items: Block[][] }> = [];
  for (const { paragraph, list } of parsed) {
    if (!list) {
      open.length = 0;
      blocks.push(paragraph);
      continue;
    }
    const depth = Math.min(list.depth, open.length);
    open.length = Math.min(open.length, depth + 1);
    let current = open[depth];
    if (!current || current.ordered !== list.ordered) {
      current = { ordered: list.ordered, items: [] };
      const block: Block = {
        type: list.ordered ? 'orderedList' : 'bulletList',
        items: current.items,
      };
      const parent = open[depth - 1];
      const parentItem = parent?.items[parent.items.length - 1];
      if (parentItem) parentItem.push(block);
      else blocks.push(block);
      open[depth] = current;
      open.length = depth + 1;
    }
    current.items.push([paragraph]);
  }
  return blocks;
}

/** Makes the planned changes, in one undo step. */
export function applyTranslationImport(course: CourseDoc, changes: TranslationChange[]): void {
  course.transact(() => {
    for (const { row, language, value } of changes) {
      const { slideId, layerId, objectId, choiceId } = row;
      if (row.field === 'courseTitle') course.setCourseTitle(language, value as string);
      else if (row.field === 'slideTitle' && slideId) {
        course.setSlideTitle(slideId, language, value as string);
      } else if (row.field === 'choice' && slideId && choiceId) {
        course.setChoiceText(slideId, choiceId, language, value as string);
      } else if (slideId && layerId && objectId) {
        const address = { slideId, layerId, objectId };
        if (row.field === 'altText') course.setAltText(address, language, value as string);
        else if (row.cellId) course.setCellText(address, row.cellId, language, value as RichText);
        else course.setRichText(address, language, value as RichText);
      }
    }
  });
}
