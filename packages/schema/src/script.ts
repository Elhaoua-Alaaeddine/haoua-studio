import { LANGUAGES, type Language, type RichText } from '@haoua/course-format';
import * as Y from 'yjs';
import type { Migration } from './migrations';
import { readRichText } from './rich-text';
import { getNumber, getString, type YEntity } from './roots';
import { variantRich } from './variant-values';

/**
 * A slide's script (stage K): what the narrator says and the source of the slide's text, as
 * ordered segments, each in both languages. It isn't on-screen text: what learners read is
 * chosen from it.
 *
 * - `text`: a block of paragraphs, or a heading with the paragraphs under it.
 * - `point`: a bullet or numbered point with the paragraphs under it.
 * - `question`, `choice`: a quiz question and its answers.
 * - `option`, `outcome`: a scenario's choices and what each leads to.
 * - Stage AD, roles the author marks in the Script tab for Make a question: `rightChoice` (a
 *   right answer), `target` (a place or match), `answer` (a typed answer, or a number), and
 *   `feedbackCorrect` and `feedbackIncorrect`. Older apps read them as `text`.
 */
export const SEGMENT_KINDS = [
  'text',
  'point',
  'question',
  'choice',
  'option',
  'outcome',
  'rightChoice',
  'target',
  'answer',
  'feedbackCorrect',
  'feedbackIncorrect',
] as const;

export type SegmentKind = (typeof SEGMENT_KINDS)[number];

/** Stage AD: the roles the Script tab's menu offers, in its order. */
export const SEGMENT_ROLES = [
  'text',
  'question',
  'choice',
  'rightChoice',
  'target',
  'answer',
  'feedbackCorrect',
  'feedbackIncorrect',
] as const satisfies readonly SegmentKind[];

export interface Segment {
  id: string;
  slideId: string;
  /** `S04_03`: made once and never renumbered automatically, so recordings keep their names. */
  code: string;
  kind: SegmentKind;
  /** 1 for a point under a heading or a numbered point; 0 otherwise. */
  level: number;
  /**
   * False when the two languages couldn't be split the same way: the segment then holds the
   * slide's whole script in each language until the author pairs it.
   */
  paired: boolean;
  text: Record<Language, RichText>;
  /**
   * The layer the segment is heard on (stage N, user, 2 Nov): its recording plays on that
   * layer's timeline when the layer opens. Null for the slide itself (its base layer).
   */
  layerId: string | null;
  /**
   * Stage AD: the part was in a recording list sent to the studio, which named its files by its
   * code. Its code is fixed from then on.
   */
  listed: boolean;
}

export interface SegmentInit {
  kind?: SegmentKind;
  level?: number;
  code?: string;
  paired?: boolean;
  text?: Partial<Record<Language, RichText>>;
}

/** Letters, digits and `_`, `-`: safe in a file name on every system. */
const SEGMENT_CODE = /^[A-Za-z0-9_-]{1,32}$/;

export function isSegmentCode(code: string): boolean {
  return SEGMENT_CODE.test(code);
}

/** `S04`, from a slide's position (1-based) when its first segment is made. */
export function slideCodePrefix(position: number): string {
  return `S${String(position).padStart(2, '0')}`;
}

/**
 * The next free code for a slide whose segments use `prefix`: one more than the highest
 * number under that prefix, skipping codes used anywhere in the course.
 */
export function nextSegmentCode(prefix: string, used: Iterable<string>): string {
  const taken = new Set(used);
  let highest = 0;
  for (const code of taken) {
    const match = code.match(/^(.*)_(\d+)$/);
    if (match && match[1] === prefix) highest = Math.max(highest, Number(match[2]));
  }
  for (let n = highest + 1; ; n++) {
    const code = `${prefix}_${String(n).padStart(2, '0')}`;
    if (!taken.has(code)) return code;
  }
}

/** The prefix a slide's segments already use (`S04` from `S04_03`), if any. */
export function codePrefix(code: string): string | undefined {
  return code.match(/^(.*)_\d+$/)?.[1];
}

export function readSegment(entity: YEntity): Segment {
  const text = entity.get('text');
  const kind = getString(entity, 'kind');
  return {
    id: getString(entity, 'id'),
    slideId: getString(entity, 'slideId'),
    code: getString(entity, 'code'),
    kind: (SEGMENT_KINDS as readonly string[]).includes(kind) ? (kind as SegmentKind) : 'text',
    level: getNumber(entity, 'level', 0),
    paired: entity.get('paired') !== false,
    layerId: getString(entity, 'layerId') || null,
    listed: entity.get('listed') === true,
    text: {
      ...(Object.fromEntries(
        LANGUAGES.map((language) => [
          language,
          readRichText(text instanceof Y.Map ? (text.get(language) as Y.XmlFragment) : undefined),
        ]),
      ) as Record<Language, RichText>),
      // Dialects (ADR 0053): a variant's own script, where it has one.
      ...variantRich(text instanceof Y.Map ? text : undefined),
    },
  };
}

/**
 * Schema 3: courses may have scripts. They live in two new top-level types (`segments` and
 * `segmentOrder`), so nothing in older courses changes and two devices can't collide; the
 * version marks that older apps must not edit a course that has them.
 */
export const SCRIPTS_MIGRATION: Migration = {
  to: 3,
  description: 'Slides can have a script',
  migrate() {},
};
