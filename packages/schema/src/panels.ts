import type { Migration } from './migrations';

/**
 * Scrolling panels (stage S, ADR 0023): a new object type, and objects that name the panel they
 * sit in, both on existing entities. Older courses need no change; the version stops older
 * apps from editing a course that has them, which they would show without the scrolling.
 */
export const PANELS_MIGRATION: Migration = {
  to: 10,
  description: 'Slides can have scrolling panels',
  migrate() {},
};
