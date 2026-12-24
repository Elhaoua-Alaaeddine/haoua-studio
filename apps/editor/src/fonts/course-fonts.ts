import {
  addedLanguages,
  type Course,
  type CustomFont,
  type CustomFontFace,
  type LanguageId,
} from '@haoua/course-format';
import {
  type CourseDoc,
  type Coverage,
  missingLetters,
  NOTO_FONTS,
  notoFontsFor,
  shippedFontCoverage,
} from '@haoua/schema';
import { t } from '../i18n';
import type { ImportedFont, InstalledFont } from '../platform/platform';
import { FONTS } from '../settings/fonts';

/**
 * Custom fonts (stage AQ, ADR 0060): what the font menu lists and what picking a font from this
 * computer or a font file does to the course.
 */

/** Every font Haoua ships: the course fonts and the Noto fonts for added languages. */
const SHIPPED = new Set(
  [...FONTS.en, ...FONTS.ar, ...NOTO_FONTS.map((font) => font.family)].map((family) =>
    family.toLowerCase(),
  ),
);

/** Whether Haoua ships a font of this family (names compared without case). */
export function isShipped(family: string): boolean {
  return SHIPPED.has(family.trim().toLowerCase());
}

/**
 * The fonts Haoua ships that a menu for `language` offers: an added language's Noto fonts too,
 * by its tag (`tag`: a language being added, not in the course yet).
 */
export function shippedFamilies(course: Course, language: LanguageId, tag?: string): string[] {
  const added = tag ?? addedLanguages(course).find((each) => each.id === language)?.tag;
  // Its own script's fonts first: Urdu's Nastaliq leads.
  const families = [...(added ? notoFontsFor(added).map((f) => f.family) : []), ...FONTS.en];
  return [...new Set(families)];
}

/** The face a family's plain text is drawn in: upright, weight nearest 400. */
export function regularFace(font: CustomFont): CustomFontFace {
  const distance = (face: CustomFontFace) =>
    face.maxWeight !== undefined && face.weight <= 400 && face.maxWeight >= 400
      ? 0
      : Math.abs(face.weight - 400);
  return [...font.faces].sort(
    (a, b) => Number(a.italic ?? false) - Number(b.italic ?? false) || distance(a) - distance(b),
  )[0] as CustomFontFace;
}

/**
 * The family name a font gets in the course: its own, unless Haoua ships a font of that name
 * (Lato, say), which the course would then draw instead: "Lato (own copy)".
 */
export function courseFamily(family: string): string {
  return SHIPPED.has(family.trim().toLowerCase()) ? t('fonts.ownCopy', { family }) : family;
}

/**
 * A font copied into the project, now one of the course's own (its files registered as assets),
 * in one step of the caller's. Returns the family the course knows it by.
 */
export function addImportedFont(course: CourseDoc, font: ImportedFont): string {
  const family = courseFamily(font.family);
  course.transact(() => {
    for (const face of font.faces) course.registerAsset(face.asset);
    course.addCustomFont(customFontOf(font, family));
  });
  return family;
}

/** An imported font as the course keeps it. */
export function customFontOf(font: ImportedFont, family = courseFamily(font.family)): CustomFont {
  return {
    family,
    faces: font.faces.map((face) => ({
      asset: face.asset.key,
      weight: face.weightRange?.[0] ?? face.weight,
      ...(face.weightRange && face.weightRange[1] > face.weightRange[0]
        ? { maxWeight: face.weightRange[1] }
        : {}),
      ...(face.italic ? { italic: true as const } : {}),
    })),
  };
}

/** One font the menu lists. */
export interface ListedFont {
  family: string;
  /** On this computer, not yet in the course. */
  installed: boolean;
}

export interface FontGroups {
  /** The course's fonts that have the language's letters (or whose letters aren't known yet). */
  course: ListedFont[];
  /** This computer's fonts that have them, those the course has already left out. */
  computer: ListedFont[];
  /** The course's, then this computer's, that lack some of them. */
  missing: ListedFont[];
}

/**
 * The font menu's groups for a language that needs `letters`: `courseFonts` with their letters
 * where known (null: not known, listed as fitting), then `installed`, by name.
 */
export function groupFonts(
  courseFonts: ReadonlyArray<{ family: string; coverage: Coverage | null }>,
  installed: readonly InstalledFont[],
  language: LanguageId,
  letters: string,
): FontGroups {
  const groups: FontGroups = { course: [], computer: [], missing: [] };
  const taken = new Set(courseFonts.map((font) => font.family.toLowerCase()));
  for (const { family, coverage } of courseFonts) {
    const lacks = coverage !== null && missingLetters(letters, coverage).length > 0;
    (lacks ? groups.missing : groups.course).push({ family, installed: false });
  }
  const computerMissing: ListedFont[] = [];
  for (const font of installed) {
    if (taken.has(font.family.toLowerCase())) continue;
    const listed = { family: font.family, installed: true };
    (font.missing.includes(language) ? computerMissing : groups.computer).push(listed);
  }
  groups.missing.push(...computerMissing);
  return groups;
}

/** The course's fonts for a menu: those Haoua ships for it, then the course's own. */
export function courseFontList(
  course: Course,
  language: LanguageId,
  customCoverage: ReadonlyMap<string, Coverage | null> | null,
  tag?: string,
): Array<{ family: string; coverage: Coverage | null }> {
  return [
    ...shippedFamilies(course, language, tag).map((family) => ({
      family,
      coverage: shippedFontCoverage(family),
    })),
    ...(course.settings.customFonts ?? []).map((font) => ({
      family: font.family,
      coverage: customCoverage?.get(font.family) ?? null,
    })),
  ];
}
