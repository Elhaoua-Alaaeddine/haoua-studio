import type { Course, Slide } from '@haoua/course-format';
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
  const course = new CourseDoc(doc, { newId: sequentialIds('d') });
  return { doc, course };
}

/** Every ID a slide uses for its own objects, layers and triggers. */
function ownIds(slide: Slide): string[] {
  return [slide.base, ...slide.layers].flatMap((layer) => [
    layer.id,
    ...layer.objects.map((object) => object.id),
    ...layer.triggers.map((trigger) => trigger.id),
  ]);
}

function slideAt(course: Course, index: number): Slide {
  const slide = course.slides[index];
  if (!slide) throw new Error(`no slide ${index}`);
  return slide;
}

describe('duplicateSlide', () => {
  it('puts the copy right after the original, with new IDs and the same content', () => {
    const { doc, course } = sample();
    const before = toCourseJson(doc);
    const original = slideAt(before, 2);
    const copyId = course.duplicateSlide(original.id);

    const after = toCourseJson(doc);
    expect(after.slides.map((slide) => slide.id)).toEqual([
      ...before.slides.slice(0, 3).map((slide) => slide.id),
      copyId,
      ...before.slides.slice(3).map((slide) => slide.id),
    ]);
    const copy = slideAt(after, 3);
    expect(ownIds(copy).some((id) => ownIds(original).includes(id))).toBe(false);
    // Same text in both languages, same layout, same layers.
    const strip = (slide: Slide) => JSON.stringify(slide).replace(/"[sd]\d{11}"/g, '"ID"');
    expect(strip(copy)).toBe(strip(original));
    expect(slideAt(after, 2)).toEqual(original);
  });

  it('points the copy’s triggers at the copy’s own hotspot and layer', () => {
    const { doc, course } = sample();
    const original = slideAt(toCourseJson(doc), 2);
    course.duplicateSlide(original.id);
    const copy = slideAt(toCourseJson(doc), 3);
    const hotspot = copy.base.objects.find((object) => object.type === 'hotspot');
    const sender = copy.layers.find((layer) => layer.name === 'Sender');
    const trigger = copy.base.triggers.find(
      (t) => t.event.type === 'click' && t.event.target.kind === 'object',
    );
    expect(trigger?.event).toEqual({
      type: 'click',
      target: { kind: 'object', objectId: hotspot?.id },
    });
    expect(trigger?.actions).toContainEqual({ type: 'showLayer', layerId: sender?.id });
  });

  it('gives a copied question the next reporting IDs and its own feedback layers', () => {
    const { doc, course } = sample();
    const original = slideAt(toCourseJson(doc), 3);
    course.duplicateSlide(original.id);
    const copy = slideAt(toCourseJson(doc), 4);
    expect(copy.question?.reportingId).toBe('Q02');
    expect(copy.question?.choices.map((choice) => choice.reportingId)).toEqual([
      'Q02_A',
      'Q02_B',
      'Q02_C',
      'Q02_D',
    ]);
    expect(copy.question?.prompt).toEqual(original.question?.prompt);
    const layerIds = copy.layers.map((layer) => layer.id);
    expect(layerIds).toContain(copy.question?.feedback.correctLayerId);
    expect(layerIds).toContain(copy.question?.feedback.incorrectLayerId);
    expect(copy.question?.correctChoiceId).toBe(copy.question?.choices[2]?.id);
    expect(slideAt(toCourseJson(doc), 3).question?.reportingId).toBe('Q01');
  });

  it('is one undo step', () => {
    const { doc, course } = sample();
    const undo = createUndoManager(doc);
    const before = toCourseJson(doc);
    course.duplicateSlide(slideAt(before, 3).id);
    undo.undo();
    expect(toCourseJson(doc)).toEqual(before);
  });
});
