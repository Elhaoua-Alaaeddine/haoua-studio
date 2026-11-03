import type { Action, MotionPath, PathEasing, SlideTransition } from '@haoua/course-format';
import type { CourseDoc, ObjectAddress } from './course-doc';
import type { Migration } from './migrations';
import { getEntity, type YEntity } from './roots';

/**
 * Motion paths and slide transitions (stage R, ADR 0022). A path is stored with its object as a
 * plain value, like its animations; a "move along" action in a trigger starts it, so adding a
 * path also adds "When the timeline starts, move it along the path", as Storyline does.
 */

const EASINGS: readonly PathEasing[] = ['none', 'in', 'out', 'inOut'];
export const DEFAULT_PATH_MS = 2000;

/** Paths as stored, tolerating what another version wrote: unusable ones are left out. */
export function readPaths(value: unknown): MotionPath[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): MotionPath[] => {
    if (!item || typeof item !== 'object') return [];
    const path = item as Record<string, unknown>;
    if (typeof path.id !== 'string' || (path.shape !== 'line' && path.shape !== 'arc')) return [];
    const number = (key: string, fallback: number) =>
      typeof path[key] === 'number' && Number.isFinite(path[key])
        ? (path[key] as number)
        : fallback;
    return [
      {
        id: path.id,
        name: typeof path.name === 'string' ? path.name : '',
        shape: path.shape,
        dx: number('dx', 0),
        dy: number('dy', 0),
        bend: path.shape === 'arc' ? number('bend', 0) : 0,
        durationMs: Math.max(100, number('durationMs', DEFAULT_PATH_MS)),
        easing: EASINGS.find((easing) => easing === path.easing) ?? 'inOut',
        mirror: path.mirror !== false,
      },
    ];
  });
}

export function readTransition(value: unknown): SlideTransition | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { effect, durationMs } = value as Record<string, unknown>;
  if (effect !== 'fade') return undefined;
  return {
    effect,
    durationMs: typeof durationMs === 'number' && durationMs > 0 ? durationMs : 500,
  };
}

/**
 * A new path for an object: across towards the end side (the right in English; mirrored in
 * Arabic with its object) and, for an arc, bowing upwards. Started when the timeline starts.
 * Returns the path's ID.
 */
export function addMotionPath(
  course: CourseDoc,
  address: ObjectAddress,
  shape: MotionPath['shape'],
  options: { dx?: number; dy?: number; name?: string; start?: 'timeline' | null } = {},
): string {
  return course.transact(() => {
    const count = course.motionPaths(address).filter((path) => path.shape === shape).length + 1;
    const id = course.addMotionPath(address, {
      name: options.name ?? `${shape === 'line' ? 'Line' : 'Arc'} ${count}`,
      shape,
      dx: options.dx ?? 300,
      dy: options.dy ?? 0,
      bend: shape === 'arc' ? 100 : 0,
      durationMs: DEFAULT_PATH_MS,
      easing: 'inOut',
      mirror: true,
    });
    if (options.start !== null) {
      course.addTrigger(address.slideId, address.layerId, {
        event: { type: 'timelineStart' },
        actions: [{ type: 'movePath', objectId: address.objectId, pathId: id }],
      });
    }
    return id;
  });
}

/**
 * Removes a path and every "move along" it on the slide; a trigger left with nothing to do
 * goes too.
 */
export function removeMotionPath(course: CourseDoc, address: ObjectAddress, pathId: string): void {
  course.transact(() => {
    course.setMotionPaths(
      address,
      course.motionPaths(address).filter((path) => path.id !== pathId),
    );
    const { slideId } = address;
    for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
      const triggers = getEntity(course.layer(slideId, layerId), 'triggers');
      for (const triggerId of course.triggerIds(slideId, layerId)) {
        const trigger = triggers?.get(triggerId) as YEntity | undefined;
        const actions = (trigger?.get('actions') as Action[] | undefined) ?? [];
        const kept = actions.filter(
          (action) =>
            !(
              action.type === 'movePath' &&
              action.objectId === address.objectId &&
              action.pathId === pathId
            ),
        );
        if (kept.length === actions.length) continue;
        if (kept.length) course.updateTrigger(slideId, layerId, triggerId, { actions: kept });
        else course.removeTrigger(slideId, layerId, triggerId);
      }
    }
  });
}

/**
 * Schema 9 (stage R): objects keep motion paths and slides a transition, as plain values on
 * existing entities, and animations have more effects. Nothing older changes; the version
 * stops older apps from editing (and dropping) them.
 */
export const PATHS_MIGRATION: Migration = {
  to: 9,
  description: 'Objects have motion paths and more effects; slides have transitions',
  migrate() {},
};
