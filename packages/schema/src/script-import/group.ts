import type { ScriptLine } from './lines';

/**
 * Heading-aware grouping (stage K, measured on our scripts): a cell's lines become groups
 * first, then points inside each group. A group is a block of paragraphs, a heading with what
 * follows it, or a bullet or numbered point with the paragraphs under it. Points under a
 * heading, and bullets under a numbered point, are that group's children. A paragraph after
 * a plain list (two or more items with nothing under them) ends the list, unless
 * `endPlainLists` is false: then it joins the last item, as when a writer forgot its bullet.
 */
export interface ScriptNode {
  kind: 'block' | 'heading' | 'bullet' | 'number';
  /** The first line is bold. */
  bold: boolean;
  lines: ScriptLine[];
  children: ScriptNode[];
}

/**
 * Lines that end a sentence are not headings, however short. Added languages (ADR 0053): Urdu's
 * full stop, the Devanagari and Bengali danda, and the Chinese and Japanese full stop end one too.
 */
const SENTENCE_END = /[.!۔।॥。！]["”»']?$/;
const STRONG_HEADING_MAX = 90;
const WEAK_HEADING_MAX = 60;
/** An Arabic point's explanation, written as a list item under a bold one. */
const BODY_AS_ITEM_MIN = 40;

export function groupLines(
  lines: readonly ScriptLine[],
  { endPlainLists = true }: { endPlainLists?: boolean } = {},
): ScriptNode[] {
  const top: ScriptNode[] = [];
  let heading: ScriptNode | null = null;
  let item: ScriptNode | null = null;
  let child: ScriptNode | null = null;
  /** List items in a row so far with nothing under them: a plain list, not points. */
  let plain = 0;
  const node = (kind: ScriptNode['kind'], line: ScriptLine): ScriptNode => ({
    kind,
    bold: line.bold,
    lines: [line],
    children: [],
  });

  lines.forEach((line, index) => {
    const next = lines[index + 1];
    if (line.list) {
      // A sentence written as a list item right after a bold point with nothing under it yet
      // is that point's explanation (Arabic writers do this).
      if (
        item?.bold &&
        item.lines.length === 1 &&
        item.children.length === 0 &&
        !line.bold &&
        line.text.length > BODY_AS_ITEM_MIN
      ) {
        item.lines.push(line);
        return;
      }
      plain = item && item.lines.length === 1 && item.children.length === 0 ? plain + 1 : 1;
      const point = node(line.list, line);
      if (line.list === 'bullet' && item?.kind === 'number') {
        item.children.push(point);
        child = point;
        return;
      }
      if (heading) heading.children.push(point);
      else top.push(point);
      item = point;
      child = null;
      return;
    }
    // A paragraph after a plain list (short items, nothing under any of them) ends the list
    // instead of joining its last item (stage AC: the dry run's "last bullet swallows").
    if (
      endPlainLists &&
      item &&
      !line.continued &&
      !item.bold &&
      item.lines.length === 1 &&
      item.children.length === 0 &&
      plain >= 2
    ) {
      heading = null;
      item = null;
      child = null;
    }
    const strong = line.styledHeading || (line.bold && line.text.length <= STRONG_HEADING_MAX);
    const weak =
      !line.bold && line.text.length <= WEAK_HEADING_MAX && !SENTENCE_END.test(line.text);
    // Inside a point, a short line is its sub-heading or first line, unless points follow it.
    const isHeading =
      next !== undefined &&
      (strong || (weak && (!item || (item.kind === 'bullet' && next.list !== null))));
    if (isHeading) {
      heading = node('heading', line);
      top.push(heading);
      item = null;
      child = null;
      return;
    }
    if (item) {
      (child ?? item).lines.push(line);
      return;
    }
    if (heading) {
      heading.lines.push(line);
      return;
    }
    const last = top[top.length - 1];
    if (last?.kind === 'block') last.lines.push(line);
    else top.push(node('block', line));
  });
  return top;
}

/** Every line of a node and its children, in order. */
export function nodeLines(node: ScriptNode): ScriptLine[] {
  return [...node.lines, ...node.children.flatMap(nodeLines)];
}
