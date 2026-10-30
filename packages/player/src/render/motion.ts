import type { CourseObject, Motion } from '@haoua/course-format';

/**
 * Motion while an icon or an illustration's part shows (stage M, ADR 0019), worked out as a
 * pose at a time since the object appeared, like entrances and exits (ADR 0018): the player
 * hands sampled poses to the Web Animations API, the editor's playhead applies the pose at its
 * time. Under `prefers-reduced-motion` nothing moves: a draw-on shows drawn and a swap changes
 * at once, halfway through its time.
 */
export interface MotionPose {
  /** Degrees, around the pivot. */
  rotate: number;
  scale: number;
  /** Extra vertical scale: a blink closes towards 0. */
  squash: number;
  /** In the drawing's units; up is negative. */
  dy: number;
  /** How much of a draw-on is done, 0 to 1. */
  draw: number;
  /** How far a swap has gone, 0 (the icon) to 1 (the one it turns into). */
  swap: number;
}

export const MOTION_REST: MotionPose = { rotate: 0, scale: 1, squash: 1, dy: 0, draw: 1, swap: 0 };

/** How far a sway rocks each way, in degrees. */
const SWAY_DEGREES = 10;
/** How much a pulse grows. */
const PULSE_GROWTH = 0.12;
/** How high a float rises, as a share of the drawing's height. */
const FLOAT_SHARE = 0.06;
/** A blink closes and opens in the last tenth of its cycle. */
const BLINK_SHARE = 0.1;
/** How much a swap shrinks halfway, as the icons cross. */
const SWAP_DIP = 0.25;

const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/** The pose `elapsedMs` after the object appeared; `height` is the drawing's height. */
export function motionPoseAt(
  motion: Motion,
  elapsedMs: number,
  height: number,
  reducedMotion: boolean,
): MotionPose {
  const t = elapsedMs - motion.delayMs;
  const { preset, durationMs } = motion;
  if (reducedMotion) {
    if (preset === 'swap') return { ...MOTION_REST, swap: t >= durationMs / 2 ? 1 : 0 };
    return MOTION_REST;
  }
  if (t < 0) {
    // Waiting: a draw-on isn't drawn yet.
    return preset === 'drawOn' ? { ...MOTION_REST, draw: 0 } : MOTION_REST;
  }
  const done = !motion.loop && t >= durationMs;
  const p = motion.loop ? (t % durationMs) / durationMs : Math.min(1, t / durationMs);
  return cyclePose(motion, done ? 1 : p, height);
}

/** The pose `p` (0 to 1) of the way through one cycle. */
function cyclePose(motion: Motion, p: number, height: number): MotionPose {
  switch (motion.preset) {
    case 'sway':
      return { ...MOTION_REST, rotate: SWAY_DEGREES * Math.sin(2 * Math.PI * p) };
    case 'pulse':
      return { ...MOTION_REST, scale: 1 + PULSE_GROWTH * Math.sin(Math.PI * p) };
    case 'float':
      return { ...MOTION_REST, dy: (-FLOAT_SHARE * height * (1 - Math.cos(2 * Math.PI * p))) / 2 };
    case 'blink': {
      const closing = (p - (1 - BLINK_SHARE)) / BLINK_SHARE;
      return closing > 0
        ? { ...MOTION_REST, squash: 1 - 0.9 * Math.sin(Math.PI * closing) }
        : MOTION_REST;
    }
    case 'spin':
      return { ...MOTION_REST, rotate: 360 * p };
    case 'drawOn':
      return { ...MOTION_REST, draw: easeInOut(p) };
    case 'swap': {
      const swap = easeInOut(p);
      return { ...MOTION_REST, swap, scale: 1 - SWAP_DIP * Math.sin(Math.PI * swap) };
    }
  }
}

// Applying poses ------------------------------------------------------------------------------

/** What one motion moves: the element, the drawing's height and the pivot. */
interface Mover {
  motion: Motion;
  target: SVGElement;
  height: number;
  /** In the drawing's units; the target's own middle when null. */
  pivot: [number, number] | null;
}

function movers(element: HTMLElement, object: CourseObject): Mover[] {
  if (object.type === 'icon') {
    const target = element.querySelector<SVGElement>('.haoua-motion');
    if (!object.motion || !target) return [];
    const [x, y, width, height] = object.glyph.drawing.viewBox;
    return [{ motion: object.motion, target, height, pivot: [x + width / 2, y + height / 2] }];
  }
  if (object.type === 'illustration') {
    const height = object.illustration.drawing.viewBox[3];
    return object.parts.flatMap((part) => {
      const target = [...element.querySelectorAll<SVGElement>('[data-part]')].find(
        (g) => g.getAttribute('data-part') === part.name,
      );
      return part.motion && target
        ? [{ motion: part.motion, target, height, pivot: part.pivot }]
        : [];
    });
  }
  return [];
}

function transformOf(pose: MotionPose): string {
  const parts = [
    pose.dy ? `translate(0px, ${pose.dy}px)` : '',
    pose.rotate ? `rotate(${pose.rotate}deg)` : '',
    pose.scale !== 1 || pose.squash !== 1
      ? `scale(${pose.scale}, ${pose.scale * pose.squash})`
      : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : 'none';
}

function setOrigin(mover: Mover): void {
  const style = mover.target.style;
  if (mover.pivot) {
    style.transformBox = 'view-box';
    style.transformOrigin = `${mover.pivot[0]}px ${mover.pivot[1]}px`;
  } else {
    style.transformBox = 'fill-box';
    style.transformOrigin = 'center';
  }
}

/** The shapes a draw-on traces. */
function shapes(target: SVGElement): SVGElement[] {
  return [...target.querySelectorAll<SVGElement>('[data-draw]')];
}

/**
 * A draw-on's look for each shape at `draw`: its outline traced (a dash along its length),
 * then its fill coming in; a filled shape with no outline is traced in its fill colour, and
 * the tracing fades as the fill arrives.
 */
function drawStyle(shape: SVGElement, draw: number): Record<string, string> {
  const kind = shape.getAttribute('data-draw');
  const fillIn = Math.min(1, Math.max(0, (draw - 0.6) / 0.4));
  const style: Record<string, string> = {
    strokeDasharray: '1 1',
    strokeDashoffset: String(1 - Math.min(1, draw / 0.8)),
  };
  if (kind !== 'stroke') style.fillOpacity = String(fillIn);
  if (kind === 'fill') {
    style.stroke = shape.getAttribute('data-trace') ?? 'currentColor';
    style.strokeOpacity = String(1 - fillIn);
  }
  return style;
}

function prepareDraw(target: SVGElement, height: number): void {
  for (const shape of shapes(target)) {
    shape.setAttribute('pathLength', '1');
    if (shape.getAttribute('data-draw') === 'fill') {
      shape.style.strokeWidth = String(height / 100);
    }
  }
}

function applyPose(mover: Mover, pose: MotionPose): void {
  setOrigin(mover);
  mover.target.style.transform = transformOf(pose);
  if (mover.motion.preset === 'drawOn') {
    prepareDraw(mover.target, mover.height);
    for (const shape of shapes(mover.target))
      Object.assign(shape.style, drawStyle(shape, pose.draw));
  }
  if (mover.motion.preset === 'swap') swapOpacity(mover.target, pose.swap);
}

function swapOpacity(target: Element, swap: number): void {
  const glyph = target.querySelector<SVGElement>('.haoua-glyph');
  const next = target.querySelector<SVGElement>('.haoua-glyph-swap');
  if (glyph) glyph.style.opacity = String(1 - swap);
  if (next) next.style.opacity = String(swap);
}

/** Shows the object's motion as it is `elapsedMs` after it appeared (the editor's playhead). */
export function applyMotionAt(
  element: HTMLElement,
  object: CourseObject,
  elapsedMs: number,
  reducedMotion = false,
): void {
  for (const mover of movers(element, object)) {
    applyPose(
      mover,
      motionPoseAt(mover.motion, Math.max(0, elapsedMs), mover.height, reducedMotion),
    );
  }
}

/** The motion's own animations: everything moving inside the object, not the object itself. */
function motionAnimations(element: HTMLElement): Animation[] {
  if (typeof element.getAnimations !== 'function') return [];
  return element
    .getAnimations({ subtree: true })
    .filter((animation) => (animation.effect as KeyframeEffect | null)?.target !== element);
}

const DRAW_PROPERTIES = [
  'stroke-dasharray',
  'stroke-dashoffset',
  'fill-opacity',
  'stroke',
  'stroke-opacity',
  'stroke-width',
];

/** Stops the motion and puts the drawing back at rest, as the editor normally shows it. */
export function clearMotion(element: HTMLElement): void {
  for (const animation of motionAnimations(element)) animation.cancel();
  for (const target of element.querySelectorAll<SVGElement>('.haoua-motion, [data-part]')) {
    target.style.removeProperty('transform');
  }
  for (const shape of element.querySelectorAll<SVGElement>('[data-draw]')) {
    shape.removeAttribute('pathLength');
    for (const name of DRAW_PROPERTIES) shape.style.removeProperty(name);
  }
  swapOpacity(element, 0);
}

/** Frames per cycle handed to the Web Animations API: smooth enough for these slow motions. */
const FRAMES = 16;

/**
 * Starts the object's motion with the Web Animations API, where the browser has it: the
 * poses of one cycle, repeated while the object shows when the motion loops.
 */
export function playMotion(
  element: HTMLElement,
  object: CourseObject,
  reducedMotion: boolean,
): void {
  if (typeof element.animate !== 'function') return;
  clearMotion(element);
  for (const mover of movers(element, object)) {
    const { motion } = mover;
    setOrigin(mover);
    const timing: KeyframeAnimationOptions = {
      duration: motion.durationMs,
      delay: motion.delayMs,
      iterations: motion.loop ? Number.POSITIVE_INFINITY : 1,
      fill: 'both',
    };
    const glyph = mover.target.querySelector<SVGElement>('.haoua-glyph');
    const next = mover.target.querySelector<SVGElement>('.haoua-glyph-swap');
    if (reducedMotion) {
      // Nothing moves; a swap still changes, at once, halfway through its time.
      if (motion.preset === 'swap') {
        const at = (from: number, to: number) => [
          { opacity: from, offset: 0 },
          { opacity: from, offset: 0.5 },
          { opacity: to, offset: 0.5 },
          { opacity: to, offset: 1 },
        ];
        glyph?.animate(at(1, 0), timing);
        next?.animate(at(0, 1), timing);
      }
      continue;
    }
    const poses = Array.from({ length: FRAMES + 1 }, (_, i) =>
      cyclePose(motion, i / FRAMES, mover.height),
    );
    mover.target.animate(
      poses.map((pose) => ({ transform: transformOf(pose) })),
      timing,
    );
    if (motion.preset === 'drawOn') {
      prepareDraw(mover.target, mover.height);
      for (const shape of shapes(mover.target)) {
        shape.animate(
          poses.map((pose) => drawStyle(shape, pose.draw)),
          timing,
        );
      }
    }
    if (motion.preset === 'swap') {
      glyph?.animate(
        poses.map((pose) => ({ opacity: 1 - pose.swap })),
        timing,
      );
      next?.animate(
        poses.map((pose) => ({ opacity: pose.swap })),
        timing,
      );
    }
  }
}
