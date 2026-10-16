import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

function withBox() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Body',
    rect: { x: 80, y: 170, width: 720, height: 220 },
    geometryOverrides: { ar: { x: 480 } },
  });
  const geometry = () => toCourseJson(doc).slides[0]?.base.objects[0]?.geometry;
  return { doc, course, address: { slideId, layerId, objectId }, geometry };
}

describe('editing geometry in one language', () => {
  it('changes what that language overrides there, everything else for both languages', () => {
    const { course, address, geometry } = withBox();
    course.editGeometry(address, 'ar', { x: 500, y: 200 });
    expect(geometry()).toEqual({
      base: { x: 80, y: 200, width: 720, height: 220, rotation: 0 },
      ar: { x: 500 },
    });
    course.editGeometry(address, 'en', { x: 90, width: 700 });
    expect(geometry()).toEqual({
      base: { x: 90, y: 200, width: 700, height: 220, rotation: 0 },
      ar: { x: 500 },
    });
  });

  it('is one undo step for a move that touches both', () => {
    const { doc, course, address, geometry } = withBox();
    const before = geometry();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.editGeometry(address, 'ar', { x: 1, y: 2 });
    expect(geometry()).not.toEqual(before);
    undo.undo();
    expect(geometry()).toEqual(before);
  });
});

describe('removeObject', () => {
  it('takes the object off its layer and out of the order', () => {
    const { doc, course, address } = withBox();
    course.removeObject(address);
    expect(toCourseJson(doc).slides[0]?.base.objects).toEqual([]);
    expect(course.objectIds(address.slideId, address.layerId)).toEqual([]);
  });
});
