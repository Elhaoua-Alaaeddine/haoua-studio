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

describe('object fields and style', () => {
  it('change plain fields the object type has', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const layerId = course.baseLayerId(slideId);
    const objectId = course.addObject(slideId, layerId, {
      type: 'image',
      name: 'Mockup',
      rect: { x: 0, y: 0, width: 400, height: 300 },
      media: { base: 'a.png' },
    });
    const address = { slideId, layerId, objectId };
    course.setObjectFields(address, {
      name: 'Email mockup',
      fit: 'cover',
      crop: { x: 0.1, y: 0, width: 0.8, height: 1 },
      decorative: true,
    });
    const image = toCourseJson(doc).slides[0]?.base.objects[0];
    expect(image).toMatchObject({
      name: 'Email mockup',
      fit: 'cover',
      crop: { x: 0.1, y: 0, width: 0.8, height: 1 },
      decorative: true,
    });
    expect(() => course.setObjectFields(address, { shape: 'ellipse' })).toThrow(
      'A image object has no shape.',
    );
  });

  it('change only the style fields given', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const layerId = course.baseLayerId(slideId);
    const objectId = course.addObject(slideId, layerId, {
      type: 'button',
      name: 'Next',
      rect: { x: 0, y: 0, width: 200, height: 60 },
    });
    course.setStyle({ slideId, layerId, objectId }, { fill: '#B91C1C', text: { size: 30 } });
    expect(toCourseJson(doc).slides[0]?.base.objects[0]).toMatchObject({
      style: { fill: '#B91C1C', cornerRadius: 8, text: { size: 30, color: '#FFFFFF' } },
    });
  });
});
