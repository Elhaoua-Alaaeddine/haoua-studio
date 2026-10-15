import type { DirectionOverride } from './types';

/**
 * Rich text as the player renders it, without TipTap or ProseMirror. Node names follow
 * TipTap's (paragraph, bulletList, orderedList) so the editor's content maps one to one.
 */
export type RichText = Block[];

export type Block = Paragraph | List;

/** Logical alignment: `start` is left in English and right in Arabic. */
export type TextAlign = 'start' | 'center' | 'end' | 'justify';

export interface Paragraph {
  type: 'paragraph';
  align?: TextAlign;
  dir?: DirectionOverride;
  content: Inline[];
}

export interface List {
  type: 'bulletList' | 'orderedList';
  /** Each item holds its own blocks, so lists can nest. */
  items: Block[][];
}

export type Inline = TextRun | VariableRef | LineBreak;

export interface TextMarks {
  bold?: true;
  italic?: true;
  underline?: true;
  color?: string;
  /** Pixels. */
  size?: number;
  font?: string;
}

export interface TextRun {
  type: 'text';
  text: string;
  marks?: TextMarks;
}

/** A variable's current value, rendered inside <bdi> so mixed-direction values display correctly. */
export interface VariableRef {
  type: 'variable';
  variableId: string;
}

export interface LineBreak {
  type: 'lineBreak';
}

/** The text without formatting or variables; paragraphs and list items end with a newline. */
export function plainText(rich: RichText): string {
  return rich.map(blockText).join('').replace(/\n$/, '');
}

function blockText(block: Block): string {
  if (block.type === 'paragraph') {
    const line = block.content
      .map((inline) =>
        inline.type === 'text' ? inline.text : inline.type === 'lineBreak' ? '\n' : '',
      )
      .join('');
    return `${line}\n`;
  }
  return block.items.map((item) => item.map(blockText).join('')).join('');
}

/** True when the text has something a learner can read. */
export function hasText(rich: RichText): boolean {
  return plainText(rich).trim() !== '';
}
