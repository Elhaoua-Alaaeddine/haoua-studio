import { resolveGeometry, resolveMedia } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { ObjectAddress, ObjectInit } from './course-doc';
import { readLocalized } from './localized';
import { readContent, readGeometry, readMedia, readTextDirection } from './read';
import { getArray, getEntity } from './roots';
import { newTestCourse } from './test-utils';

function withObject(init: ObjectInit) {
  const { course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const address: ObjectAddress = {
    slideId,
    layerId,
    objectId: course.addObject(slideId, layerId, init),
  };
  return { course, address, object: () => course.objectAt(address) };
}

const RECT = { x: 80, y: 170, width: 720, height: 220 };

describe('per-language text', () => {
  it('keeps English and Arabic content in separate fragments', () => {
    const { course, address, object } = withObject({
      type: 'text',
      name: 'Body',
      rect: RECT,
      content: { en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Phishing' }] }] },
    });
    course.setRichText(address, 'ar', [
      { type: 'paragraph', content: [{ type: 'text', text: 'التصيّد الاحتيالي' }] },
    ]);
    const content = readContent(object());
    expect(content.en).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Phishing' }] },
    ]);
    expect(content.ar).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'التصيّد الاحتيالي' }] },
    ]);
    const fragments = getEntity(object(), 'content');
    expect(fragments?.get('en')).toBeInstanceOf(Y.XmlFragment);
    expect(fragments?.get('en')).not.toBe(fragments?.get('ar'));
  });

  it('overrides the text direction per language and can remove the override', () => {
    const { course, address, object } = withObject({
      type: 'text',
      name: 'Code sample',
      rect: RECT,
      textDirection: { ar: 'ltr' },
    });
    expect(readTextDirection(object())).toEqual({ ar: 'ltr' });
    course.setTextDirection(address, 'en', 'auto');
    course.setTextDirection(address, 'ar', null);
    expect(readTextDirection(object())).toEqual({ en: 'auto' });
  });

  it('keeps alt text per language', () => {
    const { course, address, object } = withObject({
      type: 'image',
      name: 'Email',
      rect: RECT,
      media: { base: 'a.svg' },
      altText: { en: 'Example email' },
    });
    course.setAltText(address, 'ar', 'مثال على رسالة');
    expect(readLocalized(getEntity(object(), 'altText'))).toEqual({
      en: 'Example email',
      ar: 'مثال على رسالة',
    });
  });
});

describe('per-language geometry', () => {
  it('stores overrides that fall back to the shared geometry', () => {
    const { course, address, object } = withObject({
      type: 'text',
      name: 'Body',
      rect: RECT,
      geometryOverrides: { ar: { x: 480 } },
    });
    const geometry = readGeometry(object());
    expect(resolveGeometry(geometry, 'ar')).toEqual({ ...RECT, x: 480, rotation: 0 });
    expect(resolveGeometry(geometry, 'en')).toEqual({ ...RECT, rotation: 0 });

    course.setGeometry(address, { width: 600 }, 'ar');
    course.setGeometry(address, { y: 200 });
    expect(resolveGeometry(readGeometry(object()), 'ar')).toEqual({
      ...RECT,
      x: 480,
      y: 200,
      width: 600,
      rotation: 0,
    });

    course.clearGeometryOverride(address, 'ar');
    expect(readGeometry(object()).ar).toBeUndefined();
  });
});

describe('per-language media', () => {
  it('falls back to the shared file when a language has no variant', () => {
    const { course, address, object } = withObject({
      type: 'image',
      name: 'Screenshot',
      rect: RECT,
      media: { base: 'shared.png' },
    });
    course.setMedia(address, 'ar', 'arabic.png');
    expect(resolveMedia(readMedia(object()), 'ar')).toBe('arabic.png');
    expect(resolveMedia(readMedia(object()), 'en')).toBe('shared.png');

    course.setMedia(address, 'ar', null);
    expect(readMedia(object())).toEqual({ base: 'shared.png' });
  });

  it('allows language variants without a shared file', () => {
    const { course, address, object } = withObject({
      type: 'image',
      name: 'Screenshot',
      rect: RECT,
      media: { base: null, en: 'english.png' },
    });
    expect(readMedia(object())).toEqual({ base: null, en: 'english.png' });
    course.setMedia(address, 'base', 'shared.png');
    expect(resolveMedia(readMedia(object()), 'ar')).toBe('shared.png');
  });
});

describe('day-one fields', () => {
  const kinds: ObjectInit[] = [
    { type: 'text', name: 'Text', rect: RECT },
    { type: 'shape', name: 'Shape', rect: RECT },
    { type: 'button', name: 'Button', rect: RECT },
    { type: 'image', name: 'Image', rect: RECT, media: { base: null } },
    { type: 'hotspot', name: 'Hotspot', rect: RECT },
    { type: 'choiceList', name: 'Choices', rect: RECT },
  ];

  for (const init of kinds) {
    it(`gives a ${init.type} alt text, decorative, tab order, timeline and animations`, () => {
      const { object } = withObject(init);
      const entity = object();
      expect(readLocalized(getEntity(entity, 'altText'))).toEqual({ en: '', ar: '' });
      expect(entity.get('decorative')).toBe(false);
      expect(entity.get('tabOrder')).toBeNull();
      expect(entity.get('timeline')).toEqual({ startMs: 0, endMs: null });
      expect(getArray(entity, 'animations')?.length).toBe(0);
      expect(entity.get('hiddenAtStart')).toBe(false);
    });
  }
});
