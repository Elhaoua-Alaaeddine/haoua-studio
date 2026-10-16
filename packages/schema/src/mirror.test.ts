import type { Course } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { buildSampleCourse } from './sample';
import { createUndoManager } from './undo';

function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-16T00:00:00Z' });
  return { doc, course: new CourseDoc(doc) };
}

/** Each object's Arabic x, by name, on one slide. */
function arabicX(course: Course, slideIndex: number): Record<string, number> {
  const slide = course.slides[slideIndex];
  return Object.fromEntries(
    [slide?.base, ...(slide?.layers ?? [])]
      .flatMap((layer) => layer?.objects ?? [])
      .map((object) => [object.name, { ...object.geometry.base, ...object.geometry.ar }.x]),
  );
}

describe('mirror layout for Arabic', () => {
  it('reproduces the sample’s hand-made Arabic layout from scratch', () => {
    const { doc, course } = sample();
    const before = toCourseJson(doc);
    for (const slideId of course.slideIds()) {
      // Forget every Arabic position, then mirror.
      for (const layerId of [course.baseLayerId(slideId), ...course.layerIds(slideId)]) {
        for (const objectId of course.objectIds(slideId, layerId)) {
          course.clearGeometryOverride({ slideId, layerId, objectId }, 'ar');
        }
      }
      course.mirrorSlideForArabic(slideId, 1280);
    }
    const after = toCourseJson(doc);
    for (const index of [1, 2, 4]) {
      expect(arabicX(after, index)).toEqual(arabicX(before, index));
    }
  });

  it('moves a hotspot with the picture under it, not across the stage', () => {
    const { doc, course } = sample();
    const slideId = course.slideIds()[2] ?? '';
    course.mirrorSlideForArabic(slideId, 1280);
    const x = arabicX(toCourseJson(doc), 2);
    // Picture at 680, 520 wide: mirrored to 80. The hotspot sat 20 px inside it.
    expect(x['Email mockup']).toBe(80);
    expect(x['Sender hotspot']).toBe(100);
  });

  it('turns rotated objects the other way, in one undo step', () => {
    const { doc, course } = sample();
    const slideId = course.slideIds()[1] ?? '';
    const layerId = course.baseLayerId(slideId);
    const objectId = course.objectIds(slideId, layerId)[0] ?? '';
    course.setGeometry({ slideId, layerId, objectId }, { rotation: 15 });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const before = toCourseJson(doc);
    course.mirrorSlideForArabic(slideId, 1280);
    const title = toCourseJson(doc).slides[1]?.base.objects[0];
    expect(title?.geometry.ar).toEqual({ x: 80, rotation: -15 });
    undo.undo();
    expect(toCourseJson(doc)).toEqual(before);
  });
});
