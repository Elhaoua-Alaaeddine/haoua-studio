/**
 * Align and distribute (Phase 5, ADR 0041). Directions are logical: "start" is the left edge in
 * English and the right edge in Arabic, as everywhere else in Haoua. Two or more objects align
 * to their own bounds; one aligns to the slide.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Alignment = 'start' | 'center' | 'end' | 'top' | 'middle' | 'bottom';
export type Distribution = 'across' | 'down';

function bounds(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/** The new x or y of each box that moves, rounded to whole pixels. */
export function alignBoxes(
  boxes: ReadonlyMap<string, Box>,
  how: Alignment,
  stage: { width: number; height: number },
  rightToLeft: boolean,
): Map<string, { x?: number; y?: number }> {
  const list = [...boxes.values()];
  if (list.length === 0) return new Map();
  const frame = list.length > 1 ? bounds(list) : { x: 0, y: 0, ...stage };
  const left = how === (rightToLeft ? 'end' : 'start');
  const right = how === (rightToLeft ? 'start' : 'end');
  const out = new Map<string, { x?: number; y?: number }>();
  for (const [id, box] of boxes) {
    let next: { x?: number; y?: number } = {};
    if (left) next = { x: frame.x };
    else if (right) next = { x: frame.x + frame.width - box.width };
    else if (how === 'center') next = { x: frame.x + (frame.width - box.width) / 2 };
    else if (how === 'top') next = { y: frame.y };
    else if (how === 'bottom') next = { y: frame.y + frame.height - box.height };
    else if (how === 'middle') next = { y: frame.y + (frame.height - box.height) / 2 };
    const rounded = Object.fromEntries(
      Object.entries(next).map(([key, value]) => [key, Math.round(value)]),
    ) as { x?: number; y?: number };
    const moved =
      (rounded.x !== undefined && rounded.x !== Math.round(box.x)) ||
      (rounded.y !== undefined && rounded.y !== Math.round(box.y));
    if (moved) out.set(id, rounded);
  }
  return out;
}

/**
 * Three or more boxes with even gaps between them, across or down: the first and last stay,
 * the others move. Returns the new x or y of each box that moves.
 */
export function distributeBoxes(
  boxes: ReadonlyMap<string, Box>,
  how: Distribution,
): Map<string, { x?: number; y?: number }> {
  const out = new Map<string, { x?: number; y?: number }>();
  if (boxes.size < 3) return out;
  const key = how === 'across' ? 'x' : 'y';
  const size = how === 'across' ? 'width' : 'height';
  const sorted = [...boxes].sort(([, a], [, b]) => a[key] - b[key]);
  const first = sorted[0]?.[1];
  const last = sorted[sorted.length - 1]?.[1];
  if (!first || !last) return out;
  const span = last[key] + last[size] - first[key];
  const total = sorted.reduce((sum, [, box]) => sum + box[size], 0);
  const gap = (span - total) / (sorted.length - 1);
  let at = first[key];
  for (const [id, box] of sorted) {
    const value = Math.round(at);
    if (value !== Math.round(box[key])) out.set(id, { [key]: value });
    at += box[size] + gap;
  }
  return out;
}
