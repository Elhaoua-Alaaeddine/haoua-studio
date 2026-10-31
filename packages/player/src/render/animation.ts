import {
  type AnimationSpec,
  type CourseObject,
  type Rect,
  resolveGeometry,
} from '@haoua/course-format';
import { applyMotionAt, clearMotion } from './motion';

/**
 * Entrances and exits (stage L, ADR 0018), worked out as a pose at a time on the object's
 * timeline: the player hands the two ends to the Web Animations API, the editor's playhead
 * applies the pose at the time it shows. Directions are logical: "from the start side" is from
 * the left in English and from the right in Arabic.
 */
export interface Pose {
  visible: boolean;
  opacity: number;
  dx: number;
  dy: number;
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

const REST: Pose = { visible: true, opacity: 1, dx: 0, dy: 0 };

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
  const moves = !context.reducedMotion && spec.effect !== 'fade';
  // Without movement, a fly or float fades instead, so it still arrives and leaves.
  const opacity = spec.effect === 'fly' && moves ? 1 : 0;
  if (!moves) return { visible: true, opacity, dx: 0, dy: 0 };
  const side =
    spec.direction === 'start'
      ? context.rtl
        ? 'right'
        : 'left'
      : spec.direction === 'end'
        ? context.rtl
          ? 'left'
          : 'right'
        : spec.direction;
  const fly = spec.effect === 'fly';
  const { width, height } = context.stage;
  switch (side) {
    case 'left':
      return { visible: true, opacity, dx: fly ? -(rect.x + rect.width) : -FLOAT_PX, dy: 0 };
    case 'right':
      return { visible: true, opacity, dx: fly ? width - rect.x : FLOAT_PX, dy: 0 };
    case 'top':
      return { visible: true, opacity, dx: 0, dy: fly ? -(rect.y + rect.height) : -FLOAT_PX };
    default:
      return { visible: true, opacity, dx: 0, dy: fly ? height - rect.y : FLOAT_PX };
  }
}

function between(from: Pose, to: Pose, progress: number): Pose {
  return {
    visible: true,
    opacity: from.opacity + (to.opacity - from.opacity) * progress,
    dx: from.dx + (to.dx - from.dx) * progress,
    dy: from.dy + (to.dy - from.dy) * progress,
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
      if (progress < 1) pose = between(edgePose(entrance, rect, context), REST, easeOut(progress));
    }
  }
  if (exit && endMs !== null && part === undefined) {
    const from = Math.max(startMs, endMs - exit.durationMs);
    if (t >= from)
      pose = between(
        REST,
        edgePose(exit, rect, context),
        easeIn(clamp((t - from) / exit.durationMs)),
      );
  }
  return pose;
}

function transform(pose: Pose, rotation: number | undefined): string {
  const turn = rotation ? ` rotate(${rotation}deg)` : '';
  return pose.dx || pose.dy ? `translate(${pose.dx}px, ${pose.dy}px)${turn}` : turn.trim();
}

/** Shows the object as it is at `t` (the editor's playhead). */
export function applyPoseAt(
  element: HTMLElement,
  object: CourseObject,
  t: number,
  context: PoseContext,
): void {
  const pose = poseAt(object, t, context);
  const rotation = resolveGeometry(object.geometry, context.language).rotation;
  element.hidden = !pose.visible;
  element.style.opacity = pose.visible ? String(pose.opacity) : '';
  element.style.transform = transform(pose, rotation);
  if (entranceOf(object)?.byParagraph) {
    textParts(element).forEach((part, index) => {
      const partPose = poseAt(object, t, context, index);
      part.style.opacity = String(partPose.opacity);
      part.style.transform = transform(partPose, undefined);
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
  for (const part of textParts(element)) {
    part.style.opacity = '';
    part.style.transform = '';
  }
  clearMotion(element);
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
  const edge = edgePose(spec, rect, context);
  const frame = (pose: Pose, rotation?: number) => ({
    opacity: pose.opacity,
    transform: transform(pose, rotation) || 'none',
  });
  if (spec.kind === 'entrance' && spec.byParagraph) {
    const parts = spec.byParagraph;
    textParts(element).forEach((part, index) => {
      part.animate([frame(edge), frame(REST)], {
        duration: spec.durationMs,
        delay: partDelay(parts, index),
        easing: 'ease-out',
        fill: 'backwards',
      });
    });
    return;
  }
  const keyframes =
    spec.kind === 'entrance'
      ? [frame(edge, rect.rotation), frame(REST, rect.rotation)]
      : [frame(REST, rect.rotation), frame(edge, rect.rotation)];
  element.animate(keyframes, {
    duration: spec.durationMs,
    easing: spec.kind === 'entrance' ? 'ease-out' : 'ease-in',
    fill: spec.kind === 'entrance' ? 'backwards' : 'forwards',
  });
}
