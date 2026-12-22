import type {
  Language,
  Numerals,
  VariableFormat,
  VariableType,
  VariableValue,
} from '@haoua/course-format';

/** Words for true and false when a boolean variable is shown in text. */
const BOOLEAN_WORDS: Record<Language, [string, string]> = {
  en: ['True', 'False'],
  ar: ['صح', 'خطأ'],
};

/**
 * The numbering system for a language. The course setting picks Western or Arabic-Indic
 * digits for Arabic; English always uses Western digits. An added language played in their
 * place has digits of its own (ADR 0053), such as `arabext` for Urdu or `deva` for Hindi.
 */
export function numberingFor(language: Language, numerals: Numerals, digits?: string): string {
  if (digits) return digits;
  return language === 'ar' ? numerals : 'latn';
}

/** Always pass an explicit -u-nu- extension; locale defaults differ between browsers. */
export function numberLocale(language: Language, numerals: Numerals, digits?: string): string {
  return `${language}-u-nu-${numberingFor(language, numerals, digits)}`;
}

/**
 * The text shown for a variable inside text. Percent values run from 0 to 100; the sign
 * comes from Intl, so it is part of the isolated value.
 */
export function formatVariable(
  value: VariableValue | undefined,
  type: VariableType | undefined,
  format: VariableFormat | undefined,
  language: Language,
  numerals: Numerals,
  /** An added language's (ADR 0053): its digits, and the language of its words. */
  own: { digits?: string; words?: Language } = {},
): string {
  if (value === undefined) return '';
  if (type === 'boolean' || typeof value === 'boolean') {
    const [yes, no] = BOOLEAN_WORDS[own.words ?? language];
    return value === true ? yes : no;
  }
  if (typeof value === 'number') {
    const locale = numberLocale(language, numerals, own.digits);
    if (format === 'percent') {
      return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
        value / 100,
      );
    }
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  }
  return String(value);
}
