import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { paintAnimations, paintFormat } from './painter';
import { newTestCourse } from './test-utils';

// The format painter and the animation painter (Phase 5, stage 5A5, ADR 0041).

function two() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const add = (name: string, type: 'shape' | 'button' | 'text') =>
    course.addObject(slideId, layerId, {
      type,
      name,
      rect: { x: 0, y: 0, width: 100, height: 50 },
      content: {
        en: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `${name} `,
                marks: name === 'Source' ? { bold: true, color: 'role:accent' } : {},
              },
              { type: 'text', text: 'link', marks: { link: { href: 'https://example.com' } } },
            ],
            ...(name === 'Source' ? { align: 'center' as const } : {}),
          },
        ],
        ar: [],
      },
    });
  const from = { slideId, layerId, objectId: add('Source', 'shape') };
  const to = { slideId, layerId, objectId: add('Target', 'button') };
  const object = (id: string) =>
    toCourseJson(doc, { resolveDetails: false })
      .slides.find((s) => s.id === slideId)
      ?.base.objects.find((o) => o.id === id);
  return { course, from, to, object };
}

describe('the format painter', () => {
  it('gives the box style, states and text formatting, keeping links and colour roles', () => {
    const { course, from, to, object } = two();
    course.setStyle(from, { fill: 'role:primary', cornerRadius: 24, strokeWidth: 3 });
    course.setObjectState(from, 'hover', { fill: 'role:secondary' });
    expect(paintFormat(course, from, to)).toBe(true);
    const target = object(to.objectId);
    if (!target || !('style' in target) || !('content' in target)) throw new Error('target');
    expect(target.style).toMatchObject({ cornerRadius: 24, strokeWidth: 3 });
    expect(course.storedStates(to).hover).toMatchObject({ fill: 'role:secondary' });
    expect(course.objectAt(to).get('style')).toMatchObject({ fill: 'role:primary' });
    const paragraph = target.content.en[0];
    expect(paragraph).toMatchObject({
      align: 'center',
      content: [
        { text: 'Target ', marks: { bold: true } },
        { text: 'link', marks: { bold: true, link: { href: 'https://example.com' } } },
      ],
    });
  });

  it('does nothing to an object painted with itself', () => {
    const { course, from } = two();
    expect(paintFormat(course, from, from)).toBe(false);
  });
});

describe('the animation painter', () => {
  it('gives the entrance, exit and emphasis', () => {
    const { course, from, to, object } = two();
    course.setAnimations(from, [
      { kind: 'entrance', effect: 'fly', durationMs: 600, direction: 'start' },
    ] as never);
    course.setObjectFields(from, {
      emphasis: { effect: 'pulse', durationMs: 1000, repeat: 1, delayMs: 0 },
    } as never);
    paintAnimations(course, from, to);
    const target = object(to.objectId);
    expect(target?.animations).toMatchObject([{ kind: 'entrance', effect: 'fly' }]);
    expect(target?.emphasis).toMatchObject({ effect: 'pulse' });
  });
});
