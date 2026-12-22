import type { Block, Inline, Language, RichText } from '@haoua/course-format';
import type { SegmentKind } from '../script';
import { groupLines, nodeLines, type ScriptNode } from './group';
import type { ScriptLine } from './lines';
import { linesToRich, nodeToRich, type Placeholders } from './rich';

/** A segment as the import makes it; its code comes when it is added to the course. */
export interface SegmentDraft {
  kind: SegmentKind;
  level: number;
  paired: boolean;
  text: Record<Language, RichText>;
}

/**
 * - `full`: every group and every point under it paired.
 * - `groups`: the groups paired; the points under at least one couldn't, so they stay with it.
 * - `none`: the groups didn't pair; the slide is one unpaired segment until the author pairs it.
 */
export type Pairing = 'full' | 'groups' | 'none';

const KIND: Record<ScriptNode['kind'], SegmentKind> = {
  block: 'text',
  heading: 'text',
  bullet: 'point',
  number: 'point',
};

/**
 * Pairs a slide's English and Arabic lines into segments by heading-aware grouping. Rows are
 * paired by order, never by guessing: when the two languages don't split the same way, the
 * slide's whole script stays one segment per language and is listed for the pairing view.
 */
export function pairLines(
  en: readonly ScriptLine[],
  ar: readonly ScriptLine[],
  placeholders: Placeholders,
): { segments: SegmentDraft[]; pairing: Pairing } {
  const [left, right] = bestGrouping(en, ar);
  if (left.length !== right.length || left.length === 0) {
    const whole = (lines: readonly ScriptLine[]) => linesToRich(lines, placeholders);
    return {
      segments: [{ kind: 'text', level: 0, paired: false, text: { en: whole(en), ar: whole(ar) } }],
      pairing: 'none',
    };
  }
  let pairing: Pairing = 'full';
  const segments: SegmentDraft[] = [];
  left.forEach((group, index) => {
    const other = right[index] as ScriptNode;
    const together = group.children.length !== other.children.length;
    if (together) pairing = 'groups';
    segments.push({
      kind: KIND[group.kind],
      level: 0,
      paired: true,
      text: {
        en: boldLead(nodeToRich(group, together, placeholders)),
        ar: boldLead(nodeToRich(other, together, placeholders)),
      },
    });
    if (together) return;
    group.children.forEach((child, at) => {
      const match = other.children[at] as ScriptNode;
      segments.push({
        kind: 'point',
        level: 1,
        paired: true,
        text: {
          en: boldLead(linesToRich(nodeLines(child), placeholders)),
          ar: boldLead(linesToRich(nodeLines(match), placeholders)),
        },
      });
    });
  });
  return { segments, pairing };
}

/**
 * How well two groupings pair: 2 when every group and point under it pairs, 1 when the groups
 * do, 0 when they don't.
 */
function fit(left: readonly ScriptNode[], right: readonly ScriptNode[]): number {
  if (left.length !== right.length || left.length === 0) return 0;
  return left.every((group, index) => group.children.length === right[index]?.children.length)
    ? 2
    : 1;
}

/**
 * Whether a paragraph after a plain list ends it or belongs to its last item can't be told
 * from one language (a writer may forget a bullet), so the two readings are tried in both
 * languages and the one that pairs best is kept, ending lists when it's a tie.
 */
function bestGrouping(
  en: readonly ScriptLine[],
  ar: readonly ScriptLine[],
): [ScriptNode[], ScriptNode[]] {
  const ways = [true, false].map((endPlainLists) => ({
    en: groupLines(en, { endPlainLists }),
    ar: groupLines(ar, { endPlainLists }),
  }));
  const [ending, joining] = ways as [(typeof ways)[0], (typeof ways)[0]];
  const tries: Array<[ScriptNode[], ScriptNode[]]> = [
    [ending.en, ending.ar],
    [joining.en, joining.ar],
    [ending.en, joining.ar],
    [joining.en, ending.ar],
  ];
  let best = tries[0] as [ScriptNode[], ScriptNode[]];
  let score = fit(...best);
  for (const pair of tries.slice(1)) {
    const value = fit(...pair);
    if (value > score) {
      best = pair;
      score = value;
    }
  }
  return best;
}

/** A heading's shape: short, and not a sentence or a clause. */
const LEAD_MAX = 70;
const NOT_A_HEADING_END = /[.!?؟:،,;…۔।॥。！？，]["”»']?$/;

function inlineText(inlines: readonly Inline[]): string {
  return inlines.map((inline) => (inline.type === 'text' ? inline.text : '')).join('');
}

/**
 * A point written as a heading over its explanation ("Strong passwords⏎Use at least twelve characters.")
 * gets its heading in bold (stage AC: the dry run's English came in with none). The heading is
 * the first line, up to a line break or the paragraph's end, when more text follows it.
 */
export function boldLead(rich: RichText): RichText {
  const [first, ...rest] = rich;
  if (first?.type !== 'paragraph') return rich;
  const breakAt = first.content.findIndex((inline) => inline.type === 'lineBreak');
  const lead = breakAt === -1 ? first.content : first.content.slice(0, breakAt);
  const after = breakAt === -1 ? [] : first.content.slice(breakAt + 1);
  const more = inlineText(after).trim() !== '' || rest.length > 0;
  const text = inlineText(lead).trim();
  if (!more || !text || text.length > LEAD_MAX || NOT_A_HEADING_END.test(text)) return rich;
  if (lead.some((inline) => inline.type === 'variable')) return rich;
  const bold = lead.map(
    (inline): Inline =>
      inline.type === 'text' ? { ...inline, marks: { ...inline.marks, bold: true } } : inline,
  );
  const paragraph: Block = {
    ...first,
    content: breakAt === -1 ? bold : [...bold, ...first.content.slice(breakAt)],
  };
  return [paragraph, ...rest];
}
