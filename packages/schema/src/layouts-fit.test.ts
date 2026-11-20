import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { applyLayout, refitLayout } from './layouts';
import { addCourseBackground, addLanguageChoiceSlide, LOGO_SLOT_RECTS } from './templates';
import { newTestCourse } from './test-utils';

// Stage AC: layouts place what is put on a slide, and new courses get the background a client
// profile fills, clear of every layout's text.

describe('layouts place what is put on the slide', () => {
  it('an illustration takes the picture place; a new text box a free text place', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide({ title: { en: 'One', ar: 'واحد' } });
    const base = course.baseLayerId(slideId);
    course.addObject(slideId, base, {
      type: 'text',
      name: 'Title',
      rect: { x: 0, y: 0, width: 100, height: 40 },
    });
    applyLayout(course, slideId, 'titlePointsIllustration');
    const box = course.addObject(slideId, base, {
      type: 'text',
      name: 'Text S01_01',
      rect: { x: 400, y: 300, width: 480, height: 100 },
    });
    const picture = course.addObject(slideId, base, {
      type: 'illustration',
      name: 'Placeholder: an idea',
      rect: { x: 500, y: 300, width: 300, height: 300 },
      illustration: {
        id: 'placeholder-idea',
        placeholder: true,
        drawing: { viewBox: [0, 0, 10, 10], nodes: [] },
      },
      parts: [],
    });
    expect(refitLayout(course, slideId)).toBe(true);
    const objects = toCourseJson(doc).slides[0]?.base.objects ?? [];
    const rect = (id: string) => objects.find((o) => o.id === id)?.geometry.base;
    expect(rect(box)).toMatchObject({ x: 80, y: 180, width: 680, height: 460 });
    expect(rect(picture)).toMatchObject({ x: 800, y: 180, width: 400, height: 460 });
    // A slide without a layout is left as it is.
    const plain = course.addSlide();
    expect(refitLayout(course, plain)).toBe(false);
  });
});

describe('a new course’s background', () => {
  it('has a brand bar and two empty logo slots in the bottom corners, mirrored in Arabic', () => {
    const { doc, course } = newTestCourse();
    addLanguageChoiceSlide(course, null);
    addCourseBackground(course);
    addCourseBackground(course); // Only once.
    const json = toCourseJson(doc);
    const objects = json.background?.objects ?? [];
    expect(objects.map((o) => o.name)).toEqual(['Brand bar', 'Our logo', 'Client logo']);
    const client = objects.find((o) => o.name === 'Client logo');
    expect(client?.geometry.base).toMatchObject(LOGO_SLOT_RECTS.client);
    expect(client?.geometry.ar?.x).toBe(
      1280 - LOGO_SLOT_RECTS.client.x - LOGO_SLOT_RECTS.client.width,
    );
    expect(client && 'decorative' in client && client.decorative).toBe(true);
    // Every layout's text ends above the logos.
    expect(LOGO_SLOT_RECTS.client.y).toBeGreaterThan(640);
    // Empty until a profile fills them; an empty slot shows nothing.
    expect(client && 'media' in client && client.media.base).toBeNull();
    // The language choice: both buttons go on.
    expect(json.slides[0]?.title.en).toBe('Choose your language');
  });

  it('is mirrored with every slide (stage AC)', () => {
    const { doc, course } = newTestCourse();
    addCourseBackground(course);
    const json = () => toCourseJson(doc).background?.objects ?? [];
    const ours = json().find((o) => o.name === 'Our logo');
    const layer = course.baseLayerId('background');
    // Moved by hand without its Arabic place…
    course.clearGeometryOverride(
      { slideId: 'background', layerId: layer, objectId: ours?.id ?? '' },
      'ar',
    );
    course.mirrorSlideForArabic('background', 1280);
    // …and mirrored again.
    expect(json().find((o) => o.name === 'Our logo')?.geometry.ar?.x).toBe(1280 - 32 - 160);
  });
});
