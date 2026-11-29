import {
  type Block,
  followableHref,
  type Inline,
  type Paragraph,
  type RichText,
  type TextMarks,
} from '@haoua/course-format';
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

/**
 * Bold, italic, underline and links to web pages and email travel; colours and highlights in a
 * script are notes to the builder.
 */
function inlines(runs: readonly WordRun[], placeholders: Placeholders): Inline[] {
  const out: Inline[] = [];
  for (const run of runs) {
    const marks: TextMarks = {};
    if (run.bold) marks.bold = true;
    if (run.italic) marks.italic = true;
    if (run.underline) marks.underline = true;
    const href = run.link ? followableHref(run.link) : null;
    if (href) marks.link = { href };
    const text = (piece: string) => {
      if (!piece) return;
      // A run whose formatting matches the one before it (a dropped link, say) joins it.
      const last = out[out.length - 1];
      if (last?.type === 'text' && JSON.stringify(last.marks ?? {}) === JSON.stringify(marks)) {
        out[out.length - 1] = { ...last, text: last.text + piece };
        return;
      }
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
