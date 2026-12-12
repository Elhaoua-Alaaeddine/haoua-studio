import {
  COLOUR_ROLES,
  type ColourRole,
  type IllustrationPart,
  isSafeVectorValue,
  type Motion,
  roleColour,
  VECTOR_TAGS,
  type VectorDrawing,
  type VectorNode,
  type VectorTag,
} from '@haoua/course-format';
import { defaultMotion, PART_MOTIONS, readMotion } from '@haoua/schema';

/**
 * A designer's SVG as an illustration (stage M, ADR 0019; the rules are in
 * docs/guides/illustration-spec.md):
 *
 * - a part is a group with `id="part-<name>"`, and may say how it moves:
 *   `data-motion="sway"`, `data-duration="2000"` (ms), `data-delay="500"`, `data-loop="false"`;
 * - a pivot marker is a circle with `id="pivot-<name>"`: its centre is the point the part
 *   turns and grows around; the marker itself is not drawn;
 * - colours are classes: `role-primary` fills with the primary colour, `role-primary-stroke`
 *   outlines with it (any of the six roles), so illustrations take the client's colours; the
 *   only fixed colours are white, near-black outlines, and natural skin and hair
 *   (`FIXED_COLOURS`); any other is kept and reported;
 * - only the shapes and attributes a drawing may have are kept; anything else (text, images,
 *   styles, gradients, scripts, links) is left out and reported.
 */
export interface ParsedIllustration {
  drawing: VectorDrawing;
  parts: IllustrationPart[];
  /** What was left out or looks wrong, in plain words, for whoever adds the drawing. */
  problems: string[];
}

/**
 * Session 3 on 0.8.3 (ADR 0050): the only fixed colours a drawing may have. Everything else
 * comes from the colour roles, so a client profile recolours it. Skin and hair keep natural
 * colours, outlines are near-black, and white is for highlights.
 */
export const FIXED_COLOURS = {
  white: '#FFFFFF',
  outline: '#1D1F24',
  skin: ['#F6D3B3', '#E8B58E', '#C98B5E', '#9A6440', '#6B4129'],
  hair: ['#1F1A17', '#3B2A20', '#6A4A2E', '#A9A9A9'],
} as const;

const ALLOWED_FIXED = new Set<string>([
  FIXED_COLOURS.white,
  FIXED_COLOURS.outline,
  ...FIXED_COLOURS.skin,
  ...FIXED_COLOURS.hair,
]);

const ROLE_CLASS = /^role-([a-zA-Z]+?)(-stroke)?$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function parseIllustration(svgText: string): ParsedIllustration {
  const problems: string[] = [];
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('This is not an SVG file.');
  }
  const viewBox = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [, , width = 0, height = 0] = viewBox;
  if (viewBox.length !== 4 || !viewBox.every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error('The SVG needs a viewBox, such as viewBox="0 0 800 600".');
  }

  const pivots = new Map<string, [number, number]>();
  const parts: IllustrationPart[] = [];

  const convert = (element: Element): VectorNode[] => {
    const tag = element.nodeName;
    const id = element.getAttribute('id') ?? '';
    if (id.startsWith('pivot-')) {
      const at: [number, number] = [
        Number(element.getAttribute('cx')),
        Number(element.getAttribute('cy')),
      ];
      if (tag !== 'circle' || !at.every(Number.isFinite)) {
        problems.push(`The pivot marker “${id}” must be a circle with cx and cy.`);
      } else {
        pivots.set(id.slice('pivot-'.length), at);
      }
      return [];
    }
    if (!(VECTOR_TAGS as readonly string[]).includes(tag)) {
      // A title or description is fine to have and simply not drawn.
      if (!['title', 'desc', 'metadata'].includes(tag)) problems.push(`Left out <${tag}>.`);
      return [];
    }
    const attrs: VectorNode['attrs'] = {};
    for (const attribute of element.attributes) {
      const { name, value } = attribute;
      if (['id', 'class', 'xmlns'].includes(name) || name.startsWith('data-')) continue;
      if (isSafeVectorValue(name, value) && !value.startsWith('role:')) {
        attrs[name as keyof VectorNode['attrs']] = value;
        if (
          (name === 'fill' || name === 'stroke') &&
          value.startsWith('#') &&
          !ALLOWED_FIXED.has(value.toUpperCase())
        ) {
          problems.push(
            `The fixed colour ${name}="${value}" on <${tag}> won't take a client's colours. Use a colour class, or one of the spec's skin, hair or outline colours.`,
          );
        }
      } else {
        problems.push(`Left out ${name}="${value}" on <${tag}>.`);
      }
    }
    for (const name of (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)) {
      const match = ROLE_CLASS.exec(name);
      const role = match?.[1] as ColourRole | undefined;
      if (!match || !role || !COLOUR_ROLES.includes(role)) {
        problems.push(`Unknown class “${name}”: colours are role classes such as role-primary.`);
        continue;
      }
      attrs[match[2] ? 'stroke' : 'fill'] = roleColour(role);
    }
    const node: VectorNode = { tag: tag as VectorTag, attrs };
    if (id.startsWith('part-')) {
      const name = id.slice('part-'.length);
      if (tag !== 'g' || !NAME.test(name)) {
        problems.push(`The part “${id}” must be a group named in lower case, such as part-bulb.`);
      } else if (parts.some((part) => part.name === name)) {
        problems.push(`Two parts are named “${name}”.`);
      } else {
        node.part = name;
        parts.push({ name, pivot: null, motion: partMotion(element, name, problems) });
      }
    }
    if (tag === 'g') node.children = [...element.children].flatMap(convert);
    return [node];
  };

  const nodes = [...root.children].flatMap(convert);
  for (const part of parts) part.pivot = pivots.get(part.name) ?? null;
  for (const name of pivots.keys()) {
    if (!parts.some((part) => part.name === name)) {
      problems.push(`The pivot “pivot-${name}” has no part “part-${name}”.`);
    }
  }
  return {
    drawing: { viewBox: viewBox as VectorDrawing['viewBox'], nodes },
    parts,
    problems,
  };
}

function partMotion(element: Element, name: string, problems: string[]): Motion | null {
  const preset = element.getAttribute('data-motion');
  if (!preset) return null;
  if (!(PART_MOTIONS as readonly string[]).includes(preset)) {
    problems.push(`The part “${name}” has an unknown motion “${preset}”.`);
    return null;
  }
  const usual = defaultMotion(preset as Motion['preset']);
  const number = (attribute: string, fallback: number) => {
    const value = element.getAttribute(attribute);
    return value === null ? fallback : Number(value);
  };
  return readMotion({
    preset,
    durationMs: number('data-duration', usual.durationMs),
    delayMs: number('data-delay', 0),
    loop: element.getAttribute('data-loop') !== 'false',
  });
}
