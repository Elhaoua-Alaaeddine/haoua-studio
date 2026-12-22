import type { RichText } from '@haoua/course-format';
import { addLanguage, CourseDoc, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { shortName } from '../translation/LanguageToggle';
import { courseIn, courseLanguageIds, textLanguages } from './edited-language';

// Added languages (ADR 0053): the editor shows and edits Urdu in the Arabic layout, with its own
// words only. Synthetic words only.

const words = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

function urduCourse() {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc, { newId: sequentialIds('e') });
  course.initialize({ title: { en: 'Passwords', ar: 'كلمات المرور' } });
  const slideId = course.addSlide({ title: { en: 'One', ar: 'واحد' } });
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Text 1',
    rect: { x: 100, y: 100, width: 600, height: 120, rotation: 0 },
    content: { en: words('Use a long password.'), ar: words('استخدم كلمة مرور طويلة.') },
  });
  addLanguage(course, {
    tag: 'ur',
    name: 'Urdu',
    direction: 'rtl',
    digits: 'arabext',
    fileWord: 'URD',
    labels: 'en',
    learnerName: 'اردو',
  });
  return { doc, course, address: { slideId, layerId, objectId } };
}

/** The text box's words in each language, as course.json has them. */
function contentOf(json: ReturnType<typeof toCourseJson>): Record<string, RichText> {
  const object = json.slides[0]?.base.objects[0];
  if (object?.type !== 'text') throw new Error('The text box is gone.');
  return object.content as unknown as Record<string, RichText>;
}

const textAt = (json: ReturnType<typeof toCourseJson>, language: string) =>
  JSON.stringify(contentOf(json)[language] ?? null);

describe('editing an added language', () => {
  it('shows it in the layout of its direction with its own words, never Arabic’s', () => {
    const { doc, course, address } = urduCourse();
    const json = toCourseJson(doc);
    expect(courseLanguageIds(json)).toEqual(['en', 'ar', 'ur']);
    // No Urdu yet: the Arabic layout shows nothing, not the Arabic.
    expect(textAt(courseIn(json, 'ur'), 'ar')).not.toContain('استخدم');
    course.setRichText(address, 'ur', words('لمبا پاس ورڈ استعمال کریں۔'));
    const shown = courseIn(toCourseJson(doc), 'ur');
    expect(textAt(shown, 'ar')).toContain('لمبا پاس ورڈ');
    expect(shown.settings.digits).toEqual({ ar: 'arabext' });
    expect(shown.settings.labelLanguage).toEqual({ ar: 'en' });
    // English and Arabic come back exactly as they are.
    expect(courseIn(json, 'en')).toBe(json);
  });

  it('starts typing in an added language from nothing, and in its dialect from its words', () => {
    const { doc, course, address } = urduCourse();
    const stored = (id: string) => {
      const content = course.objectAt(address).get('content') as Y.Map<unknown>;
      return content.get(id) instanceof Y.XmlFragment;
    };
    expect(course.startVariantText(address, 'ur')).toBe(true);
    expect(stored('ur')).toBe(true);
    expect(textAt(toCourseJson(doc), 'ur')).not.toContain('استخدم');
    // Left empty, it goes again: Urdu with no words is simply missing.
    course.dropUnchangedVariantText(address, 'ur');
    expect(stored('ur')).toBe(false);

    course.setRichText(address, 'ur', words('اردو الفاظ'));
    const dialect = course.addVariant({
      parent: 'ur',
      tag: 'ur-IN',
      name: 'Indian Urdu',
      fileWord: 'URI',
    });
    expect(course.startVariantText(address, dialect)).toBe(true);
    expect(textAt(toCourseJson(doc), dialect)).toContain('اردو الفاظ');
    // Unchanged, the dialect's copy goes: it follows Urdu again.
    course.dropUnchangedVariantText(address, dialect);
    expect(stored(dialect)).toBe(false);
  });

  it('gives panels a field for each language, and short names for the menu', () => {
    const { doc } = urduCourse();
    expect(textLanguages(toCourseJson(doc)).map(({ id, dir }) => [id, dir])).toEqual([
      ['en', 'ltr'],
      ['ar', 'rtl'],
      ['ur', 'rtl'],
    ]);
    expect([shortName('en'), shortName('ar-ae'), shortName('ur'), shortName('ur-in')]).toEqual([
      'EN',
      'ع-AE',
      'UR',
      'UR-IN',
    ]);
  });
});
