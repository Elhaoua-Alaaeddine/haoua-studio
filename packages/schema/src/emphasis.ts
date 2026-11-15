import { EMPHASIS_EFFECTS, type Emphasis, type EmphasisEffect } from '@haoua/course-format';

/**
 * Emphasis (stage AA, ADR 0032): an effect played on an object while it shows, to draw the eye,
 * at a time after it appears or when a trigger plays it.
 */

export const EMPHASIS_LIMITS = {
  /** Under this, a colour pulse could flash more than twice a second (WCAG 2.3.1 asks for under three). */
  minDurationMs: 500,
  maxDurationMs: 5000,
  maxRepeat: 3,
} as const;

/** Sensible starting values for each effect, as the editor offers them. */
export function defaultEmphasis(effect: EmphasisEffect): Emphasis {
  return {
    effect,
    durationMs: effect === 'spin' ? 1000 : effect === 'colourPulse' ? 1200 : 800,
    repeat: effect === 'teeter' ? 1 : effect === 'pulse' || effect === 'colourPulse' ? 2 : 1,
    atMs: 1000,
    ...(effect === 'colourPulse' ? { colour: 'role:accent' } : {}),
  };
}

/** An object's emphasis as stored, kept within its limits; null for none or anything broken. */
export function readEmphasis(value: unknown): Emphasis | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<Emphasis>;
  if (!EMPHASIS_EFFECTS.includes(stored.effect as EmphasisEffect)) return null;
  const effect = stored.effect as EmphasisEffect;
  const number = (raw: unknown, fallback: number) =>
    typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  const fallback = defaultEmphasis(effect);
  const emphasis: Emphasis = {
    effect,
    durationMs: Math.round(
      Math.min(
        EMPHASIS_LIMITS.maxDurationMs,
        Math.max(EMPHASIS_LIMITS.minDurationMs, number(stored.durationMs, fallback.durationMs)),
      ),
    ),
    repeat: Math.round(
      Math.min(EMPHASIS_LIMITS.maxRepeat, Math.max(1, number(stored.repeat, fallback.repeat))),
    ),
    atMs:
      stored.atMs === null
        ? null
        : Math.max(0, Math.round(number(stored.atMs, fallback.atMs ?? 0))),
  };
  if (effect === 'colourPulse') {
    emphasis.colour =
      typeof stored.colour === 'string' && stored.colour ? stored.colour : 'role:accent';
  }
  return emphasis;
}
