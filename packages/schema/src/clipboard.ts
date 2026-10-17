import * as Y from 'yjs';
import { cloneWithIds, collectEntityIds } from './clone';
import type { CourseDoc } from './course-doc';
import { getEntity, getString, requireArray, requireEntity, type YEntity } from './roots';

/**
 * What was copied: a snapshot in a scratch document of its own, so it can be pasted after
 * the original changed or was deleted (cut), and pasted many times, each time with new IDs.
 * Within one project: pictures and variables it refers to are already there.
 */
export class CourseClip {
  private constructor(
    readonly kind: 'objects' | 'slides',
    private readonly doc: Y.Doc,
  ) {}

  /** The copied entities, in order. */
  get items(): YEntity[] {
    return this.doc.getArray<YEntity>('items').toArray();
  }

  static of(kind: 'objects' | 'slides', entities: YEntity[]): CourseClip {
    const doc = new Y.Doc();
    const items = doc.getArray<YEntity>('items');
    // Same IDs in the snapshot; fresh ones are made at paste time.
    items.push(entities.map((entity) => cloneWithIds(entity, new Map()) as YEntity));
    return new CourseClip(kind, doc);
  }
}

/** Fresh IDs for every entity inside `items`. */
function freshIds(course: CourseDoc, items: YEntity[]): Map<string, string> {
  return new Map(
    items.flatMap((item) => collectEntityIds(item)).map((id) => [id, course.newEntityId()]),
  );
}

export function copyObjects(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  objectIds: string[],
): CourseClip {
  // Keep the stacking order of the slide, whatever order they were picked in.
  const ordered = course.objectIds(slideId, layerId).filter((id) => objectIds.includes(id));
  return CourseClip.of(
    'objects',
    ordered.map((id) => course.object(slideId, layerId, id)),
  );
}

/**
 * Pastes copied objects on top of the layer, `offset` pixels down and right of where they
 * were (PowerPoint's nudge when pasting onto the same slide). Returns the new IDs.
 */
export function pasteObjects(
  course: CourseDoc,
  clip: CourseClip,
  slideId: string,
  layerId: string,
  offset: number,
): string[] {
  if (clip.kind !== 'objects') return [];
  return course.transact(() => {
    const layer = course.layer(slideId, layerId);
    const objects = requireEntity(layer, 'objects', 'objects');
    const order = requireArray<string>(layer, 'objectOrder', 'object order');
    const ids = freshIds(course, clip.items);
    const added: string[] = [];
    for (const item of clip.items) {
      // A copy not yet in a document can't be read: its new ID comes from the map.
      const id = ids.get(getString(item, 'id')) ?? course.newEntityId();
      const copy = cloneWithIds(item, ids) as YEntity;
      objects.set(id, copy);
      order.push([id]);
      if (offset) {
        const geometry = requireEntity(copy, 'geometry', 'object geometry');
        for (const key of ['base', 'en', 'ar']) {
          const rect = geometry.get(key) as { x?: number; y?: number } | undefined;
          if (!rect) continue;
          geometry.set(key, {
            ...rect,
            ...(rect.x !== undefined ? { x: rect.x + offset } : {}),
            ...(rect.y !== undefined ? { y: rect.y + offset } : {}),
          });
        }
      }
      added.push(id);
    }
    return added;
  });
}

export function copySlides(course: CourseDoc, slideIds: string[]): CourseClip {
  const ordered = course.slideIds().filter((id) => slideIds.includes(id));
  return CourseClip.of(
    'slides',
    ordered.map((id) => course.slide(id)),
  );
}

/**
 * Pastes copied slides after `afterSlideId` (at the end when null). A pasted question gets
 * the next reporting IDs, as a duplicate does. Returns the new slide IDs.
 */
export function pasteSlides(
  course: CourseDoc,
  clip: CourseClip,
  afterSlideId: string | null,
): string[] {
  if (clip.kind !== 'slides') return [];
  return course.transact(() => {
    const ids = freshIds(course, clip.items);
    let index =
      afterSlideId === null
        ? course.slideIds().length
        : course.slideIds().indexOf(afterSlideId) + 1;
    const added: string[] = [];
    for (const item of clip.items) {
      const id = ids.get(getString(item, 'id')) ?? course.newEntityId();
      course.insertSlideEntity(id, cloneWithIds(item, ids) as YEntity, index++);
      const question = getEntity(course.slide(id), 'question');
      if (question) course.renumberQuestion(id);
      added.push(id);
    }
    return added;
  });
}
