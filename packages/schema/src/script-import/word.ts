/**
 * A Word document as `haoua-docx` reads it (stage K): paragraphs and tables in order, each
 * paragraph with its style, list numbering and formatted runs. Line breaks inside a paragraph
 * are `\n` in the text.
 */
export interface WordDocument {
  blocks: WordBlock[];
}

export type WordBlock = WordParagraph | WordTable;

export interface WordParagraph {
  type: 'paragraph';
  /** The style's name as Word shows it. */
  style?: string;
  /** 1 to 9 for a heading. */
  heading?: number;
  /** Word's own bullet or numbering. */
  list?: { level: number; numbered: boolean };
  rightToLeft?: boolean;
  runs: WordRun[];
}

export interface WordTable {
  type: 'table';
  /** Word's table title; the script template's guide tables say `Haoua script guide`. */
  caption?: string;
  /** Rows of cells; each cell holds its own blocks. */
  rows: WordBlock[][][];
}

export interface WordRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** `#RRGGBB`. */
  color?: string;
  highlight?: string;
  /** Phase 5: the address the words link to in the script. */
  link?: string;
}

export function runsText(runs: readonly WordRun[]): string {
  return runs.map((run) => run.text).join('');
}

/** Every paragraph in the blocks, nested tables included, in reading order. */
export function cellParagraphs(blocks: readonly WordBlock[]): WordParagraph[] {
  return blocks.flatMap((block) =>
    block.type === 'paragraph' ? [block] : block.rows.flatMap((row) => row.flatMap(cellParagraphs)),
  );
}
