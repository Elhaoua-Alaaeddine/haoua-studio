import type { Course, CourseObject, Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { sequentialIds } from './ids';
import { buildSampleCourse } from './sample';
import { richTextHasContent, translationGaps } from './translation';

function sample(): { course: Course; edit: CourseDoc; doc: Y.Doc } {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-16T00:00:00Z' });
  return {
    course: toCourseJson(doc),
    edit: new CourseDoc(doc, { newId: sequentialIds('t') }),
    doc,
  };
}

function objectNamed(course: Course, slide: number, name: string): CourseObject & { slide: Slide } {
  const found = course.slides[slide];
  const object = [found?.base, ...(found?.layers ?? [])]
    .flatMap((layer) => layer?.objects ?? [])
    .find((o) => o.name === name);
  if (!found || !object) throw new Error(`no ${name}`);
  return { ...object, slide: found };
}

describe('translation gaps', () => {
  it('finds none in the sample, which is fully translated', () => {
    expect(translationGaps(sample().course)).toEqual([]);
  });

  it('lists text, alt text, titles, choices and pictures one language still needs', () => {
    const { doc, edit } = sample();
    const before = toCourseJson(doc);
    const body = objectNamed(before, 1, 'Body');
    const mockup = objectNamed(before, 2, 'Email mockup');
    const at = (object: { slide: Slide; id: string }) => ({
      slideId: object.slide.id,
      layerId: object.slide.base.id,
      objectId: object.id,
    });
    edit.setRichText(at(body), 'ar', []);
    edit.setAltText(at(mockup), 'en', '');
    edit.setMedia(at(mockup), 'en', 'english-only.png');
    // With no shared picture, Arabic has none (with one, it shows the shared one: no gap).
    edit.setMedia(at(mockup), 'base', null);
    const question = before.slides[3] as Slide;
    const choices = edit.question(question.id).get('choices') as Y.Map<Y.Map<Y.Map<string>>>;
    const choiceId = question.question?.choices[0]?.id ?? '';
    choices.get(choiceId)?.get('text')?.set('en', '');
    edit.setCourseTitle('ar', '');

    const gaps = translationGaps(toCourseJson(doc));
    expect(gaps).toEqual([
      { field: 'courseTitle', missing: 'ar' },
      { field: 'text', missing: 'ar', slideId: body.slide.id, objectId: body.id },
      { field: 'altText', missing: 'en', slideId: mockup.slide.id, objectId: mockup.id },
      { field: 'picture', missing: 'ar', slideId: mockup.slide.id, objectId: mockup.id },
      { field: 'choice', missing: 'en', slideId: question.id, choiceId },
    ]);
  });

  it('counts a variable as content, and ignores spaces', () => {
    expect(
      richTextHasContent([
        { type: 'paragraph', content: [{ type: 'variable', variableId: 'builtin.score' }] },
      ]),
    ).toBe(true);
    expect(
      richTextHasContent([{ type: 'paragraph', content: [{ type: 'text', text: '  ' }] }]),
    ).toBe(false);
  });
});
