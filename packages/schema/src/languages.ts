import type { Migration } from './migrations';

/**
 * Schema 16 (stage AC): a course can be set to one language (decision 59), and sound that went
 * in unconverted on a PC without Windows' media encoders is marked (decision 58). Both are new
 * optional fields: absent means both languages, and converted sound, as before, so nothing in
 * an older course changes.
 */
export const LANGUAGES_MIGRATION: Migration = {
  to: 16,
  description: 'Courses can be set to one language, and sound that went in unconverted is marked',
  migrate() {},
};
