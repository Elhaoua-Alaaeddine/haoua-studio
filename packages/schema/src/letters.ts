import {
  type Course,
  courseLanguages,
  type Language,
  type LanguageId,
  languageView,
  plainText,
  type RichText,
} from '@haoua/course-format';
import type { Issue } from './check';
import { type Coverage, missingLetters } from './font-coverage';
import vendored from './font-coverage.json';
import { translationRows } from './translation-table';

/**
 * Letters the fonts can't show (ADR 0053), before publishing: for each language a package
 * offers, the letters of its text that the font it is drawn in has no shape for, which an LMS
 * computer without such a font would show as empty boxes. A warning each, naming the letters.
 */

const VENDORED = vendored as unknown as Record<string, Coverage>;

/** Which letters one of the fonts Haoua ships can show, or null for any other font. */
export function shippedFontCoverage(family: string): Coverage | null {
  return VENDORED[family] ?? null;
}

/** A language the package offers: its id, the layout its text sits in, and its font. */
interface Offered {
  id: LanguageId;
  slot: Language;
  font: string;
}

function offered(course: Course): Offered[] {
  const languages = course.settings.packageLanguages;
  if (languages) return languages.map(({ id, slot, font }) => ({ id, slot, font }));
  return courseLanguages(course).map((language) => ({
    id: language,
    slot: language,
    font: course.settings.fonts[language],
  }));
}

/** Every letter of the text learners read in `slot`, the course seen in that language. */
function textIn(course: Course, slot: Language): string {
  return translationRows(course)
    .filter((row) => row.field !== 'altText')
    .map((row) =>
      row.rich
        ? plainText((row.value as Record<Language, RichText>)[slot] ?? [])
        : ((row.value as Record<Language, string>)[slot] ?? ''),
    )
    .join('\n');
}

/**
 * `coverage`: which letters a font family can show, or null when that isn't known (a font
 * file that couldn't be read): its language isn't checked then.
 */
export function letterIssues(
  course: Course,
  coverage: (family: string) => Coverage | null = shippedFontCoverage,
): Issue[] {
  return offered(course).flatMap((language): Issue[] => {
    const known = coverage(language.font);
    if (!known) return [];
    const letters = missingLetters(textIn(languageView(course, language.id), language.slot), known);
    return letters.length
      ? [
          {
            severity: 'warning',
            code: 'lettersNotShown',
            language: language.id,
            detail: `${language.font}|${letters.join(' ')}`,
          },
        ]
      : [];
  });
}
