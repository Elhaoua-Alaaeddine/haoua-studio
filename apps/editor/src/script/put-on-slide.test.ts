import type { RichText } from '@haoua/course-format';
import { addLanguage, CourseDoc, readContent, readGeometry, sequentialIds } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { putSegmentOnSlide, withPoint } from './put-on-slide';

const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

function slideWithScript() {
  const course = new CourseDoc(new Y.Doc(), { newId: sequentialIds('p') });
  course.initialize({ title: { en: 'Course' } });
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  course.addSegment(slideId, { text: { en: para('Lock your screen.'), ar: para('اقفل شاشتك.') } });
  course.addSegment(slideId, {
    text: { en: para('Report odd emails.'), ar: para('أبلغ عن الرسائل.') },
  });
  course.addSegment(slideId, { text: { en: para('Only English.'), ar: [] } });
  const [first, second, third] = course.segments(slideId);
  return { course, place: { slideId, layerId }, first, second, third };
}

describe('putting a segment on the slide', () => {
  it('makes a text box with both languages, centred where it was dropped and kept on the stage', () => {
    const { course, place, first } = slideWithScript();
    if (!first) throw new Error('no segment');
    const id = putSegmentOnSlide(course, place, first, { at: { x: 1200, y: 100 } });
    const box = course.objectAt({ ...place, objectId: id });
    expect(box.get('name')).toBe('Text S01_01');
    expect(readContent(box)).toEqual({ en: para('Lock your screen.'), ar: para('اقفل شاشتك.') });
    expect(readGeometry(box).base).toMatchObject({ x: 320, y: 20, width: 960, height: 160 });
  });

  it('adds the segment as the next point of a selected box, in each language it has', () => {
    const { course, place, first, second, third } = slideWithScript();
    if (!first || !second || !third) throw new Error('no segments');
    const box = putSegmentOnSlide(course, place, first);
    putSegmentOnSlide(course, place, second, { into: box });
    putSegmentOnSlide(course, place, third, { into: box });
    const content = readContent(course.objectAt({ ...place, objectId: box }));
    expect(content.en).toEqual([
      ...para('Lock your screen.'),
      { type: 'bulletList', items: [para('Report odd emails.'), para('Only English.')] },
    ]);
    expect(content.ar).toEqual([
      ...para('اقفل شاشتك.'),
      { type: 'bulletList', items: [para('أبلغ عن الرسائل.')] },
    ]);
  });

  it('starts a bullet list with a point, so the points after it match it (stage AC)', () => {
    const { course, place, first } = slideWithScript();
    if (!first) throw new Error('no segment');
    const point = { ...first, kind: 'point' as const };
    const box = putSegmentOnSlide(course, place, point);
    const content = readContent(course.objectAt({ ...place, objectId: box }));
    expect(content.en).toEqual([{ type: 'bulletList', items: [para('Lock your screen.')] }]);
    expect(content.ar).toEqual([{ type: 'bulletList', items: [para('اقفل شاشتك.')] }]);
  });

  it('starts a list in an empty box', () => {
    expect(withPoint([{ type: 'paragraph', content: [] }], para('One.'))).toEqual([
      { type: 'bulletList', items: [para('One.')] },
    ]);
  });
});

describe('putting a segment on the slide in more languages (ADR 0053)', () => {
  it('copies an added language’s own words into the box, and appends them as points', () => {
    const { course, place, first, second } = slideWithScript();
    if (!first || !second) throw new Error('no segments');
    addLanguage(course, {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
    });
    course.setSegmentText(first.id, 'ur', para('اسکرین لاک کریں۔'));
    course.setSegmentText(second.id, 'ur', para('عجیب ای میل کی اطلاع دیں۔'));
    const [one, two] = course.segments(place.slideId);
    if (!one || !two) throw new Error('no segments');
    const box = putSegmentOnSlide(course, place, one);
    putSegmentOnSlide(course, place, two, { into: box });
    const content = readContent(course.objectAt({ ...place, objectId: box })) as Record<
      string,
      RichText
    >;
    expect(content.ur).toEqual([
      ...para('اسکرین لاک کریں۔'),
      { type: 'bulletList', items: [para('عجیب ای میل کی اطلاع دیں۔')] },
    ]);
  });
});
