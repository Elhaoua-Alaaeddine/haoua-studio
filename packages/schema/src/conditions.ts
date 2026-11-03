import type { Migration } from './migrations';

/**
 * Schema 11 (stage T, ADR 0024): conditions can test an object's state, a trigger can need any
 * of its conditions instead of all, and "a variable changes" is a trigger event. All plain
 * values on existing triggers; the version stops older apps, which would read every condition
 * as a variable and every list as "all of these", from editing them.
 */
export const CONDITIONS_MIGRATION: Migration = {
  to: 11,
  description: 'Triggers can test object states, and need any or all of their conditions',
  migrate() {},
};
