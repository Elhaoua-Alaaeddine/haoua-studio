import {
  type CourseObject,
  type Language,
  type Layer,
  type MotionPath,
  type PathEasing,
  resolveGeometry,
} from '@haoua/course-format';

/**
 * Motion paths (stage R, ADR 0022): lines and arcs from where an object is to where it goes.
 * The same functions place it in the player, on the editor's stage and at its playhead. Every
 * move starts from the object's own place; it stays at the end until it moves again.
 */

export interface Offset {
  dx: number;
  dy: number;
}

/**
 * True when the path runs mirrored: in Arabic, when the object's layout is mirrored (it has an
 * Arabic place of its own, across from its English one) and the path isn't set to keep its way.
 */
export function pathMirrored(object: CourseObject, path: MotionPath, language: Language): boolean {
  if (language !== 'ar' || !path.mirror) return false;
  const arabic = object.geometry.ar?.x;
  return arabic !== undefined && arabic !== object.geometry.base.x;
}

/** The path as it runs in this language: its end and bend, mirrored when it is. */
export function pathIn(
  object: CourseObject,
  path: MotionPath,
  language: Language,
): Pick<MotionPath, 'shape' | 'dx' | 'dy' | 'bend'> {
  const flip = pathMirrored(object, path, language);
  return {
    shape: path.shape,
    dx: flip ? -path.dx : path.dx,
    dy: path.dy,
    // Mirroring swaps left and right of the way it goes.
    bend: path.shape === 'arc' ? (flip ? -path.bend : path.bend) : 0,
  };
}

/**
 * The arc's control point: a quadratic curve through the middle of the line, moved `bend` to
 * the left of the way it goes. The curve passes `bend` from the line at its middle.
 */
export function controlPoint(shape: Pick<MotionPath, 'dx' | 'dy' | 'bend'>): Offset {
  const length = Math.hypot(shape.dx, shape.dy) || 1;
  // Left of the way, on a screen whose y grows downwards.
  const normal = { x: shape.dy / length, y: -shape.dx / length };
  return {
    dx: shape.dx / 2 + normal.x * shape.bend * 2,
    dy: shape.dy / 2 + normal.y * shape.bend * 2,
  };
}

/** Where along the path the object is at `amount` (0 to 1, already eased). */
export function pointOnPath(
  shape: Pick<MotionPath, 'shape' | 'dx' | 'dy' | 'bend'>,
  amount: number,
): Offset {
  if (shape.shape === 'line' || shape.bend === 0) {
    return { dx: shape.dx * amount, dy: shape.dy * amount };
  }
  const control = controlPoint(shape);
  const a = 2 * (1 - amount) * amount;
  const b = amount * amount;
  return { dx: a * control.dx + b * shape.dx, dy: a * control.dy + b * shape.dy };
}

export function easePath(easing: PathEasing, p: number): number {
  const t = Math.min(1, Math.max(0, p));
  switch (easing) {
    case 'none':
      return t;
    case 'in':
      return t * t;
    case 'out':
      return 1 - (1 - t) ** 2;
    case 'inOut':
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  }
}

/** The object's offset `elapsedMs` into a move along `path`; at the end once it is over. */
export function pathOffset(
  object: CourseObject,
  path: MotionPath,
  elapsedMs: number,
  language: Language,
  reducedMotion: boolean,
): Offset {
  const shape = pathIn(object, path, language);
  // With reduced motion, the object is simply at the end.
  if (reducedMotion || path.durationMs <= 0) return pointOnPath(shape, 1);
  return pointOnPath(shape, easePath(path.easing, elapsedMs / path.durationMs));
}

/** Points along the path for drawing it or animating it, from start to end. */
export function pathPoints(
  object: CourseObject,
  path: MotionPath,
  language: Language,
  steps = 24,
): Offset[] {
  const shape = pathIn(object, path, language);
  return Array.from({ length: steps + 1 }, (_, index) => pointOnPath(shape, index / steps));
}

/** Where the object's middle is in this language: where its paths start from. */
export function pathOrigin(object: CourseObject, language: Language): { x: number; y: number } {
  const rect = resolveGeometry(object.geometry, language);
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

export interface TimedMove {
  objectId: string;
  pathId: string;
  atMs: number;
}

/**
 * The moves a layer's triggers start at known times on its timeline: when the timeline starts
 * (at 0) and at its cue points. The timeline shows them, and the editor's playhead plays them;
 * moves on a click happen only when a learner clicks.
 */
export function timedMoves(layer: Layer): TimedMove[] {
  const cues = new Map((layer.cuePoints ?? []).map((cue) => [cue.id, cue.atMs]));
  return layer.triggers.flatMap((trigger) => {
    if (!trigger.enabled || trigger.conditions.length > 0) return [];
    const atMs =
      trigger.event.type === 'timelineStart'
        ? 0
        : trigger.event.type === 'cuePoint'
          ? cues.get(trigger.event.cuePointId)
          : undefined;
    if (atMs === undefined) return [];
    return trigger.actions.flatMap((action) =>
      action.type === 'movePath'
        ? [{ objectId: action.objectId, pathId: action.pathId, atMs }]
        : [],
    );
  });
}

/** Where the object has moved to at `t` on the timeline, from the last move started by then. */
export function movedAt(
  object: CourseObject,
  moves: readonly TimedMove[],
  t: number,
  language: Language,
  reducedMotion: boolean,
): Offset {
  let last: { path: MotionPath; atMs: number } | null = null;
  for (const move of moves) {
    if (move.objectId !== object.id || move.atMs > t) continue;
    const path = object.paths?.find((candidate) => candidate.id === move.pathId);
    if (path && (!last || move.atMs >= last.atMs)) last = { path, atMs: move.atMs };
  }
  return last
    ? pathOffset(object, last.path, t - last.atMs, language, reducedMotion)
    : { dx: 0, dy: 0 };
}
