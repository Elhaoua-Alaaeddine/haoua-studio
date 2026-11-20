import { resolveGeometry } from '@haoua/course-format';
import { CourseDoc, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { insertObject, nextName, placeNew } from './insert-objects';

const stage = { width: 1280, height: 720 };

function emptySlide() {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc, { newId: sequentialIds('i') });
  course.initialize({ title: { en: 'Course' } });
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const objects = () => toCourseJson(doc).slides[0]?.base.objects ?? [];
  const existing = () =>
    objects().map((object) => ({ object, rect: resolveGeometry(object.geometry, 'en') }));
  return { course, slideId, layerId, objects, existing };
}

describe('inserting objects', () => {
  it('puts each kind in the middle of the stage with a numbered name', () => {
    const { course, slideId, layerId, objects, existing } = emptySlide();
    for (const kind of ['text', 'rectangle', 'ellipse', 'button', 'hotspot'] as const) {
      insertObject(course, slideId, layerId, kind, stage, existing());
    }
    expect(objects().map((o) => [o.type, o.name])).toEqual([
      ['text', 'Text box 1'],
      ['shape', 'Rectangle 1'],
      ['shape', 'Ellipse 1'],
      ['button', 'Button 1'],
      ['hotspot', 'Hotspot 1'],
    ]);
    const ellipse = objects()[2];
    expect(ellipse?.type === 'shape' && ellipse.shape).toBe('ellipse');
    expect(ellipse?.geometry.base).toMatchObject({ x: 540, y: 260, width: 200, height: 200 });
  });

  it('steps a repeated insert down and right, and numbers it next', () => {
    const { course, slideId, layerId, objects, existing } = emptySlide();
    insertObject(course, slideId, layerId, 'button', stage, existing());
    insertObject(course, slideId, layerId, 'button', stage, existing());
    const [first, second] = objects();
    expect(second?.name).toBe('Button 2');
    // A button goes clear of what is there (stage AC): under the first, not on top of it.
    expect(second?.geometry.base.x).toBe(first?.geometry.base.x);
    expect(second?.geometry.base.y).toBe(
      (first?.geometry.base.y ?? 0) + (first?.geometry.base.height ?? 0) + 24,
    );
  });

  it('places and names without clashes', () => {
    expect(placeNew({ width: 100, height: 100 }, stage, [])).toEqual({
      x: 590,
      y: 310,
      width: 100,
      height: 100,
    });
    expect(nextName('hotspot', ['Hotspot 1', 'Hotspot 3'])).toBe('Hotspot 2');
  });
});
