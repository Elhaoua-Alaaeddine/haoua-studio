import type { Block, Inline, Paragraph, RichText, TextMarks } from '@haoua/course-format';
import type { ScriptNode } from './group';
import type { ScriptLine } from './lines';
import type { WordRun } from './word';

/**
 * Company-detail placeholders (`{ClientName}`) become references to the course variable of
 * that name (user, 21 Oct). `onUnknown` hears about names the course doesn't have; they stay
 * as typed, so nothing is lost.
 */
export interface Placeholders {
  variableId(name: string): string | undefined;
  onUnknown(name: string): void;
}

const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]{0,63})\}/g;

/** Bold, italic and underline travel; colours and highlights in a script are notes to the builder. */
function inlines(runs: readonly WordRun[], placeholders: Placeholders): Inline[] {
  const out: Inline[] = [];
  for (const run of runs) {
    const marks: TextMarks = {};
    if (run.bold) marks.bold = true;
    if (run.italic) marks.italic = true;
    if (run.underline) marks.underline = true;
    const text = (piece: string) => {
      if (!piece) return;
      out.push(
        Object.keys(marks).length
          ? { type: 'text', text: piece, marks }
          : { type: 'text', text: piece },
      );
    };
    let at = 0;
    for (const match of run.text.matchAll(PLACEHOLDER)) {
      const name = match[1] ?? '';
      const variableId = placeholders.variableId(name);
      if (!variableId) {
        placeholders.onUnknown(name);
        continue;
      }
      text(run.text.slice(at, match.index));
      out.push({ type: 'variable', variableId });
      at = (match.index ?? 0) + match[0].length;
    }
    text(run.text.slice(at));
  }
  return out;
}

/** Lines as paragraphs; later lines of the same Word paragraph follow a line break. */
export function linesToRich(lines: readonly ScriptLine[], placeholders: Placeholders): RichText {
  const blocks: Paragraph[] = [];
  for (const line of lines) {
    const content = inlines(line.runs, placeholders);
    const last = blocks[blocks.length - 1];
    if (line.continued && last) last.content.push({ type: 'lineBreak' }, ...content);
    else blocks.push({ type: 'paragraph', content });
  }
  return blocks;
}

/**
 * A group as one segment's text: its own lines, then its children as a list (when they
 * couldn't be paired one by one, they stay together with the group).
 */
export function nodeToRich(
  node: ScriptNode,
  withChildren: boolean,
  placeholders: Placeholders,
): RichText {
  const rich: Block[] = linesToRich(node.lines, placeholders);
  if (withChildren && node.children.length > 0) {
    rich.push({
      type: node.children[0]?.kind === 'number' ? 'orderedList' : 'bulletList',
      items: node.children.map((child) => nodeToRich(child, true, placeholders)),
    });
  }
  return rich;
}
