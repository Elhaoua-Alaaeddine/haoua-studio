import type {
  Block,
  DirectionOverride,
  Inline,
  RichText,
  TextAlign,
  TextMarks,
  VariableFormat,
} from '@haoua/course-format';
import * as Y from 'yjs';

/**
 * Converts between the rich-text AST and a Y.XmlFragment. Node and mark names follow
 * TipTap, stored the way y-prosemirror stores them (text runs are Y.XmlText with mark
 * attributes; inline nodes are Y.XmlElements), so the editor can bind the same fragment.
 */

const NODE = {
  paragraph: 'paragraph',
  bulletList: 'bulletList',
  orderedList: 'orderedList',
  listItem: 'listItem',
  hardBreak: 'hardBreak',
  variable: 'variable',
} as const;

const ALIGNMENTS: readonly TextAlign[] = ['start', 'center', 'end', 'justify'];
const DIRECTIONS: readonly DirectionOverride[] = ['auto', 'ltr', 'rtl'];
const FORMATS: readonly VariableFormat[] = ['number', 'percent'];

type DeltaInsert = { insert: string; attributes?: Record<string, unknown> };

export function writeRichText(fragment: Y.XmlFragment, rich: RichText): void {
  fragment.delete(0, fragment.length);
  fragment.insert(0, rich.map(blockToY));
}

export function readRichText(fragment: Y.XmlFragment | undefined): RichText {
  if (!fragment) return [];
  return fragment
    .toArray()
    .flatMap((node) => (node instanceof Y.XmlElement ? blockFromY(node) : []));
}

// AST to Yjs ----------------------------------------------------------------------------------

function blockToY(block: Block): Y.XmlElement {
  if (block.type === 'paragraph') {
    const paragraph = new Y.XmlElement(NODE.paragraph);
    if (block.align) paragraph.setAttribute('textAlign', block.align);
    if (block.dir) paragraph.setAttribute('dir', block.dir);
    paragraph.insert(0, inlinesToY(block.content));
    return paragraph;
  }
  const list = new Y.XmlElement(block.type);
  list.insert(
    0,
    block.items.map((item) => {
      const listItem = new Y.XmlElement(NODE.listItem);
      listItem.insert(0, item.map(blockToY));
      return listItem;
    }),
  );
  return list;
}

function inlinesToY(inlines: Inline[]): Array<Y.XmlText | Y.XmlElement> {
  const nodes: Array<Y.XmlText | Y.XmlElement> = [];
  let delta: DeltaInsert[] = [];
  const flushText = () => {
    if (delta.length === 0) return;
    const text = new Y.XmlText();
    text.applyDelta(delta);
    nodes.push(text);
    delta = [];
  };
  for (const inline of inlines) {
    if (inline.type === 'text') {
      if (inline.text === '') continue;
      const attributes = marksToAttributes(inline.marks);
      delta.push(attributes ? { insert: inline.text, attributes } : { insert: inline.text });
      continue;
    }
    flushText();
    if (inline.type === 'lineBreak') {
      nodes.push(new Y.XmlElement(NODE.hardBreak));
    } else {
      const variable = new Y.XmlElement(NODE.variable);
      variable.setAttribute('variableId', inline.variableId);
      if (inline.format) variable.setAttribute('format', inline.format);
      nodes.push(variable);
    }
  }
  flushText();
  return nodes;
}

function marksToAttributes(marks: TextMarks | undefined): Record<string, unknown> | undefined {
  if (!marks) return undefined;
  const attributes: Record<string, unknown> = {};
  if (marks.bold) attributes.bold = {};
  if (marks.italic) attributes.italic = {};
  if (marks.underline) attributes.underline = {};
  if (marks.link) attributes.link = { href: marks.link.href };
  if (marks.color !== undefined || marks.size !== undefined || marks.font !== undefined) {
    attributes.textStyle = {
      color: marks.color ?? null,
      fontSize: marks.size !== undefined ? `${marks.size}px` : null,
      fontFamily: marks.font ?? null,
    };
  }
  return Object.keys(attributes).length > 0 ? attributes : undefined;
}

// Yjs to AST ----------------------------------------------------------------------------------

function blockFromY(element: Y.XmlElement): Block[] {
  switch (element.nodeName) {
    case NODE.paragraph: {
      const align = element.getAttribute('textAlign') as unknown;
      const dir = element.getAttribute('dir') as unknown;
      return [
        {
          type: 'paragraph',
          ...(ALIGNMENTS.includes(align as TextAlign) ? { align: align as TextAlign } : {}),
          ...(DIRECTIONS.includes(dir as DirectionOverride)
            ? { dir: dir as DirectionOverride }
            : {}),
          content: inlinesFromY(element),
        },
      ];
    }
    case NODE.bulletList:
    case NODE.orderedList:
      return [
        {
          type: element.nodeName,
          items: element
            .toArray()
            .filter(
              (child): child is Y.XmlElement =>
                child instanceof Y.XmlElement && child.nodeName === NODE.listItem,
            )
            .map((item) =>
              item
                .toArray()
                .flatMap((child) => (child instanceof Y.XmlElement ? blockFromY(child) : [])),
            ),
        },
      ];
    default:
      // Unknown blocks (from a newer editor) are skipped rather than breaking the export.
      return [];
  }
}

function inlinesFromY(element: Y.XmlElement): Inline[] {
  const inlines: Inline[] = [];
  for (const child of element.toArray()) {
    if (child instanceof Y.XmlText) {
      for (const op of child.toDelta() as Array<{ insert: unknown; attributes?: object }>) {
        if (typeof op.insert !== 'string' || op.insert === '') continue;
        const marks = attributesToMarks(op.attributes);
        appendRun(
          inlines,
          marks ? { type: 'text', text: op.insert, marks } : { type: 'text', text: op.insert },
        );
      }
    } else if (child instanceof Y.XmlElement) {
      if (child.nodeName === NODE.hardBreak) inlines.push({ type: 'lineBreak' });
      if (child.nodeName === NODE.variable) {
        const variableId = child.getAttribute('variableId') as unknown;
        const format = child.getAttribute('format') as unknown;
        if (typeof variableId === 'string') {
          inlines.push(
            FORMATS.includes(format as VariableFormat)
              ? { type: 'variable', variableId, format: format as VariableFormat }
              : { type: 'variable', variableId },
          );
        }
      }
    }
  }
  return inlines;
}

/** Joins a run onto the previous one when their marks match, so output is canonical. */
function appendRun(inlines: Inline[], run: Extract<Inline, { type: 'text' }>): void {
  const previous = inlines.at(-1);
  if (previous?.type === 'text' && sameMarks(previous.marks, run.marks)) {
    previous.text += run.text;
  } else {
    inlines.push(run);
  }
}

function sameMarks(a: TextMarks | undefined, b: TextMarks | undefined): boolean {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

function attributesToMarks(attributes: object | undefined): TextMarks | undefined {
  if (!attributes) return undefined;
  const values = attributes as Record<string, unknown>;
  const marks: TextMarks = {};
  if (values.bold) marks.bold = true;
  if (values.italic) marks.italic = true;
  if (values.underline) marks.underline = true;
  const link = values.link as { href?: unknown } | undefined;
  if (link && typeof link.href === 'string') marks.link = { href: link.href };
  const style = values.textStyle;
  if (style && typeof style === 'object') {
    const { color, fontSize, fontFamily } = style as Record<string, unknown>;
    if (typeof color === 'string' && color !== '') marks.color = color;
    const size = typeof fontSize === 'string' ? Number.parseFloat(fontSize) : Number.NaN;
    if (Number.isFinite(size)) marks.size = size;
    if (typeof fontFamily === 'string' && fontFamily !== '') marks.font = fontFamily;
  }
  return Object.keys(marks).length > 0 ? marks : undefined;
}
