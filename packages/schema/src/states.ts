import {
  type CourseObject,
  type Layer,
  OBJECT_STATES,
  type ObjectStateName,
  type Palette,
  resolveColour,
  type StateLook,
  tintHex,
} from '@haoua/course-format';

/**
 * Object states (stage Q, ADR 0021). An object keeps the states its author set; `null` turns a
 * state off. Buttons get Storyline's built-in looks automatically (user, 3 Nov), made from
 * their own colour: hover and pressed darker, or lighter when the colour is already dark, so
 * the change shows; disabled faded; and a visited tick when the button opens a layer.
 */
export type StoredStates = Partial<Record<ObjectStateName, StateLook | null>>;

export function readStoredStates(value: unknown): StoredStates {
  if (!value || typeof value !== 'object') return {};
  const states: StoredStates = {};
  for (const name of OBJECT_STATES) {
    const look = (value as Record<string, unknown>)[name];
    if (look === null) states[name] = null;
    else if (look && typeof look === 'object')
      states[name] = readLook(look as Record<string, unknown>);
  }
  return states;
}

function readLook(look: Record<string, unknown>): StateLook {
  const colour = (key: string) => {
    const value = look[key];
    return value === null || typeof value === 'string' ? { [key]: value } : {};
  };
  return {
    ...colour('fill'),
    ...colour('stroke'),
    ...(typeof look.text === 'string' ? { text: look.text } : {}),
    ...(typeof look.opacity === 'number' && look.opacity >= 0 && look.opacity <= 1
      ? { opacity: look.opacity }
      : {}),
    ...(look.tick === true ? { tick: true } : {}),
  };
}

/** Relative luminance of `#RRGGBB`, 0 (black) to 1 (white). */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** A colour this dark gets lighter for hover and pressed, so the change can be seen. */
export const DARK = 0.12;

/** A button's automatic states, from its fill (already `#RRGGBB`). */
export function automaticStates(
  fill: string | null,
  opensLayer: boolean,
): Partial<Record<ObjectStateName, StateLook>> {
  const states: Partial<Record<ObjectStateName, StateLook>> = { disabled: { opacity: 0.45 } };
  if (fill && /^#[0-9a-f]{6}$/i.test(fill)) {
    const lighter = luminance(fill) < DARK;
    states.hover = { fill: tintHex(fill, lighter ? 18 : -12) };
    states.pressed = { fill: tintHex(fill, lighter ? 34 : -24) };
  }
  if (opensLayer) states.visited = { tick: true };
  return states;
}

/** The object's states as the player gets them: colours resolved, automatic ones filled in. */
export function effectiveStates(
  object: CourseObject,
  stored: StoredStates,
  palette: Palette,
  opensLayer: boolean,
): Partial<Record<ObjectStateName, StateLook>> | undefined {
  const fill = 'style' in object ? object.style.fill : null;
  const base =
    object.type === 'button' ? automaticStates(resolveColour(fill, palette), opensLayer) : {};
  const states: Partial<Record<ObjectStateName, StateLook>> = {};
  for (const name of OBJECT_STATES) {
    const own = stored[name];
    if (own === null) continue;
    const look = own ? resolveLook(own, palette) : base[name];
    if (look && Object.keys(look).length) states[name] = look;
  }
  return Object.keys(states).length ? states : undefined;
}

function resolveLook(look: StateLook, palette: Palette): StateLook {
  return {
    ...look,
    ...(look.fill !== undefined ? { fill: resolveColour(look.fill, palette) } : {}),
    ...(look.stroke !== undefined ? { stroke: resolveColour(look.stroke, palette) } : {}),
    ...(look.text !== undefined ? { text: resolveColour(look.text, palette) } : {}),
  };
}

/** The buttons on a slide that open one of its layers when clicked. */
export function layerOpeners(layers: readonly Layer[]): Set<string> {
  const ids = new Set<string>();
  for (const layer of layers) {
    for (const trigger of layer.triggers) {
      if (
        trigger.event.type === 'click' &&
        trigger.event.target.kind === 'object' &&
        trigger.actions.some((action) => action.type === 'showLayer')
      ) {
        ids.add(trigger.event.target.objectId);
      }
    }
  }
  return ids;
}
