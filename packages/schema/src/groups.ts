import type { Migration } from './migrations';

/**
 * Schema 18 (Phase 5, ADR 0041): groups, objects of their own kind that members name as their
 * `groupId`; tables; question banks and draw slides. A marker: an older app would show a
 * group's members loose, couldn't show a table, and would show bank questions as slides.
 */
export const GROUPS_MIGRATION: Migration = {
  to: 18,
  description:
    'Objects can be grouped, and shown, hidden and animated as one; tables; question banks',
  migrate() {},
};
