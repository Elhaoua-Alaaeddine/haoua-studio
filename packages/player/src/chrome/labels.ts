import {
  type Course,
  DEFAULT_PLAYER_LABELS,
  type Language,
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
  const template = override?.trim() ? override : DEFAULT_PLAYER_LABELS[language][key];
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}

/** A number in the chrome, in the course numerals for the language. */
export function chromeNumber(course: Course, language: Language, value: number): string {
  return new Intl.NumberFormat(numberLocale(language, course.settings.numerals)).format(value);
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
  const form = new Intl.PluralRules(language).select(minutes);
  const words = MINUTES[language][form] ?? MINUTES[language].other;
  return words.replace('{n}', chromeNumber(course, language, minutes));
}
