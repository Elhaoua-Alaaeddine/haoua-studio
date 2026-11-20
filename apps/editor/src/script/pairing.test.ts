import type { RichText } from '@haoua/course-format';
import { CourseDoc, sequentialIds } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { columnsFrom, pairColumns, partCount } from './pairing';

const para = (...lines: string[]): RichText =>
  lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));

function unpairedSlide() {
  const course = new CourseDoc(new Y.Doc(), { newId: sequentialIds('q') });
  course.initialize({ title: { en: 'Course' } });
  const slideId = course.addSlide();
  course.addSegment(slideId, {
    paired: false,
    text: {
      en: [
        ...para('Lock your screen.', 'Press Windows+L.'),
        { type: 'bulletList', items: [para('At lunch'), para('In meetings')] },
      ],
      ar: [
        ...para('اقفل شاشتك واضغط ويندوز+L.'),
        { type: 'bulletList', items: [para('وقت الغداء'), para('في الاجتماعات')] },
      ],
    },
  });
  return { course, slideId };
}

describe('the pairing view', () => {
  it('pairs once both columns have as many parts, keeping the first segment’s code', () => {
    const { course, slideId } = unpairedSlide();
    const segments = course.segments(slideId);
    const columns = columnsFrom(segments);
    expect(columns.en).toHaveLength(4);
    expect(columns.ar).toHaveLength(3);
    // English: the first two paragraphs are one part, then each list item.
    columns.en[2] = { ...(columns.en[2] as (typeof columns.en)[number]), starts: true };
    columns.en[3] = { ...(columns.en[3] as (typeof columns.en)[number]), starts: true };
    expect(partCount(columns.en)).toBe(3);
    expect(pairColumns(columns, segments)).toBeNull();
    columns.ar[1] = { ...(columns.ar[1] as (typeof columns.ar)[number]), starts: true };
    columns.ar[2] = { ...(columns.ar[2] as (typeof columns.ar)[number]), starts: true };
    const paired = pairColumns(columns, segments);
    expect(paired?.map((part) => [part.code, part.kind, part.paired])).toEqual([
      ['S01_01', 'text', true],
      [undefined, 'point', true],
      [undefined, 'point', true],
    ]);
    expect(paired?.[0]?.text?.en).toEqual(para('Lock your screen.', 'Press Windows+L.'));
    expect(paired?.[1]?.text?.ar).toEqual([{ type: 'bulletList', items: [para('وقت الغداء')] }]);

    course.replaceSegments(slideId, paired ?? []);
    expect(course.segments(slideId).map((s) => [s.code, s.paired])).toEqual([
      ['S01_01', true],
      ['S01_02', true],
      ['S01_03', true],
    ]);
    // Reopened, each segment starts a part again.
    expect(partCount(columnsFrom(course.segments(slideId)).ar)).toBe(3);
  });

  it('splits a paragraph at its line breaks, joining the lines again in one part (stage AC)', () => {
    const course = new CourseDoc(new Y.Doc(), { newId: sequentialIds('q') });
    course.initialize({ title: { en: 'Course' } });
    const slideId = course.addSlide();
    const line = (text: string) => ({ type: 'text' as const, text });
    course.addSegment(slideId, {
      paired: false,
      text: {
        en: [
          {
            type: 'paragraph',
            content: [
              line('Device visibility'),
              { type: 'lineBreak' },
              line('Anyone nearby sees it.'),
              { type: 'lineBreak' },
              line('Strangers may pair.'),
            ],
          },
        ],
        ar: para('ظهور الجهاز', 'يراه كل من حوله.', 'قد يقترن الغرباء.'),
      },
    });
    const segments = course.segments(slideId);
    const columns = columnsFrom(segments);
    expect(columns.en).toHaveLength(3);
    // Two parts on each side: the heading and its first line, then the last line.
    columns.en[2] = { ...(columns.en[2] as (typeof columns.en)[number]), starts: true };
    columns.ar[2] = { ...(columns.ar[2] as (typeof columns.ar)[number]), starts: true };
    const paired = pairColumns(columns, segments);
    expect(paired?.[0]?.text?.en).toEqual([
      {
        type: 'paragraph',
        content: [line('Device visibility'), { type: 'lineBreak' }, line('Anyone nearby sees it.')],
      },
    ]);
    expect(paired?.[1]?.text?.en).toEqual(para('Strangers may pair.'));
    // Nothing in the columns was changed by pairing them.
    expect(columns.en[0]?.blocks).toEqual(para('Device visibility'));
  });
});
