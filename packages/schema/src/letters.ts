import {
  type Course,
  courseLanguages,
  courseVariants,
  forLanguages,
  isAddedLanguage,
  isBaseLanguage,
  isLanguageChoiceSlide,
  type Language,
  type LanguageId,
  languageButtonFonts,
  languageButtons,
  languageFonts,
  languageLines,
  languageView,
  parentLanguage,
  plainText,
  type RichText,
  textFonts,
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

/** English's and Arabic's alphabets, as the font menu asks a font for them (stage AQ). */
const ALPHABETS: Record<Language, string> = {
  en: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  ar: 'ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي',
};

/**
 * Stage AQ (ADR 0060): the letters a font needs for a language, as the font menu sorts fonts:
 * English's or Arabic's alphabet (a dialect's language's), and for an added language every
 * letter its text and its name for learners use, each once. Nothing for a language the course
 * doesn't have.
 */
export function languageLetters(course: Course, id: LanguageId): string {
  const slot = parentLanguage(course, id);
  if (isBaseLanguage(id) || courseVariants(course).some((variant) => variant.id === id)) {
    return ALPHABETS[slot];
  }
  // A language being added, not in the course yet, asks for none.
  if (!isAddedLanguage(course, id)) return '';
  const seen = new Set<string>();
  const add = (text: string) => {
    for (const letter of text) if (/\p{L}/u.test(letter)) seen.add(letter);
  };
  // As a package with it plays it: its own words in its layout's place.
  const view = languageView(forLanguages(course, [id]), id);
  for (const row of translationRows(view)) add(rowText(row, slot));
  add(course.settings.languageNames?.[id] ?? '');
  return [...seen].sort().join('');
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
 * Text is checked against the fonts that draw it, all of them fonts the package carries (user,
 * 23 Dec 2026, ADR 0056): the language's own, its layout's course font, then every other
 * language's the package offers. A letter is listed only when none of them has it, so an Arabic
 * word in English text is fine in a package with Arabic and listed in an English-only one. A
 * button that chooses a language (ADR 0055) is drawn in that language's fonts first, in every
 * language the package offers, and a letter it lacks is listed under that language. Text shown
 * in every language (ADR 0059) is checked line by line, each in its own language's fonts.
 */
export function letterIssues(
  course: Course,
  coverage: (family: string) => Coverage | null = shippedFontCoverage,
): Issue[] {
  const languages = offered(course);
  const ids = new Set(languages.map((language) => language.id));
  /** Each language's words, with the fonts that draw them. */
  const texts = new Map<LanguageId, { text: string; fonts: string }[]>(
    languages.map((language) => [language.id, []]),
  );
  for (const language of languages) {
    const view = languageView(course, language.id);
    const fonts = textFonts(view, view.settings.fonts[language.slot]);
    const buttons = new Map(view.slides.map((slide) => [slide.id, languageButtons(slide)]));
    const buttonFonts = new Map(
      view.slides.map((slide) => [slide.id, languageButtonFonts(view, slide)]),
    );
    const lines = new Map(view.slides.map((slide) => [slide.id, languageLines(view, slide)]));
    // A package with one language skips its language choice slides, as the player does
    // (forCourseLanguages), unless that is all the course has.
    const unseen = new Set(
      languages.length === 1 && view.slides.length > 1
        ? view.slides.filter(isLanguageChoiceSlide).map((slide) => slide.id)
        : [],
    );
    for (const row of translationRows(view)) {
      if (row.field === 'altText' || (row.slideId && unseen.has(row.slideId))) continue;
      const text = rowText(row, language.slot);
      const at = row.slideId && row.objectId ? row.objectId : undefined;
      // Text shown in every language (ADR 0059): its line in this language, in its fonts.
      const shownLines =
        at && row.field === 'text' ? lines.get(row.slideId ?? '')?.get(at) : undefined;
      if (shownLines) {
        const line = shownLines.find((each) => each.id === language.id);
        if (line) texts.get(language.id)?.push({ text: plainText(line.content), fonts: line.font });
        continue;
      }
      const chosen = at ? buttons.get(row.slideId ?? '')?.get(at) : undefined;
      const drawn = at ? buttonFonts.get(row.slideId ?? '')?.get(at)?.font : undefined;
      if (chosen !== undefined && drawn && ids.has(chosen)) {
        texts.get(chosen)?.push({ text, fonts: drawn });
      } else texts.get(language.id)?.push({ text, fonts });
    }
  }
  const own = languageFonts(course);
  return languages.flatMap((language): Issue[] => {
    // A font whose letters aren't known (a font file that couldn't be read) isn't checked.
    if (!listCoverage(own[language.id] ?? language.font, coverage)) return [];
    const missing = new Set<string>();
    for (const each of texts.get(language.id) ?? []) {
      const shown = listCoverage(each.fonts, coverage);
      if (!shown) continue;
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
