import { isBaseLanguage, type Language, type LanguageId } from '@haoua/course-format';
import type { GapField, TranslationGap } from '@haoua/schema';
import { t } from '../i18n';

export const LANGUAGE_NAMES: Record<Language, Parameters<typeof t>[0]> = {
  en: 'language.en',
  ar: 'language.ar',
};

/**
 * A language's name for authors: English and Arabic in the editor's words; a dialect or added
 * language by the name the course gives it (ADR 0053), else the browser's own English name for
 * its code, else the code.
 */
export function languageNameOf(id: string, names: Readonly<Record<string, string>> = {}): string {
  if (id === 'en' || id === 'ar') return t(LANGUAGE_NAMES[id]);
  if (names[id]) return names[id];
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(id) ?? id;
  } catch {
    return id;
  }
}

/** Short tags for the slide list: EN, AR. */
export const SHORT_NAMES: Record<Language, Parameters<typeof t>[0]> = {
  en: 'language.shortEn',
  ar: 'language.shortAr',
};

const FIELD_NAMES: Record<GapField, Parameters<typeof t>[0]> = {
  courseTitle: 'gaps.courseTitle',
  slideTitle: 'gaps.slideTitle',
  text: 'gaps.text',
  altText: 'gaps.altText',
  choice: 'gaps.choice',
  picture: 'gaps.picture',
};

/**
 * The languages a slide still needs something in: English and Arabic first, then added
 * languages in the course's order (stage AP).
 */
export function slideNeeds(gaps: TranslationGap[], slideId: string): LanguageId[] {
  const languages = new Set(gaps.filter((g) => g.slideId === slideId).map((g) => g.missing));
  return [
    ...[...languages].filter(isBaseLanguage).sort(),
    ...[...languages].filter((id) => !isBaseLanguage(id)),
  ];
}

/** A language's tag on the slide list: EN, AR, or an added language's code, UR (stage AP). */
export function shortName(id: LanguageId): string {
  return isBaseLanguage(id) ? t(SHORT_NAMES[id]) : (id.split('-')[0] ?? id).toUpperCase();
}

/** The gaps of one object in one language. */
export function objectGaps(
  gaps: TranslationGap[],
  objectId: string,
  language: LanguageId,
): TranslationGap[] {
  return gaps.filter((g) => g.objectId === objectId && g.missing === language);
}

/** "No Arabic text yet, no Arabic alt text yet", for a marker's tooltip and screen readers. */
export function describeGaps(gaps: TranslationGap[]): string {
  return gaps
    .map((gap) => t(FIELD_NAMES[gap.field], { language: languageNameOf(gap.missing) }))
    .join(', ');
}
