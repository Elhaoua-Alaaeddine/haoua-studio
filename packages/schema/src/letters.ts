import {
  type Course,
  choiceSlideFont,
  courseLanguages,
  isLanguageChoiceSlide,
  type Language,
  type LanguageId,
  languageButtons,
  languageFonts,
  languageView,
  plainText,
  type RichText,
} from '@haoua/course-format';
import type { Issue } from './check';
import { type Coverage, merge, missingLetters } from './font-coverage';
import vendored from './font-coverage.json';
import { type TranslationRow, translationRows } from './translation-table';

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

/** A row's words in `slot`, as plain text. */
function rowText(row: TranslationRow, slot: Language): string {
  return row.rich
    ? plainText((row.value as Record<Language, RichText>)[slot] ?? [])
    : ((row.value as Record<Language, string>)[slot] ?? '');
}

/**
 * Which letters a list of font families shows together (`Noto Nastaliq Urdu, Tajawal`), or null
 * when the first one's letters aren't known; a later one not known adds none.
 */
function listCoverage(
  list: string,
  coverage: (family: string) => Coverage | null,
): Coverage | null {
  const families = list
    .split(',')
    .map((family) => family.trim())
    .filter(Boolean);
  const first = families[0] ? coverage(families[0]) : null;
  if (!first) return null;
  return merge([first, ...families.slice(1).map((family) => coverage(family) ?? [])].flat());
}

/**
 * `coverage`: which letters a font family can show, or null when that isn't known (a font
 * file that couldn't be read): its language isn't checked then.
 *
 * Each language's text is checked against the fonts it is drawn in (stage AP): its own, then its
 * layout's course font. On a language choice slide (user, 23 Dec 2026) each button's words, in
 * every language the package offers, are checked against the fonts of the language it chooses,
 * which draw them; the slide's other text against the fonts of every language offered, which
 * draw it there.
 */
export function letterIssues(
  course: Course,
  coverage: (family: string) => Coverage | null = shippedFontCoverage,
): Issue[] {
  const languages = offered(course);
  const ids = new Set(languages.map((language) => language.id));
  const fonts = languageFonts(course);
  /** The text each language's fonts draw, and the fonts that draw the rest. */
  const texts = new Map<LanguageId, string[]>(languages.map((language) => [language.id, []]));
  const elsewhere: { language: LanguageId; text: string; fonts: string }[] = [];
  for (const language of languages) {
    const view = languageView(course, language.id);
    const choiceFont = choiceSlideFont(view, view.settings.fonts[language.slot]);
    const choices = view.slides.filter(isLanguageChoiceSlide);
    const buttons = new Map(choices.map((slide) => [slide.id, languageButtons(slide)]));
    // A package with one language skips its language choice slides, as the player does
    // (forCourseLanguages), unless that is all the course has.
    const unseen = new Set(
      languages.length === 1 && view.slides.length > 1 ? choices.map((slide) => slide.id) : [],
    );
    for (const row of translationRows(view)) {
      if (row.field === 'altText' || (row.slideId && unseen.has(row.slideId))) continue;
      const text = rowText(row, language.slot);
      const onChoice = row.slideId && row.objectId ? buttons.get(row.slideId) : undefined;
      const chosen = onChoice?.get(row.objectId ?? '');
      if (chosen !== undefined && ids.has(chosen)) texts.get(chosen)?.push(text);
      else if (onChoice) elsewhere.push({ language: language.id, text, fonts: choiceFont });
      else texts.get(language.id)?.push(text);
    }
  }
  return languages.flatMap((language): Issue[] => {
    const known = listCoverage(fonts[language.id] ?? language.font, coverage);
    if (!known) return [];
    const missing = new Set(missingLetters((texts.get(language.id) ?? []).join('\n'), known));
    for (const each of elsewhere) {
      if (each.language !== language.id) continue;
      const shown = listCoverage(each.fonts, coverage) ?? known;
      for (const letter of missingLetters(each.text, shown)) missing.add(letter);
    }
    const letters = [...missing];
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
