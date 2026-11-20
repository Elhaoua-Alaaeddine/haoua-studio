import {
  type Block,
  LANGUAGES,
  type Language,
  type Paragraph,
  plainText,
  type RichText,
} from '@haoua/course-format';
import type { Segment, SegmentInit, SegmentKind } from '@haoua/schema';

/**
 * The pairing view (stage K): each language's script as a column of pieces (paragraphs and
 * list items). The author marks where each part starts; when both columns have as many
 * parts, they pair one to one. Nothing is paired automatically when the counts differ.
 */
export interface Piece {
  /** A paragraph, or a list item's blocks. */
  blocks: Block[];
  /** Set for a list item: which kind of list it was in. */
  list?: 'bulletList' | 'orderedList';
  /** A new part starts here. The first piece always starts one. */
  starts: boolean;
  /**
   * A later line of a paragraph split at its line breaks (stage AC: English written with line
   * breaks inside a paragraph could only pair with Arabic written as paragraphs into fewer,
   * larger parts). In the same part as the line before, it joins it again with a line break.
   */
  joined?: boolean;
}

export type Columns = Record<Language, Piece[]>;

function pieces(rich: RichText, starts: boolean): Piece[] {
  const out: Piece[] = [];
  for (const block of rich) {
    if (block.type === 'paragraph') {
      const lines: Paragraph['content'][] = [[]];
      for (const inline of block.content) {
        if (inline.type === 'lineBreak') lines.push([]);
        else lines[lines.length - 1]?.push(inline);
      }
      lines.forEach((content, index) => {
        const piece: Piece = { blocks: [{ ...block, content }], starts: false };
        if (index > 0) piece.joined = true;
        out.push(piece);
      });
    } else
      for (const item of block.items) out.push({ blocks: item, list: block.type, starts: false });
  }
  const first = out[0];
  if (first) first.starts = starts;
  return out;
}

/** The slide's segments as columns; each existing segment starts a part. */
export function columnsFrom(segments: readonly Segment[]): Columns {
  const columns = { en: [], ar: [] } as Columns;
  for (const segment of segments) {
    for (const language of LANGUAGES) {
      columns[language].push(...pieces(segment.text[language], true));
    }
  }
  for (const language of LANGUAGES) {
    const first = columns[language][0];
    if (first) first.starts = true;
  }
  return columns;
}

export function partCount(column: readonly Piece[]): number {
  return column.filter((piece, index) => piece.starts || index === 0).length;
}

/** Each part's pieces, in order. */
function parts(column: readonly Piece[]): Piece[][] {
  const out: Piece[][] = [];
  column.forEach((piece, index) => {
    if (piece.starts || index === 0 || out.length === 0) out.push([]);
    out[out.length - 1]?.push(piece);
  });
  return out;
}

/** Pieces back to rich text: neighbouring list items of one kind make one list again. */
function richOf(part: readonly Piece[]): RichText {
  const out: Block[] = [];
  part.forEach((piece, index) => {
    const last = out[out.length - 1];
    const before = part[index - 1];
    const first = piece.blocks[0];
    if (
      piece.joined &&
      before &&
      !before.list &&
      last?.type === 'paragraph' &&
      first?.type === 'paragraph'
    ) {
      last.content = [...last.content, { type: 'lineBreak' }, ...first.content];
    } else if (!piece.list)
      out.push(
        ...piece.blocks.map((block) =>
          block.type === 'paragraph' ? { ...block, content: [...block.content] } : block,
        ),
      );
    else if (last && last.type === piece.list) last.items.push(piece.blocks);
    else out.push({ type: piece.list, items: [piece.blocks] });
  });
  return out;
}

/**
 * The paired segments, or null while the columns have different numbers of parts. Part `i`
 * keeps the code of the slide's segment `i`, so segments that stay keep their ID.
 */
export function pairColumns(columns: Columns, existing: readonly Segment[]): SegmentInit[] | null {
  const en = parts(columns.en);
  const ar = parts(columns.ar);
  // A language with no text yet takes the other's parts with nothing in them.
  const count = Math.max(en.length, ar.length);
  if (en.length && ar.length && en.length !== ar.length) return null;
  return Array.from({ length: count }, (_, index) => {
    const left = en[index] ?? [];
    const right = ar[index] ?? [];
    const first = left[0] ?? right[0];
    const kind: SegmentKind = first?.list ? 'point' : (existing[index]?.kind ?? 'text');
    const init: SegmentInit = {
      kind: kind === 'point' && !first?.list ? 'text' : kind,
      level: existing[index]?.level ?? 0,
      paired: true,
      text: { en: richOf(left), ar: richOf(right) },
    };
    const code = existing[index]?.code;
    if (code) init.code = code;
    return init;
  });
}

/** A piece's words, for the pairing view's rows. */
export function pieceText(piece: Piece): string {
  return plainText(piece.blocks);
}
