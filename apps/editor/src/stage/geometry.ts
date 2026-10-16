import type { Rect } from '@haoua/course-format';

/** Stage geometry for selecting, moving, resizing and snapping. Stage pixels throughout. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Smallest an object can be resized to, so it never disappears under the cursor. */
export const MIN_SIZE = 8;

/** True when `point` is inside the box, rotation included. */
export function contains(rect: Rect, point: Point): boolean {
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const angle = (-rect.rotation * Math.PI) / 180;
  // Turn the point back by the object's rotation, around the object's centre.
  const dx = point.x - cx;
  const dy = point.y - cy;
  const x = cx + dx * Math.cos(angle) - dy * Math.sin(angle);
  const y = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/** The topmost of `items` (back to front) under `point`, or null. */
export function hitTest<T extends { rect: Rect }>(items: T[], point: Point): T | null {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item && contains(item.rect, point)) return item;
  }
  return null;
}

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** The box two corners span, whichever way the author dragged. */
export function boxFrom(a: Point, b: Point): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** The smallest box around all `boxes`. */
export function bounds(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Resizing --------------------------------------------------------------------------------------

/** Which edges a resize handle moves: n, ne, e, se, s, sw, w, nw. */
export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * The box after dragging `handle` by (dx, dy). With `keepRatio`, corner handles keep the
 * width-to-height ratio. Sizes never go below MIN_SIZE; the opposite edge stays put.
 */
export function resize(box: Box, handle: Handle, dx: number, dy: number, keepRatio: boolean): Box {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.width;
  let bottom = box.y + box.height;
  if (handle.includes('w')) left = Math.min(left + dx, right - MIN_SIZE);
  if (handle.includes('e')) right = Math.max(right + dx, left + MIN_SIZE);
  if (handle.includes('n')) top = Math.min(top + dy, bottom - MIN_SIZE);
  if (handle.includes('s')) bottom = Math.max(bottom + dy, top + MIN_SIZE);

  if (keepRatio && handle.length === 2 && box.height > 0) {
    const ratio = box.width / box.height;
    const width = right - left;
    const height = bottom - top;
    // Follow whichever side changed more, and size the other to match.
    if (Math.abs(width - box.width) / box.width >= Math.abs(height - box.height) / box.height) {
      const fitted = width / ratio;
      if (handle.includes('n')) top = bottom - fitted;
      else bottom = top + fitted;
    } else {
      const fitted = height * ratio;
      if (handle.includes('w')) left = right - fitted;
      else right = left + fitted;
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Snapping --------------------------------------------------------------------------------------

export interface Guide {
  axis: 'x' | 'y';
  /** Stage coordinate of the line. */
  at: number;
}

export interface Snap {
  dx: number;
  dy: number;
  guides: Guide[];
}

/** Lines worth snapping to: the stage's edges and centre, and every other object's. */
export function snapLines(stage: Box, others: Box[]): { x: number[]; y: number[] } {
  const all = [stage, ...others];
  return {
    x: all.flatMap((b) => [b.x, b.x + b.width / 2, b.x + b.width]),
    y: all.flatMap((b) => [b.y, b.y + b.height / 2, b.y + b.height]),
  };
}

/**
 * How far to nudge a moving box so one of its edges or its centre lands on a nearby line,
 * within `threshold` stage pixels, on each axis separately. Returns the lines used.
 */
export function snapMove(box: Box, lines: { x: number[]; y: number[] }, threshold: number): Snap {
  const along = (starts: number[], candidates: number[]) => {
    let best: { offset: number; at: number } | null = null;
    for (const value of starts) {
      for (const line of candidates) {
        const offset = line - value;
        if (Math.abs(offset) <= threshold && (!best || Math.abs(offset) < Math.abs(best.offset))) {
          best = { offset, at: line };
        }
      }
    }
    return best;
  };
  const x = along([box.x, box.x + box.width / 2, box.x + box.width], lines.x);
  const y = along([box.y, box.y + box.height / 2, box.y + box.height], lines.y);
  return {
    dx: x?.offset ?? 0,
    dy: y?.offset ?? 0,
    guides: [
      ...(x ? [{ axis: 'x' as const, at: x.at }] : []),
      ...(y ? [{ axis: 'y' as const, at: y.at }] : []),
    ],
  };
}

/** Snaps the edges a resize handle moves, leaving the others alone. */
export function snapResize(
  box: Box,
  handle: Handle,
  lines: { x: number[]; y: number[] },
  threshold: number,
): { box: Box; guides: Guide[] } {
  const nearest = (value: number, candidates: number[]) => {
    let best: number | null = null;
    for (const line of candidates) {
      if (
        Math.abs(line - value) <= threshold &&
        (best === null || Math.abs(line - value) < Math.abs(best - value))
      ) {
        best = line;
      }
    }
    return best;
  };
  let left = box.x;
  let top = box.y;
  let right = box.x + box.width;
  let bottom = box.y + box.height;
  const guides: Guide[] = [];
  const edge = (value: number, axis: 'x' | 'y', set: (v: number) => void) => {
    const line = nearest(value, lines[axis]);
    if (line !== null) {
      set(line);
      guides.push({ axis, at: line });
    }
  };
  if (handle.includes('w')) edge(left, 'x', (v) => (left = Math.min(v, right - MIN_SIZE)));
  if (handle.includes('e')) edge(right, 'x', (v) => (right = Math.max(v, left + MIN_SIZE)));
  if (handle.includes('n')) edge(top, 'y', (v) => (top = Math.min(v, bottom - MIN_SIZE)));
  if (handle.includes('s')) edge(bottom, 'y', (v) => (bottom = Math.max(v, top + MIN_SIZE)));
  return { box: { x: left, y: top, width: right - left, height: bottom - top }, guides };
}

// Zoom ------------------------------------------------------------------------------------------

export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** The next zoom step in or out from `scale`. */
export function stepZoom(scale: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((step) => step > scale + 0.001) ?? scale;
  return [...ZOOM_STEPS].reverse().find((step) => step < scale - 0.001) ?? scale;
}

/** Whole stage pixels: positions are stored rounded, so nothing drifts by fractions. */
export function rounded(box: Box): Box {
  return {
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
}
