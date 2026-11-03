import type { IconGlyph } from '@haoua/course-format';

/**
 * The icon library (stage M, ADR 0019): Phosphor's outline and filled icons (MIT), loaded the
 * first time the picker opens, not with the editor.
 */
export type IconWeight = IconGlyph['weight'];
export type IconList = Array<[name: string, words: string]>;
export type Glyphs = Record<string, string[]>;

/** Phosphor draws every icon on a 256 × 256 grid. */
const VIEW_BOX: [number, number, number, number] = [0, 0, 256, 256];

let list: Promise<IconList> | undefined;
const glyphs: Partial<Record<IconWeight, Promise<Glyphs>>> = {};

// A load that failed is forgotten, so opening the picker again tries again.
export function loadIconList(): Promise<IconList> {
  list ??= import('virtual:phosphor-icons')
    .then((module) => module.default)
    .catch((problem: unknown) => {
      list = undefined;
      throw problem;
    });
  return list;
}

export function loadGlyphs(weight: IconWeight): Promise<Glyphs> {
  glyphs[weight] ??= (
    weight === 'fill'
      ? import('virtual:phosphor-icons/fill')
      : import('virtual:phosphor-icons/regular')
  )
    .then((module) => module.default)
    .catch((problem: unknown) => {
      delete glyphs[weight];
      throw problem;
    });
  return glyphs[weight];
}

/**
 * Icons whose name or tags have every word typed, best first: the name itself, then names
 * that start with it, then names that contain it, then tags. Empty: every icon, by name.
 */
export function searchIcons(icons: IconList, query: string): string[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return icons.map(([name]) => name);
  const typed = words.join('-');
  const rank = (name: string) =>
    name === typed ? 0 : name.startsWith(typed) ? 1 : name.includes(typed) ? 2 : 3;
  return icons
    .filter(([, text]) => words.every((word) => text.includes(word)))
    .map(([name]) => name)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** An icon as a course keeps it: its name, weight and drawing. */
export function glyphFor(name: string, weight: IconWeight, all: Glyphs): IconGlyph | null {
  const paths = all[name];
  if (!paths) return null;
  return {
    name,
    weight,
    drawing: { viewBox: VIEW_BOX, nodes: paths.map((d) => ({ tag: 'path', attrs: { d } })) },
  };
}

/** "arrow-circle-right" as "Arrow circle right", for names and alt text. */
export function iconTitle(name: string): string {
  const words = name.replaceAll('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
