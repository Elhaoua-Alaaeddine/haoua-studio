import {
  type Course,
  DEFAULT_PLAYER_LABELS,
  type Language,
  labelLanguage,
  type PlayerLabel,
} from '@haoua/course-format';
import { numberLocale } from '../render/format';

/** A chrome label: the course's override if it has one, else the built-in text. */
export function label(
  course: Course,
  language: Language,
  key: PlayerLabel,
  values: Record<string, string> = {},
): string {
  const override = course.settings.labels[language]?.[key];
  // An added language shows the English or the Arabic labels, as the author chose (ADR 0053).
  const words = labelLanguage(course, language);
  const template = override?.trim() ? override : DEFAULT_PLAYER_LABELS[words][key];
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

/** A number in the chrome, in the course numerals for the language. */
export function chromeNumber(course: Course, language: Language, value: number): string {
  return new Intl.NumberFormat(
    numberLocale(language, course.settings.numerals, course.settings.digits?.[language]),
  ).format(value);
}

/**
 * Words for each plural form, by Intl.PluralRules (ADR 0043). Arabic, as the native speaker set
 * it: 1 is دقيقة واحدة, 2 is دقيقتان, 3 to 10 take دقائق and 11 and up دقيقة.
 */
const MINUTES: Record<Language, Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }> =
  {
    en: { one: '{n} minute', other: '{n} minutes' },
    ar: { one: 'دقيقة واحدة', two: 'دقيقتان', few: '{n} دقائق', other: '{n} دقيقة' },
  };

/** A number of minutes in words, in the course numerals: "1 minute", "دقيقتان", "٥ دقائق". */
export function minutesInWords(course: Course, language: Language, minutes: number): string {
  const own = labelLanguage(course, language);
  const form = new Intl.PluralRules(own).select(minutes);
  const words = MINUTES[own][form] ?? MINUTES[own].other;
  return words.replace('{n}', chromeNumber(course, language, minutes));
}
