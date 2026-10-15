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
