import { plainText, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { migrateDoc, readSchemaVersion } from './migrations';
import { getRoots } from './roots';
import { newTestCourse } from './test-utils';

/** A course as schema 1 saved it: the templates' colours written as fixed colours. */
function schemaOneCourse() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const panel = course.addObject(slideId, layerId, {
    type: 'shape',
    name: 'Panel',
    rect: { x: 0, y: 0, width: 400, height: 200 },
    style: { fill: '#F8FAFC', stroke: '#1E40AF', strokeWidth: 2, text: { color: '#1F2937' } },
  });
  const warning = course.addObject(slideId, layerId, {
    type: 'shape',
    name: 'Warning',
    rect: { x: 0, y: 220, width: 400, height: 80 },
    style: { fill: '#FEF2F2', text: { color: '#B91C1C' } },
  });
  const text = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Body',
    rect: { x: 0, y: 320, width: 400, height: 80 },
  });
  const rich: RichText = [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Plain, ' },
        { type: 'text', text: 'blue', marks: { color: '#1e40af', bold: true } },
        { type: 'text', text: ' and ' },
        { type: 'text', text: 'red', marks: { color: '#C00000' } },
      ],
    },
  ];
  course.setRichText({ slideId, layerId, objectId: text }, 'en', rich);
  getRoots(doc).meta.set('schemaVersion', 1);
  return { doc, course, slideId, layerId, panel, warning, text };
}

describe('schema 2: colours become roles', () => {
  it('turns the templates’ colours into roles, keeps the rest, and changes nothing on screen', () => {
    const { doc, course, slideId, layerId, panel, warning, text } = schemaOneCourse();
    const before = toCourseJson(doc);
    expect(migrateDoc(doc)).toMatchObject({ from: 1, to: 10 });

    expect(course.storedStyle({ slideId, layerId, objectId: panel })).toMatchObject({
      fill: 'role:background',
      stroke: 'role:primary',
      text: { color: 'role:bodyText' },
    });
    // Chosen on purpose: stays fixed.
    expect(course.storedStyle({ slideId, layerId, objectId: warning })).toMatchObject({
      fill: '#FEF2F2',
      text: { color: '#B91C1C' },
    });
    const marks = new CourseDoc(doc).objectAt({ slideId, layerId, objectId: text });
    expect(JSON.stringify(marks.toJSON())).toContain('role:textAccent');
    expect(JSON.stringify(marks.toJSON())).toContain('#C00000');

    // The roles' default colours are the old fixed ones.
    expect(toCourseJson(doc)).toEqual({
      ...before,
      slides: before.slides.map((slide) => ({
        ...slide,
        base: {
          ...slide.base,
          objects: slide.base.objects.map((object) =>
            object.id === text && 'content' in object
              ? {
                  ...object,
                  content: {
                    ...object.content,
                    // The colour comes out as the palette writes it.
                    en: JSON.parse(JSON.stringify(object.content.en).replace('#1e40af', '#1E40AF')),
                  },
                }
              : object,
          ),
        },
      })),
    });
  });

  it('converges when two devices migrate the same course before syncing, text kept once', () => {
    const { doc: first, slideId, layerId, text } = schemaOneCourse();
    const second = new Y.Doc();
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
    migrateDoc(first);
    migrateDoc(second);
    Y.applyUpdate(first, Y.encodeStateAsUpdate(second));
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));

    expect(first.toJSON()).toEqual(second.toJSON());
    expect(readSchemaVersion(first)).toBe(10);
    const body = toCourseJson(first)
      .slides.find((s) => s.id === slideId)
      ?.base.objects.find((o) => o.id === text);
    // Formatted in place on both devices: the words are there once, not twice.
    expect(body && 'content' in body ? plainText(body.content.en).trimEnd() : '').toBe(
      'Plain, blue and red',
    );
    expect(new CourseDoc(first).storedStyle({ slideId, layerId, objectId: text })).toBeTruthy();
  });
});
