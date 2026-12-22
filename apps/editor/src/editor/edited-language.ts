import {
  addedLanguages,
  type Course,
  courseLanguages,
  forLanguages,
  isBaseLanguage,
  LANGUAGES,
  type LanguageId,
  languageOf,
  languageView,
  type TextDirection,
} from '@haoua/course-format';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from '../translation/gaps';

/** The course's languages, English, Arabic and added ones, without their dialects. */
export function courseLanguageIds(course: Course): LanguageId[] {
  return [...courseLanguages(course), ...addedLanguages(course).map((language) => language.id)];
}

/**
 * The course as the editor shows it in `id`, as a package offering it plays it (ADR 0053):
 * English and Arabic as they are; a dialect's own words in its language's place; an added
 * language's own words, digits, labels and font in the layout of its direction, never another
 * language's words. Every other language stays, so the language choice slide keeps its buttons.
 */
export function courseIn(course: Course, id: LanguageId): Course {
  if (isBaseLanguage(id)) return course;
  const language = languageOf(course, id);
  const offered = forLanguages(course, [
    id,
    ...courseLanguageIds(course).filter((each) => each !== language),
  ]);
  return isBaseLanguage(language) ? offered : languageView(offered, language);
}

/** A language whose words a panel has a field for. */
export interface TextLanguage {
  id: LanguageId;
  /** Its name for authors: English, Arabic, Urdu. */
  name: string;
  dir: TextDirection;
}

/**
 * The languages panels show a field for, each with its own words: English, Arabic, then each
 * added language (ADR 0053). A dialect's words are changed on the stage and in Translations.
 */
export function textLanguages(course: Course): TextLanguage[] {
  return [
    ...LANGUAGES.map((id) => ({
      id,
      name: t(LANGUAGE_NAMES[id]),
      dir: (id === 'ar' ? 'rtl' : 'ltr') as TextDirection,
    })),
    ...addedLanguages(course).map((language) => ({
      id: language.id,
      name: language.name,
      dir: language.direction,
    })),
  ];
}

/** A language's own value in a per-language map, or `empty`: never another language's. */
export function textIn<T>(values: object | undefined, id: LanguageId, empty: T): T {
  const own = (values as Record<string, T | undefined> | undefined)?.[id];
  return own ?? empty;
}
