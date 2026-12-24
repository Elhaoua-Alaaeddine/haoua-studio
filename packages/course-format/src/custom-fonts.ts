import type { Course, Language } from './types';

/**
 * Custom fonts (stage AQ, ADR 0060): a font the author picked from this computer or a font
 * file, kept in the course as one WOFF2 copy per face, so the course looks the same on a
 * computer without it, in packages and in client copies.
 */
export interface CustomFontFace {
  /** The asset key of its WOFF2 file. */
  asset: string;
  /** Its weight, 100 to 900 (400 regular, 700 bold); a variable font's lightest. */
  weight: number;
  /** A variable font's heaviest weight. */
  maxWeight?: number;
  /** An italic face. */
  italic?: true;
}

/** A font family the course carries, with every face it has: Regular, Bold, Italic… */
export interface CustomFont {
  /** The family its text names it by: `Brand Sans`. */
  family: string;
  faces: CustomFontFace[];
}

function addFamilies(used: Set<string>, list: string | undefined): void {
  for (const family of (list ?? '').split(',')) {
    const name = family.trim().toLowerCase();
    if (name) used.add(name);
  }
}

interface RunMarks {
  font?: unknown;
  bold?: unknown;
  italic?: unknown;
}

/** Every text run's marks anywhere in `value`, and whether it sits in a table. */
function eachRun(
  value: unknown,
  inTable: boolean,
  visit: (marks: RunMarks, inTable: boolean) => void,
): void {
  if (Array.isArray(value)) {
    for (const item of value) eachRun(item, inTable, visit);
  } else if (value && typeof value === 'object') {
    const marks = (value as { marks?: RunMarks }).marks;
    if (marks && typeof marks === 'object') visit(marks, inTable);
    const table = inTable || (value as { type?: unknown }).type === 'table';
    for (const child of Object.values(value)) eachRun(child, table, visit);
  }
}

/** A style text is drawn in: its weight (400 regular, 700 bold) and whether it is italic. */
export interface FontStyle {
  weight: number;
  italic: boolean;
}

/**
 * The weights the player draws a language's whole-text fonts in: its text, and its bar, menu,
 * dialogs and table headers (600 and 700 in `player.css`).
 */
const WHOLE_TEXT_WEIGHTS = [400, 600, 700];

/** The families that draw whole languages: each offered language's font and its labels'. */
function wholeTextFamilies(course: Course): Set<string> {
  const used = new Set<string>();
  const { settings } = course;
  const courseFont = (slot: string | undefined) =>
    slot === 'en' || slot === 'ar' ? settings.fonts[slot] : undefined;
  if (settings.packageLanguages?.length) {
    for (const language of settings.packageLanguages) {
      addFamilies(used, language.font);
      addFamilies(used, courseFont(language.slot));
      addFamilies(used, courseFont(language.labels));
    }
  } else {
    const only = settings.languages;
    const slots: Language[] = only === 'en' || only === 'ar' ? [only] : ['en', 'ar'];
    for (const slot of slots) addFamilies(used, settings.fonts[slot]);
    // While authoring: the added languages' fonts too.
    for (const language of settings.addedLanguages ?? []) addFamilies(used, language.font);
    for (const file of Object.values(settings.fontFiles ?? {})) addFamilies(used, file.family);
  }
  for (const slot of ['en', 'ar'] as const) addFamilies(used, settings.layoutFonts?.[slot]);
  return used;
}

/**
 * The styles each font family is drawn in, by lower-cased family: a language's whole-text fonts
 * in regular, semibold and bold, and italic too when any text is italic; a font set on some
 * words in the styles those words have (bold in a table too, whose header cells are bold).
 */
export function usedFontStyles(course: Course): Map<string, FontStyle[]> {
  const styles = new Map<string, Map<string, FontStyle>>();
  const add = (family: string, weight: number, italic: boolean) => {
    let held = styles.get(family);
    if (!held) {
      held = new Map();
      styles.set(family, held);
    }
    held.set(`${weight}${italic ? 'i' : ''}`, { weight, italic });
  };
  let anyItalic = false;
  const runs = (value: unknown) =>
    eachRun(value, false, (marks, inTable) => {
      const italic = marks.italic === true;
      anyItalic ||= italic;
      if (typeof marks.font !== 'string') return;
      const own = new Set<string>();
      addFamilies(own, marks.font);
      for (const family of own) {
        add(family, marks.bold === true ? 700 : 400, italic);
        if (inTable) add(family, 700, italic);
      }
    });
  runs(course.slides);
  runs(course.banks);
  runs(course.background);
  for (const family of wholeTextFamilies(course)) {
    for (const italic of anyItalic ? [false, true] : [false]) {
      for (const weight of WHOLE_TEXT_WEIGHTS) add(family, weight, italic);
    }
  }
  return new Map([...styles].map(([family, held]) => [family, [...held.values()]]));
}

/**
 * The font families a course's text can be drawn in, lower-cased: the font of each language it
 * offers and of their labels, and every text's own font. The same rule as the packager's
 * `used_families`, which picks the fonts Haoua ships for a package.
 */
export function usedFontFamilies(course: Course): Set<string> {
  return new Set(usedFontStyles(course).keys());
}

/**
 * The face a browser draws `weight` and `italic` in, among a family's faces, by CSS Fonts'
 * matching: the asked-for style if the family has it; then a weight inside a face's range, else
 * for 400 to 500 the nearest heavier up to 500, then lighter, then heavier; below 400 lighter
 * first, above 500 heavier first.
 */
export function matchFace(
  faces: readonly CustomFontFace[],
  weight: number,
  italic: boolean,
): CustomFontFace | undefined {
  const sameStyle = faces.filter((face) => (face.italic ?? false) === italic);
  const pool = sameStyle.length > 0 ? sameStyle : faces;
  const high = (face: CustomFontFace) => face.maxWeight ?? face.weight;
  const inside = pool.find((face) => face.weight <= weight && weight <= high(face));
  if (inside) return inside;
  const lighter = pool.filter((face) => high(face) < weight).sort((a, b) => high(b) - high(a));
  const heavier = pool.filter((face) => face.weight > weight).sort((a, b) => a.weight - b.weight);
  if (weight >= 400 && weight <= 500) {
    return (
      heavier.find((face) => face.weight <= 500) ??
      lighter[0] ??
      heavier.find((face) => face.weight > 500)
    );
  }
  return weight < 400 ? (lighter[0] ?? heavier[0]) : (heavier[0] ?? lighter[0]);
}

/**
 * The course as a package carries it: only the custom fonts its text is drawn in, each with only
 * the faces a browser would draw its styles in (regular and bold, say, not every face of the
 * family), and only their files among its assets. A course without custom fonts is returned as
 * it is.
 */
export function withUsedFonts(course: Course): Course {
  const fonts = course.settings.customFonts;
  if (!fonts?.length) return course;
  const styles = usedFontStyles(course);
  const kept: CustomFont[] = [];
  for (const font of fonts) {
    const wanted = styles.get(font.family.toLowerCase());
    if (!wanted) continue;
    const chosen = new Set(
      wanted.map((style) => matchFace(font.faces, style.weight, style.italic)),
    );
    const faces = font.faces.filter((face) => chosen.has(face));
    kept.push(faces.length === font.faces.length ? font : { ...font, faces });
  }
  if (kept.length === fonts.length && kept.every((font, index) => font === fonts[index])) {
    return course;
  }
  const keep = new Set([
    ...kept.flatMap((font) => font.faces.map((face) => face.asset)),
    ...Object.values(course.settings.fontFiles ?? {}).map((file) => file.asset),
  ]);
  const dropped = new Set(
    fonts.flatMap((font) => font.faces.map((face) => face.asset)).filter((key) => !keep.has(key)),
  );
  const { customFonts: _all, ...settings } = course.settings;
  return {
    ...course,
    settings: kept.length ? { ...settings, customFonts: kept } : settings,
    assets: course.assets.filter((asset) => !dropped.has(asset.key)),
  };
}

/** The custom font a family names, if the course has one (names compared without case). */
export function customFont(course: Course, family: string): CustomFont | undefined {
  const wanted = family.trim().toLowerCase();
  return course.settings.customFonts?.find((font) => font.family.toLowerCase() === wanted);
}
