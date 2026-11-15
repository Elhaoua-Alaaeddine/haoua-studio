import type { Emphasis } from '@haoua/course-format';

/**
 * Emphasis in the player (stage AA, ADR 0032): pulse, grow, spin and teeter move the object for
 * a moment and bring it back; a colour pulse rings it in a colour. Movements are added to
 * whatever transform the object already has (its rotation, an entrance, a motion path), so
 * nothing jumps. With reduced motion nothing moves; the colour pulse, which doesn't move, still
 * plays. Pausing the course holds it with every other animation on the stage.
 */

type Frames = Keyframe[];

function frames(emphasis: Emphasis): { frames: Frames; easing: string } | null {
  switch (emphasis.effect) {
    case 'pulse':
      return {
        frames: [
          { transform: 'scale(1)' },
          { transform: 'scale(1.08)' },
          { transform: 'scale(1)' },
        ],
        easing: 'ease-in-out',
      };
    case 'grow':
      return {
        frames: [
          { transform: 'scale(1)', offset: 0 },
          { transform: 'scale(1.18)', offset: 0.4 },
          { transform: 'scale(1.18)', offset: 0.6 },
          { transform: 'scale(1)', offset: 1 },
        ],
        easing: 'ease-in-out',
      };
    case 'spin':
      return {
        frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
        easing: 'ease-in-out',
      };
    case 'teeter':
      return {
        frames: [
          { transform: 'rotate(0deg)' },
          { transform: 'rotate(7deg)' },
          { transform: 'rotate(-7deg)' },
          { transform: 'rotate(4deg)' },
          { transform: 'rotate(-4deg)' },
          { transform: 'rotate(0deg)' },
        ],
        easing: 'ease-in-out',
      };
    case 'colourPulse': {
      const colour = emphasis.colour ?? '#1E40AF';
      return {
        frames: [
          { boxShadow: `0 0 0 0 ${colour}00` },
          { boxShadow: `0 0 0 10px ${colour}aa` },
          { boxShadow: `0 0 0 0 ${colour}00` },
        ],
        easing: 'ease-in-out',
      };
    }
  }
}

/** True for effects that move the object, which reduced motion leaves out. */
export function emphasisMoves(emphasis: Emphasis): boolean {
  return emphasis.effect !== 'colourPulse';
}

/** Plays an object's emphasis once (with its repeats); returns the animation, or null if none. */
export function playEmphasis(
  element: HTMLElement,
  emphasis: Emphasis,
  reducedMotion: boolean,
): Animation | null {
  if (typeof element.animate !== 'function' || element.hidden) return null;
  if (reducedMotion && emphasisMoves(emphasis)) return null;
  const effect = frames(emphasis);
  if (!effect) return null;
  return element.animate(effect.frames, {
    duration: emphasis.durationMs,
    iterations: emphasis.repeat,
    easing: effect.easing,
    // On top of the object's own transform, not instead of it.
    composite: emphasisMoves(emphasis) ? 'add' : 'replace',
  });
}
