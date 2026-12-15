import { LANGUAGES, type Language, type LocalizedText } from '@haoua/course-format';
import * as Y from 'yjs';
import { variantStrings } from './variant-values';

/**
 * A short localized string (title, alt text, choice text, label) is a Y.Map keyed by
 * language, so an author editing the English and a translator editing the Arabic of the
 * same field at the same time both keep their edits.
 */
export type YLocalized = Y.Map<string>;

export function localizedMap(values: Partial<LocalizedText> = {}): YLocalized {
  return new Y.Map(LANGUAGES.map((language) => [language, values[language] ?? '']));
}

export function readLocalized(map: Y.Map<unknown> | undefined): LocalizedText {
  const read = (language: Language) => {
    const value = map?.get(language);
    return typeof value === 'string' ? value : '';
  };
  // Dialects (ADR 0053): a variant's own text, where it has one.
  return { en: read('en'), ar: read('ar'), ...variantStrings(map) };
}
