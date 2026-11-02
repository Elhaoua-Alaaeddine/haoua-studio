import type { CourseObject, LastingState, StateLook } from '@haoua/course-format';
import { icon } from '../chrome/icons';

/**
 * How objects look in their states (stage Q, ADR 0021). A lasting state (selected, visited,
 * disabled) comes from the player's state; hover and pressed come from the learner's pointer
 * and keys. When several apply, the strongest wins: disabled, pressed, hover, selected,
 * visited. A visited tick shows whenever the object is visited and not disabled.
 */
export type PassingState = 'hover' | 'pressed' | null;

/** The look an object has now, or null for its normal look. */
export function currentLook(
  object: CourseObject,
  lasting: LastingState,
  passing: PassingState,
): StateLook | null {
  const states = object.states;
  if (!states) return null;
  if (lasting === 'disabled') return states.disabled ?? null;
  if (passing === 'pressed' && states.pressed) return states.pressed;
  if (passing && states.hover) return states.hover;
  if (lasting === 'selected') return states.selected ?? null;
  if (lasting === 'visited') return states.visited ?? null;
  return null;
}

/** The object's normal look, kept the first time a state changes it. */
interface Normal {
  fill: string;
  stroke: string;
  text: string;
  opacity: string;
}

const normals = new WeakMap<HTMLElement, Normal>();

function normalOf(element: HTMLElement): Normal {
  let normal = normals.get(element);
  if (!normal) {
    const text = element.querySelector<HTMLElement>('.haoua-text-content');
    normal = {
      fill: element.style.backgroundColor,
      stroke: element.style.borderColor,
      text: text?.style.color ?? '',
      opacity: element.style.opacity,
    };
    normals.set(element, normal);
  }
  return normal;
}

/**
 * Shows an object as `look` (null for normal), with its visited tick when `tick`. `visitedLabel`
 * is the word screen readers hear with the tick, in the learner's language.
 */
export function applyLook(
  element: HTMLElement,
  object: CourseObject,
  look: StateLook | null,
  options: { lasting: LastingState; visitedLabel: string },
): void {
  const normal = normalOf(element);
  element.style.backgroundColor =
    look?.fill !== undefined ? (look.fill ?? 'transparent') : normal.fill;
  element.style.borderColor =
    look?.stroke !== undefined ? (look.stroke ?? 'transparent') : normal.stroke;
  const text = element.querySelector<HTMLElement>('.haoua-text-content');
  if (text) text.style.color = look?.text ?? normal.text;
  element.style.opacity = look?.opacity !== undefined ? String(look.opacity) : normal.opacity;
  element.dataset.state = options.lasting === 'normal' ? '' : options.lasting;

  const disabled = options.lasting === 'disabled';
  if (disabled) element.setAttribute('aria-disabled', 'true');
  else element.removeAttribute('aria-disabled');
  // A button that can be selected says whether it is.
  if (object.states?.selected)
    element.setAttribute('aria-pressed', String(options.lasting === 'selected'));

  const showTick = options.lasting === 'visited' && object.states?.visited?.tick === true;
  let tick = element.querySelector<HTMLElement>(':scope > .haoua-tick');
  if (showTick && !tick) {
    tick = document.createElement('span');
    tick.className = 'haoua-tick';
    const words = document.createElement('span');
    words.className = 'haoua-visually-hidden';
    tick.append(icon('check'), words);
    element.append(tick);
  }
  if (tick) {
    tick.hidden = !showTick;
    const words = tick.querySelector('.haoua-visually-hidden');
    if (words) words.textContent = options.visitedLabel;
  }
}

/**
 * Hover and pressed, from the pointer and the keys (Enter and Space press a focused object).
 * `onChange` is called with the passing state whenever it changes.
 */
export function watchPointer(
  element: HTMLElement,
  onChange: (passing: PassingState) => void,
): () => void {
  let hovering = false;
  let pressing = false;
  const report = () => onChange(pressing ? 'pressed' : hovering ? 'hover' : null);
  const listeners: Array<[string, (event: Event) => void]> = [
    [
      'pointerenter',
      () => {
        hovering = true;
        report();
      },
    ],
    [
      'pointerleave',
      () => {
        hovering = false;
        pressing = false;
        report();
      },
    ],
    [
      'pointerdown',
      () => {
        pressing = true;
        report();
      },
    ],
    [
      'pointerup',
      () => {
        pressing = false;
        report();
      },
    ],
    [
      'keydown',
      (event) => {
        const key = (event as KeyboardEvent).key;
        if ((key === 'Enter' || key === ' ') && !pressing) {
          pressing = true;
          report();
        }
      },
    ],
    [
      'keyup',
      () => {
        if (pressing) {
          pressing = false;
          report();
        }
      },
    ],
    [
      'blur',
      () => {
        if (pressing) {
          pressing = false;
          report();
        }
      },
    ],
  ];
  for (const [type, listener] of listeners) element.addEventListener(type, listener);
  return () => {
    for (const [type, listener] of listeners) element.removeEventListener(type, listener);
  };
}
