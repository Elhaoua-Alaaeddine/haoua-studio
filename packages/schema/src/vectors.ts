import {
  type IconGlyph,
  type IllustrationPart,
  isSafeVectorValue,
  type Motion,
  type MotionPreset,
  VECTOR_TAGS,
  type VectorDrawing,
  type VectorNode,
  type VectorTag,
} from '@haoua/course-format';
import type { Migration } from './migrations';

/**
 * Icons and illustrations (stage M, ADR 0019). Both are vector drawings kept as plain data:
 * an icon is one glyph from the icon library (Phosphor, MIT) in one colour, an illustration is
 * a drawing from the illustration library with named parts that move on their own.
 */
export const VECTORS_MIGRATION: Migration = {
  to: 6,
  description: 'Icons and illustrations',
  // New object types only: nothing older changes. The version keeps older apps, which would
  // drop these objects on export, from editing a course that has them.
  migrate() {},
};

/** The icon presets, in the order the editor offers them. */
export const ICON_MOTIONS: readonly MotionPreset[] = ['sway', 'pulse', 'float', 'drawOn', 'swap'];

/**
 * An illustration part's presets: a part can't swap, but it can spin (a gear, a fan) and blink
 * (an eyelid).
 */
export const PART_MOTIONS: readonly MotionPreset[] = [
  'sway',
  'pulse',
  'float',
  'spin',
  'blink',
  'drawOn',
];

/** Draw-on and swap happen once; the others repeat while the object shows. */
export function loopsByDefault(preset: MotionPreset): boolean {
  return preset !== 'drawOn' && preset !== 'swap';
}

/** A preset's motion with its usual timing. */
export function defaultMotion(preset: MotionPreset): Motion {
  const durationMs = {
    sway: 2000,
    pulse: 1600,
    float: 3000,
    drawOn: 1500,
    swap: 600,
    spin: 4000,
    blink: 4000,
  };
  return { preset, durationMs: durationMs[preset], delayMs: 0, loop: loopsByDefault(preset) };
}

const PRESETS: readonly MotionPreset[] = [...ICON_MOTIONS, 'spin', 'blink'];

/** A stored motion, or null when it's missing or damaged. */
export function readMotion(value: unknown): Motion | null {
  if (!value || typeof value !== 'object') return null;
  const { preset, durationMs, delayMs, loop } = value as Record<string, unknown>;
  if (!PRESETS.includes(preset as MotionPreset)) return null;
  const ms = (v: unknown, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
  const usual = defaultMotion(preset as MotionPreset);
  return {
    preset: preset as MotionPreset,
    durationMs: Math.max(100, ms(durationMs, usual.durationMs)),
    delayMs: ms(delayMs, 0),
    // Draw-on and swap never repeat.
    loop: loopsByDefault(preset as MotionPreset) && loop !== false,
  };
}

/**
 * A stored drawing with only the shapes and attributes a drawing may have (`VECTOR_TAGS`,
 * `VECTOR_ATTRIBUTES`), or null when it isn't one.
 */
export function readDrawing(value: unknown): VectorDrawing | null {
  if (!value || typeof value !== 'object') return null;
  const { viewBox, nodes } = value as Record<string, unknown>;
  const box = Array.isArray(viewBox) ? viewBox.map(Number) : [];
  const [, , width = 0, height = 0] = box;
  if (box.length !== 4 || !box.every(Number.isFinite) || width <= 0 || height <= 0) return null;
  if (!Array.isArray(nodes)) return null;
  return {
    viewBox: box as VectorDrawing['viewBox'],
    nodes: nodes.flatMap((node) => readNode(node, 0)),
  };
}

/** Deeper than this is not a drawing anyone made. */
const MAX_DEPTH = 32;

function readNode(value: unknown, depth: number): VectorNode[] {
  if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return [];
  const { tag, attrs, part, children } = value as Record<string, unknown>;
  if (!VECTOR_TAGS.includes(tag as VectorTag)) return [];
  const safe = Object.fromEntries(
    Object.entries(attrs && typeof attrs === 'object' ? attrs : {}).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && isSafeVectorValue(entry[0], entry[1]),
    ),
  );
  return [
    {
      tag: tag as VectorTag,
      attrs: safe,
      ...(typeof part === 'string' && part ? { part } : {}),
      ...(tag === 'g' && Array.isArray(children)
        ? { children: children.flatMap((child) => readNode(child, depth + 1)) }
        : {}),
    },
  ];
}

export function readGlyph(value: unknown): IconGlyph | null {
  if (!value || typeof value !== 'object') return null;
  const { name, weight, drawing } = value as Record<string, unknown>;
  const read = readDrawing(drawing);
  if (typeof name !== 'string' || !read) return null;
  return { name, weight: weight === 'fill' ? 'fill' : 'regular', drawing: read };
}

export function readParts(value: unknown): IllustrationPart[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): IllustrationPart[] => {
    if (!item || typeof item !== 'object') return [];
    const { name, pivot, motion } = item as Record<string, unknown>;
    if (typeof name !== 'string') return [];
    const [x, y, ...rest] = Array.isArray(pivot) ? pivot.map(Number) : [];
    return [
      {
        name,
        pivot:
          x !== undefined && y !== undefined && !rest.length && Number.isFinite(x + y)
            ? [x, y]
            : null,
        motion: readMotion(motion),
      },
    ];
  });
}
