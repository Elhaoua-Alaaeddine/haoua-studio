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

/** A text's own fonts (`marks.font`), anywhere in `value`. */
function collectMarks(value: unknown, used: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectMarks(item, used);
  } else if (value && typeof value === 'object') {
    const marks = (value as { marks?: { font?: unknown } }).marks;
    if (marks && typeof marks.font === 'string') addFamilies(used, marks.font);
    for (const child of Object.values(value)) collectMarks(child, used);
  }
}

/**
 * The font families a course's text can be drawn in, lower-cased: the font of each language it
 * offers and of their labels, and every text's own font. The same rule as the packager's
 * `used_families`, which picks the fonts Haoua ships for a package.
 */
export function usedFontFamilies(course: Course): Set<string> {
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
  collectMarks(course.slides, used);
  collectMarks(course.banks, used);
  collectMarks(course.background, used);
  return used;
}

/**
 * The course as a package carries it: only the custom fonts its text is drawn in, and only
 * their files among its assets. A course without custom fonts is returned as it is.
 */
export function withUsedFonts(course: Course): Course {
  const fonts = course.settings.customFonts;
  if (!fonts?.length) return course;
  const used = usedFontFamilies(course);
  const kept = fonts.filter((font) => used.has(font.family.toLowerCase()));
  if (kept.length === fonts.length) return course;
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
