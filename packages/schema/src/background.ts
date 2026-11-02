import * as Y from 'yjs';
import type { Migration } from './migrations';
import { type CourseRoots, EntityView, type YEntity } from './roots';

/**
 * The course background (stage Q, ADR 0021; the user's slide-master replacement, 3 Nov): a
 * layer shown behind every slide, with pictures, shapes in colour roles and logo slots, so a
 * client's logo and brand bar appear on every slide once a profile is applied. A slide can
 * hide it.
 *
 * Its objects live in two top-level types of their own, as segments do (ADR 0017), so older
 * courses need no change and two devices can't collide creating it. The editor reaches it as
 * a slide with this ID, through the same object methods as any slide's base layer.
 */
export const BACKGROUND_ID = 'background';

export const BACKGROUND_MIGRATION: Migration = {
  to: 8,
  description: 'Courses can have a background behind every slide',
  migrate() {},
};

/** The background as a slide: a base layer holding its objects, and no other layers. */
export function backgroundSlide(roots: CourseRoots): YEntity {
  const base = new EntityView(
    new Map<string, unknown>([
      ['id', BACKGROUND_ID],
      ['name', ''],
      ['objects', roots.backgroundObjects],
      ['objectOrder', roots.backgroundOrder],
      // The background has no triggers and no timeline.
      ['triggers', new Y.Map()],
      ['triggerOrder', new Y.Array()],
    ]),
  );
  return new EntityView(
    new Map<string, unknown>([
      ['id', BACKGROUND_ID],
      ['kind', 'content'],
      ['base', base],
      ['layers', new Y.Map()],
      ['layerOrder', new Y.Array()],
    ]),
  ) as unknown as YEntity;
}

/** The background's layer entity, for reading. */
export function backgroundLayer(roots: CourseRoots): YEntity {
  return backgroundSlide(roots).get('base') as YEntity;
}
