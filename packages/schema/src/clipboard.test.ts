import type { Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { copyObjects, copySlides, pasteObjects, pasteSlides } from './clipboard';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { buildSampleCourse } from './sample';
import { createUndoManager } from './undo';

function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-16T00:00:00Z' });
  return { doc, course: new CourseDoc(doc, { newId: sequentialIds('p') }) };
}

const slideAt = (doc: Y.Doc, index: number) => toCourseJson(doc).slides[index] as Slide;

describe('copy and paste', () => {
  it('pastes objects on top, nudged, with new IDs and their text in both languages', () => {
    const { doc, course } = sample();
    const slide = slideAt(doc, 1);
    const [title, body] = slide.base.objects;
    const clip = copyObjects(course, slide.id, slide.base.id, [body?.id ?? '', title?.id ?? '']);
    const pasted = pasteObjects(course, clip, slide.id, slide.base.id, 24).ids;

    const after = slideAt(doc, 1).base.objects;
    expect(after.slice(-2).map((o) => o.id)).toEqual(pasted);
    // Stacking order kept, whatever order they were picked in.
    expect(after.slice(-2).map((o) => o.name)).toEqual(['Title', 'Body']);
    const copy = after.at(-1);
    expect(copy?.id).not.toBe(body?.id);
    expect(copy?.geometry).toEqual({
      base: { ...body?.geometry.base, x: 104, y: 194 },
      ar: { x: 504 },
    });
    expect(copy?.type === 'text' && copy.content).toEqual(body?.type === 'text' && body.content);
  });

  it('pastes after the original was deleted (cut), as often as wanted', () => {
    const { doc, course } = sample();
    const slide = slideAt(doc, 1);
    const button = slide.base.objects[2];
    const clip = copyObjects(course, slide.id, slide.base.id, [button?.id ?? '']);
    course.removeObject({ slideId: slide.id, layerId: slide.base.id, objectId: button?.id ?? '' });
    const target = slideAt(doc, 2);
    const first = pasteObjects(course, clip, target.id, target.base.id, 0).ids;
    const second = pasteObjects(course, clip, target.id, target.base.id, 0).ids;
    expect(first[0]).not.toBe(second[0]);
    expect(
      slideAt(doc, 2)
        .base.objects.filter((o) => o.name === 'Why button')
        .map((o) => o.geometry.base.x),
    ).toEqual([80, 80]);
  });

  it('pastes slides after the selected one; a question gets the next reporting IDs', () => {
    const { doc, course } = sample();
    const question = slideAt(doc, 3);
    const clip = copySlides(course, [question.id]);
    const [pasted] = pasteSlides(course, clip, slideAt(doc, 4).id).ids;
    const copy = slideAt(doc, 5);
    expect(copy.id).toBe(pasted);
    expect(copy.question?.reportingId).toBe('Q02');
    expect(copy.question?.choices.map((c) => c.reportingId)).toEqual([
      'Q02_A',
      'Q02_B',
      'Q02_C',
      'Q02_D',
    ]);
    expect(copy.layers.map((l) => l.id)).toContain(copy.question?.feedback.correctLayerId);
  });

  it('is one undo step per paste', () => {
    const { doc, course } = sample();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const before = toCourseJson(doc);
    const slide = slideAt(doc, 1);
    pasteObjects(
      course,
      copyObjects(course, slide.id, slide.base.id, [slide.base.objects[0]?.id ?? '']),
      slide.id,
      slide.base.id,
      24,
    );
    undo.undo();
    expect(toCourseJson(doc)).toEqual(before);
  });
});

describe('an object pasted onto another slide (stage AC)', () => {
  it('follows the shared position in Arabic, not the copy’s own Arabic place', () => {
    const doc = new Y.Doc();
    const course = new CourseDoc(doc, { newId: sequentialIds('p') });
    course.initialize({ title: { en: 'T', ar: 'ت' } });
    const from = course.addSlide();
    const to = course.addSlide();
    const button = course.addObject(from, course.baseLayerId(from), {
      type: 'button',
      name: 'Point button',
      rect: { x: 880, y: 190, width: 240, height: 64 },
      geometryOverrides: { ar: { x: 160 } },
    });
    const clip = copyObjects(course, from, course.baseLayerId(from), [button]);
    const sameSlide = pasteObjects(course, clip, from, course.baseLayerId(from), 24);
    const elsewhere = pasteObjects(course, clip, to, course.baseLayerId(to), 0, {
      otherSlide: true,
    });
    const geometry = (slideId: string, id: string) =>
      toCourseJson(doc)
        .slides.find((s) => s.id === slideId)
        ?.base.objects.find((o) => o.id === id)?.geometry;
    expect(geometry(from, sameSlide.ids[0] as string)?.ar?.x).toBe(184);
    expect(geometry(to, elsewhere.ids[0] as string)?.ar).toBeUndefined();
  });
});
