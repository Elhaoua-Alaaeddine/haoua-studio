import type { Language, RichText } from '@haoua/course-format';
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
  const left = groupLines(en);
  const right = groupLines(ar);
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
        en: nodeToRich(group, together, placeholders),
        ar: nodeToRich(other, together, placeholders),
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
          en: linesToRich(nodeLines(child), placeholders),
          ar: linesToRich(nodeLines(match), placeholders),
        },
      });
    });
  });
  return { segments, pairing };
}
