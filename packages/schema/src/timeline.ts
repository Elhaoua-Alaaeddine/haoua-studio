import {
  ANIMATION_EFFECTS,
  type AnimationDirection,
  type AnimationSpec,
  type CuePoint,
} from '@haoua/course-format';
import type { Migration } from './migrations';

/**
 * Timelines and animations (stage L, ADR 0018). Every layer has its own timeline: the base
 * layer's is the slide's `durationMs`, a named layer's starts when it is shown. An object
 * shows from its `timeline.startMs` to its `endMs` (or the timeline's end), entering and
 * leaving with its animations.
 */
export const DEFAULT_LAYER_DURATION_MS = 5000;
/** The shortest timeline: a tenth of a second, so it still has an end to wait for. */
export const MIN_DURATION_MS = 100;

const DIRECTIONS: readonly AnimationDirection[] = ['start', 'end', 'top', 'bottom'];

/** Animations as stored, tolerating what another version wrote: unknown ones are left out. */
export function readAnimations(value: unknown): AnimationSpec[] {
  if (!Array.isArray(value)) return [];
  const out: AnimationSpec[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const spec = item as Record<string, unknown>;
    const kind = spec.kind === 'entrance' || spec.kind === 'exit' ? spec.kind : null;
    const effect = ANIMATION_EFFECTS.find((candidate) => candidate === spec.effect);
    if (!kind || !effect) continue;
    const direction = DIRECTIONS.find((candidate) => candidate === spec.direction) ?? 'bottom';
    const durationMs =
      typeof spec.durationMs === 'number' && spec.durationMs > 0 ? spec.durationMs : 500;
    const parts = spec.byParagraph as
      | { stepMs?: unknown; bySegment?: unknown; segments?: unknown }
      | undefined;
    const codes = readPartCodes(parts?.segments);
    const step = parts?.stepMs;
    out.push({
      kind,
      effect,
      direction,
      durationMs,
      ...(typeof step === 'number' && step >= 0
        ? {
            byParagraph: {
              stepMs: step,
              ...(parts?.bySegment === true ? { bySegment: true } : {}),
              ...(codes ? { segments: codes } : {}),
            },
          }
        : {}),
    });
  }
  // One entrance and one exit at most: the first of each.
  return out.filter((spec, index) => out.findIndex((other) => other.kind === spec.kind) === index);
}

/** Each part's segment code by language, as an outline put them (stage O). */
function readPartCodes(value: unknown): Partial<Record<'en' | 'ar', Array<string | null>>> | null {
  if (!value || typeof value !== 'object') return null;
  const codes: Partial<Record<'en' | 'ar', Array<string | null>>> = {};
  for (const language of ['en', 'ar'] as const) {
    const list = (value as Record<string, unknown>)[language];
    if (Array.isArray(list)) {
      codes[language] = list.map((code) => (typeof code === 'string' ? code : null));
    }
  }
  return Object.keys(codes).length ? codes : null;
}

export function readCuePoints(value: unknown): CuePoint[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const { id, name, atMs } = item as Record<string, unknown>;
      return typeof id === 'string' && typeof atMs === 'number'
        ? [{ id, name: typeof name === 'string' ? name : '', atMs: Math.max(0, atMs) }]
        : [];
    })
    .sort((a, b) => a.atMs - b.atMs);
}

/**
 * Named animation recipes (stage L), which the course outline (stage O) names too. Applying
 * one sets the object's entrance or exit; the author can change it afterwards.
 */
export const ANIMATION_PRESETS = {
  fadeIn: { kind: 'entrance', effect: 'fade', direction: 'bottom', durationMs: 500 },
  flyInFromStart: { kind: 'entrance', effect: 'fly', direction: 'start', durationMs: 600 },
  floatUp: { kind: 'entrance', effect: 'float', direction: 'bottom', durationMs: 600 },
  pointsOneByOne: {
    kind: 'entrance',
    effect: 'float',
    direction: 'bottom',
    durationMs: 500,
    byParagraph: { stepMs: 700 },
  },
  // Stage R (ADR 0022).
  zoomIn: { kind: 'entrance', effect: 'zoom', direction: 'bottom', durationMs: 500 },
  growIn: { kind: 'entrance', effect: 'grow', direction: 'bottom', durationMs: 500 },
  wipeFromStart: { kind: 'entrance', effect: 'wipe', direction: 'start', durationMs: 700 },
  splitOpen: { kind: 'entrance', effect: 'split', direction: 'start', durationMs: 600 },
  bounceIn: { kind: 'entrance', effect: 'bounce', direction: 'top', durationMs: 1000 },
  swivelIn: { kind: 'entrance', effect: 'swivel', direction: 'bottom', durationMs: 700 },
  fadeOut: { kind: 'exit', effect: 'fade', direction: 'bottom', durationMs: 500 },
  flyOutToEnd: { kind: 'exit', effect: 'fly', direction: 'end', durationMs: 600 },
  zoomOut: { kind: 'exit', effect: 'zoom', direction: 'bottom', durationMs: 500 },
} as const satisfies Record<string, AnimationSpec>;

export type AnimationPreset = keyof typeof ANIMATION_PRESETS;

/** The object's animations with `preset` in place of its entrance or exit. */
export function withPreset(
  animations: readonly AnimationSpec[],
  preset: AnimationPreset,
): AnimationSpec[] {
  const spec = JSON.parse(JSON.stringify(ANIMATION_PRESETS[preset])) as AnimationSpec;
  return [...animations.filter((other) => other.kind !== spec.kind), spec];
}

/**
 * Schema 5 (stage L): layers keep their timeline length and cue points, slides their named
 * layout, objects real animations. All are plain values on existing entities, so nothing
 * older changes; the version stops older apps from editing a course that has them.
 */
export const TIMELINE_MIGRATION: Migration = {
  to: 5,
  description: 'Layers have timelines, cue points and animations',
  migrate() {},
};
