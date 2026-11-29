import { describe, expect, it } from 'vitest';
import { copyObjects, pasteObjects } from './clipboard';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Groups (Phase 5, stage 5A3, ADR 0041): one level, shown, hidden and animated as one.

function slideWithThree() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const add = (name: string, x: number, y: number) =>
    course.addObject(slideId, layerId, {
      type: 'shape',
      name,
      rect: { x, y, width: 100, height: 50 },
    });
  const a = add('A', 100, 100);
  const b = add('B', 300, 200);
  const c = add('C', 600, 400);
  const objects = () => toCourseJson(doc).slides.find((s) => s.id === slideId)?.base.objects ?? [];
  return { doc, course, slideId, layerId, a, b, c, objects };
}

describe('groups', () => {
  it('group objects into one around them, with their stacking kept together', () => {
    const { course, slideId, layerId, a, c, objects } = slideWithThree();
    const group = course.groupObjects(slideId, layerId, [a, c]);
    const json = objects();
    const drawn = json.find((o) => o.id === group);
    expect(drawn?.type).toBe('group');
    expect(drawn?.geometry.base).toMatchObject({ x: 100, y: 100, width: 600, height: 350 });
    expect(json.filter((o) => o.groupId === group).map((o) => o.name)).toEqual(['A', 'C']);
    // The members sit right under their group, in their order.
    const order = json.map((o) => o.name);
    expect(order.indexOf('A')).toBe(order.indexOf(drawn?.name ?? '') - 2);
    expect(order.indexOf('C')).toBe(order.indexOf(drawn?.name ?? '') - 1);
  });

  it('refuse fewer than two objects, a group, and objects in a scrolling panel', () => {
    const { course, slideId, layerId, a, b } = slideWithThree();
    expect(() => course.groupObjects(slideId, layerId, [a])).toThrow();
    const group = course.groupObjects(slideId, layerId, [a, b]);
    const c = course.addObject(slideId, layerId, {
      type: 'shape',
      name: 'D',
      rect: { x: 0, y: 0, width: 10, height: 10 },
    });
    expect(() => course.groupObjects(slideId, layerId, [group, c])).toThrow();
    const panel = course.addObject(slideId, layerId, {
      type: 'panel',
      name: 'P',
      rect: { x: 0, y: 0, width: 400, height: 400 },
    });
    const inside = course.addObject(slideId, layerId, {
      type: 'text',
      name: 'In',
      rect: { x: 10, y: 10, width: 50, height: 50 },
      panelId: panel,
    });
    expect(() => course.groupObjects(slideId, layerId, [inside, c])).toThrow();
  });

  it('move and resize their members, in each language, and follow a member moved alone', () => {
    const { course, slideId, layerId, a, c, objects } = slideWithThree();
    const group = course.groupObjects(slideId, layerId, [a, c]);
    const address = { slideId, layerId, objectId: group };
    course.editGeometry(address, 'en', { x: 150, y: 120 });
    const rect = (id: string) => objects().find((o) => o.id === id)?.geometry.base;
    expect(rect(a)).toMatchObject({ x: 150, y: 120 });
    expect(rect(c)).toMatchObject({ x: 650, y: 420 });
    // Twice as wide and tall from its top-left: members scale with it.
    course.editGeometry(address, 'en', { width: 1200, height: 700 });
    expect(rect(a)).toMatchObject({ x: 150, y: 120, width: 200, height: 100 });
    expect(rect(c)).toMatchObject({ x: 1150, y: 720, width: 200, height: 100 });
    // A member moved on its own: the group fits around its members again.
    course.editGeometry({ slideId, layerId, objectId: a }, 'en', { x: 50, y: 20 });
    expect(rect(group)).toMatchObject({ x: 50, y: 20 });
  });

  it('ungroup into their members, as they were; delete and copy with their members', () => {
    const { doc, course, slideId, layerId, a, b, c, objects } = slideWithThree();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const group = course.groupObjects(slideId, layerId, [a, b]);
    course.ungroup({ slideId, layerId, objectId: group });
    expect(objects().some((o) => o.type === 'group')).toBe(false);
    expect(objects().every((o) => o.groupId === undefined)).toBe(true);
    undo.undo();
    expect(objects().filter((o) => o.groupId === group)).toHaveLength(2);

    // Copying the group copies its members; pasting keeps them grouped.
    const clip = copyObjects(course, slideId, layerId, [group]);
    const pasted = pasteObjects(course, clip, slideId, layerId, 20).ids;
    expect(pasted).toHaveLength(3);
    const copy = objects().find((o) => o.type === 'group' && o.id !== group);
    expect(objects().filter((o) => o.groupId === copy?.id)).toHaveLength(2);

    course.removeObject({ slideId, layerId, objectId: group });
    expect(objects().map((o) => o.id)).not.toContain(a);
    expect(objects().map((o) => o.id)).toContain(c);
  });
});

describe('schema 18', () => {
  it('brings a schema 17 course up to 18, changing nothing in it', async () => {
    const { GROUPS_MIGRATION } = await import('./groups');
    const { doc } = newTestCourse();
    const before = JSON.stringify(toCourseJson(doc));
    GROUPS_MIGRATION.migrate(doc);
    expect(GROUPS_MIGRATION.to).toBe(18);
    expect(JSON.stringify(toCourseJson(doc))).toBe(before);
  });
});

describe('arranging a group', () => {
  it('takes its members along, still right under it', () => {
    const { course, slideId, layerId, a, b, objects } = slideWithThree();
    const group = course.groupObjects(slideId, layerId, [a, b]);
    course.arrangeObject({ slideId, layerId, objectId: group }, 'back');
    expect(objects().map((o) => o.name)).toEqual(['A', 'B', 'Group 1', 'C']);
  });
});
