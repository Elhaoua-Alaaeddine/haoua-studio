import {
  type AnimationSpec,
  type CourseObject,
  type Rect,
  resolveGeometry,
} from '@haoua/course-format';
import { applyMotionAt, clearMotion } from './motion';

/**
 * Entrances and exits (stage L, ADR 0018; more effects in stage R, ADR 0022), worked out as a
 * pose at a time on the object's timeline: the player hands the poses to the Web Animations
 * API, the editor's playhead applies the pose at the time it shows. Directions are logical:
 * "from the start side" is from the left in English and from the right in Arabic.
 */
export interface Pose {
  visible: boolean;
  opacity: number;
  dx: number;
  dy: number;
  /** Zoom and grow. */
  scale: number;
  /** Swivel: the turn about the vertical axis, in degrees. */
  turn: number;
  /** Wipe and split: how much is cut off each side, as fractions (top, right, bottom, left). */
  clip: [number, number, number, number];
}

export interface PoseContext {
  stage: { width: number; height: number };
  language: 'en' | 'ar';
  rtl: boolean;
  /** `prefers-reduced-motion`: everything appears and goes without movement. */
  reducedMotion: boolean;
}

/** How far a float moves. */
const FLOAT_PX = 40;
/** How far a bounce comes from. */
const BOUNCE_PX = 120;
/** Where a zoom starts, as a scale. */
const ZOOM_FROM = 0.3;

const REST: Pose = {
  visible: true,
  opacity: 1,
  dx: 0,
  dy: 0,
  scale: 1,
  turn: 0,
  clip: [0, 0, 0, 0],
};

type Side = 'left' | 'right' | 'top' | 'bottom';

/** The physical side a logical direction means in this language. */
function sideOf(direction: AnimationSpec['direction'], rtl: boolean): Side {
  if (direction === 'start') return rtl ? 'right' : 'left';
  if (direction === 'end') return rtl ? 'left' : 'right';
  return direction;
}

const CLIP_INDEX: Record<Side, number> = { top: 0, right: 1, bottom: 2, left: 3 };
const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export function entranceOf(object: CourseObject): AnimationSpec | undefined {
  return object.animations.find((spec) => spec.kind === 'entrance');
}

export function exitOf(object: CourseObject): AnimationSpec | undefined {
  return object.animations.find((spec) => spec.kind === 'exit');
}

/** The pose at the far end of an animation: where an entrance starts, or an exit ends. */
export function edgePose(
  spec: AnimationSpec,
  rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'>,
  context: PoseContext,
): Pose {
  // Without movement, every effect but a fade fades instead, so it still arrives and leaves.
  if (context.reducedMotion || spec.effect === 'fade') return { ...REST, opacity: 0 };
  const side = sideOf(spec.direction, context.rtl);
  const { width, height } = context.stage;
  const away = (distance: (side: Side) => number): Pick<Pose, 'dx' | 'dy'> => {
    const by = distance(side);
    if (side === 'left') return { dx: -by, dy: 0 };
    if (side === 'right') return { dx: by, dy: 0 };
    if (side === 'top') return { dx: 0, dy: -by };
    return { dx: 0, dy: by };
  };
  switch (spec.effect) {
    case 'fly':
      // From, or to, beyond the slide's edge.
      return {
        ...REST,
        ...away((s) =>
          s === 'left'
            ? rect.x + rect.width
            : s === 'right'
              ? width - rect.x
              : s === 'top'
                ? rect.y + rect.height
                : height - rect.y,
        ),
      };
    case 'float':
      return { ...REST, opacity: 0, ...away(() => FLOAT_PX) };
    case 'bounce':
      return { ...REST, opacity: 0, ...away(() => BOUNCE_PX) };
    case 'zoom':
      return { ...REST, opacity: 0, scale: ZOOM_FROM };
    case 'grow':
      return { ...REST, scale: 0 };
    case 'swivel':
      return { ...REST, opacity: 0, turn: 90 };
    case 'wipe': {
      // Revealed from that side: cut off entirely from the other.
      const clip: Pose['clip'] = [0, 0, 0, 0];
      clip[CLIP_INDEX[OPPOSITE[side]]] = 1;
      return { ...REST, clip };
    }
    case 'split':
      // From the middle outwards: half cut off from each side.
      return {
        ...REST,
        clip: side === 'top' || side === 'bottom' ? [0.5, 0, 0.5, 0] : [0, 0.5, 0, 0.5],
      };
  }
}

function between(from: Pose, to: Pose, progress: number): Pose {
  const mix = (a: number, b: number) => a + (b - a) * progress;
  return {
    visible: true,
    opacity: mix(from.opacity, to.opacity),
    dx: mix(from.dx, to.dx),
    dy: mix(from.dy, to.dy),
    scale: mix(from.scale, to.scale),
    turn: mix(from.turn, to.turn),
    clip: from.clip.map((value, index) => mix(value, to.clip[index] ?? 0)) as Pose['clip'],
  };
}

/**
 * When a part enters, after the object appears: each `stepMs` after the one before, or, for
 * points that enter with their script segments (stage N), when its segment is heard.
 */
export function partDelay(parts: NonNullable<AnimationSpec['byParagraph']>, index: number): number {
  return parts.delaysMs?.[index] ?? index * parts.stepMs;
}

const easeOut = (p: number) => 1 - (1 - p) ** 2;
const easeIn = (p: number) => p ** 2;
const clamp = (p: number) => Math.min(1, Math.max(0, p));

/** Lands and bounces twice, the way a dropped ball settles. */
function bounceOut(p: number): number {
  const n = 7.5625;
  const d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p - 1.5 / d) ** 2 + 0.75;
  if (p < 2.5 / d) return n * (p - 2.25 / d) ** 2 + 0.9375;
  return n * (p - 2.625 / d) ** 2 + 0.984375;
}

/**
 * How far along an animation is at `progress` of its time, eased: entrances slow down as they
 * arrive, exits speed up as they go, a bounce entrance bounces. Opacity of a bounce comes in
 * over its first third, so it doesn't flicker as it lands.
 */
function eased(spec: AnimationSpec, progress: number, context: PoseContext): number {
  if (spec.kind === 'exit') return easeIn(progress);
  return spec.effect === 'bounce' && !context.reducedMotion
    ? bounceOut(progress)
    : easeOut(progress);
}

/** The pose `progress` of the way through an entrance or exit (0 to 1, not eased). */
export function animationPose(
  spec: AnimationSpec,
  rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'>,
  progress: number,
  context: PoseContext,
): Pose {
  const edge = edgePose(spec, rect, context);
  const amount = eased(spec, progress, context);
  if (spec.kind === 'exit') return between(REST, edge, amount);
  const pose = between(edge, REST, amount);
  if (spec.effect === 'bounce' && !context.reducedMotion)
    return { ...pose, opacity: clamp(progress * 3) };
  return pose;
}

/** The object's text parts that enter one after another ("points appear one by one"). */
export function textParts(element: HTMLElement): HTMLElement[] {
  return [
    ...element.querySelectorAll<HTMLElement>('.haoua-text-content > p, .haoua-text-content li'),
  ];
}

/**
 * The object's pose at `t` ms on its layer's timeline: shown from its start until its end,
 * entering and leaving with its animations. With `part`, the pose of its text part by that
 * index, for an entrance by paragraph.
 */
export function poseAt(object: CourseObject, t: number, context: PoseContext, part?: number): Pose {
  const { startMs, endMs } = object.timeline;
  if (t < startMs || (endMs !== null && t >= endMs)) return { ...REST, visible: false, opacity: 0 };
  const rect = resolveGeometry(object.geometry, context.language);
  const entrance = entranceOf(object);
  const exit = exitOf(object);
  let pose = REST;
  if (entrance) {
    const byParagraph = entrance.byParagraph;
    // By paragraph, the box itself stays put; each part enters in turn.
    const applies = byParagraph ? part !== undefined : part === undefined;
    if (applies) {
      const delay = byParagraph && part !== undefined ? partDelay(byParagraph, part) : 0;
      const progress = clamp((t - startMs - delay) / entrance.durationMs);
      if (progress < 1) pose = animationPose(entrance, rect, progress, context);
    }
  }
  if (exit && endMs !== null && part === undefined) {
    const from = Math.max(startMs, endMs - exit.durationMs);
    if (t >= from) pose = animationPose(exit, rect, clamp((t - from) / exit.durationMs), context);
  }
  return pose;
}

function transform(pose: Pose, rotation: number | undefined): string {
  const parts: string[] = [];
  if (pose.dx || pose.dy) parts.push(`translate(${pose.dx}px, ${pose.dy}px)`);
  if (rotation) parts.push(`rotate(${rotation}deg)`);
  if (pose.turn) parts.push(`perspective(800px) rotateY(${pose.turn}deg)`);
  if (pose.scale !== 1) parts.push(`scale(${pose.scale})`);
  return parts.join(' ');
}

/** A wipe's or split's cut, as CSS; nothing when the whole object shows. */
function clipPath(pose: Pose): string {
  if (pose.clip.every((side) => side === 0)) return '';
  return `inset(${pose.clip.map((side) => `${Math.round(side * 1000) / 10}%`).join(' ')})`;
}

/**
 * Shows the object as it is at `t` (the editor's playhead), `moved` along a motion path that
 * far (stage R).
 */
export function applyPoseAt(
  element: HTMLElement,
  object: CourseObject,
  t: number,
  context: PoseContext,
  moved: { dx: number; dy: number } = { dx: 0, dy: 0 },
): void {
  const pose = poseAt(object, t, context);
  const rotation = resolveGeometry(object.geometry, context.language).rotation;
  element.hidden = !pose.visible;
  element.style.opacity = pose.visible ? String(pose.opacity) : '';
  element.style.transform = transform(pose, rotation);
  element.style.clipPath = clipPath(pose);
  element.style.translate = moved.dx || moved.dy ? `${moved.dx}px ${moved.dy}px` : '';
  if (entranceOf(object)?.byParagraph) {
    textParts(element).forEach((part, index) => {
      const partPose = poseAt(object, t, context, index);
      part.style.opacity = String(partPose.opacity);
      part.style.transform = transform(partPose, undefined);
      part.style.clipPath = clipPath(partPose);
    });
  }
  // An icon's or illustration's motion, from when it appeared (stage M).
  if (pose.visible)
    applyMotionAt(element, object, t - object.timeline.startMs, context.reducedMotion);
}

/** Takes the playhead's poses off again: the editor's normal view, everything shown. */
export function clearPose(element: HTMLElement, object: CourseObject, language: 'en' | 'ar'): void {
  const rotation = resolveGeometry(object.geometry, language).rotation;
  element.style.opacity = '';
  element.style.transform = rotation ? `rotate(${rotation}deg)` : '';
  element.style.clipPath = '';
  element.style.translate = '';
  for (const part of textParts(element)) {
    part.style.opacity = '';
    part.style.transform = '';
    part.style.clipPath = '';
  }
  clearMotion(element);
}

/** Frames for the Web Animations API: two ends with CSS easing, or a bounce, sampled. */
function keyframes(
  spec: AnimationSpec,
  rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'>,
  rotation: number | undefined,
  context: PoseContext,
): { frames: Keyframe[]; easing: string } {
  // Only wipes and splits cut the object, so nothing else is clipped while it animates.
  const cuts = spec.effect === 'wipe' || spec.effect === 'split';
  const frame = (pose: Pose): Keyframe => ({
    opacity: pose.opacity,
    transform: transform(pose, rotation) || 'none',
    ...(cuts ? { clipPath: clipPath(pose) || 'inset(0%)' } : {}),
  });
  if (spec.effect === 'bounce' && spec.kind === 'entrance' && !context.reducedMotion) {
    const steps = 24;
    return {
      frames: Array.from({ length: steps + 1 }, (_, index) =>
        frame(animationPose(spec, rect, index / steps, context)),
      ),
      easing: 'linear',
    };
  }
  const edge = frame(edgePose(spec, rect, context));
  const rest = frame(REST);
  return spec.kind === 'entrance'
    ? { frames: [edge, rest], easing: 'ease-out' }
    : { frames: [rest, edge], easing: 'ease-in' };
}

/** Plays an entrance or exit with the Web Animations API, where the browser has it. */
export function playAnimation(
  element: HTMLElement,
  object: CourseObject,
  spec: AnimationSpec,
  context: PoseContext,
): void {
  if (typeof element.animate !== 'function') return;
  const rect = resolveGeometry(object.geometry, context.language);
  if (spec.kind === 'entrance' && spec.byParagraph) {
    const parts = spec.byParagraph;
    const { frames, easing } = keyframes(spec, rect, undefined, context);
    textParts(element).forEach((part, index) => {
      part.animate(frames, {
        duration: spec.durationMs,
        delay: partDelay(parts, index),
        easing,
        fill: 'backwards',
      });
    });
    return;
  }
  const { frames, easing } = keyframes(spec, rect, rect.rotation, context);
  element.animate(frames, {
    duration: spec.durationMs,
    easing,
    fill: spec.kind === 'entrance' ? 'backwards' : 'forwards',
  });
}
