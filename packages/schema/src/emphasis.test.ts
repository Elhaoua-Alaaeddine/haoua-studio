import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { defaultEmphasis, readEmphasis } from './emphasis';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';

// Emphasis (stage AA, ADR 0032).

describe('emphasis', () => {
  it('is kept within its limits, and nothing broken is read', () => {
    expect(readEmphasis({ effect: 'pulse', durationMs: 50, repeat: 9, atMs: -3 })).toEqual({
      effect: 'pulse',
      durationMs: 500,
      repeat: 3,
      atMs: 0,
    });
    expect(readEmphasis({ effect: 'spin', durationMs: 99_000, repeat: 0, atMs: null })).toEqual({
      effect: 'spin',
      durationMs: 5000,
      repeat: 1,
      atMs: null,
    });
    expect(readEmphasis({ effect: 'colourPulse' })?.colour).toBe('role:accent');
    for (const broken of [null, 'pulse', { effect: 'wobble' }, {}]) {
      expect(readEmphasis(broken)).toBeNull();
    }
  });

  it('is stored on any object, its colour role resolved for the player', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const layerId = course.baseLayerId(slideId);
    const objectId = course.addObject(slideId, layerId, {
      type: 'shape',
      name: 'Badge',
      rect: { x: 0, y: 0, width: 100, height: 100 },
    });
    const address = { slideId, layerId, objectId };
    const object = () => toCourseJson(doc).slides[0]?.base.objects[0];
    expect(object()?.emphasis).toBeUndefined();
    course.setObjectFields(address, { emphasis: defaultEmphasis('colourPulse') });
    expect(course.storedEmphasis(address)?.colour).toBe('role:accent');
    expect(object()?.emphasis).toMatchObject({
      effect: 'colourPulse',
      atMs: 1000,
      colour: expect.stringMatching(/^#[0-9A-F]{6}$/i),
    });
    course.setObjectFields(address, { emphasis: null });
    expect(object()?.emphasis).toBeUndefined();
  });

  it('a trigger that emphasises an object with no emphasis is broken', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const layerId = course.baseLayerId(slideId);
    const objectId = course.addObject(slideId, layerId, {
      type: 'shape',
      name: 'Badge',
      rect: { x: 0, y: 0, width: 100, height: 100 },
    });
    course.addTrigger(slideId, layerId, {
      event: { type: 'timelineStart' },
      actions: [{ type: 'emphasise', objectId }],
    });
    const broken = () =>
      checkCourse(toCourseJson(doc)).filter((issue) => issue.code === 'brokenTrigger');
    expect(broken()).toHaveLength(1);
    course.setObjectFields({ slideId, layerId, objectId }, { emphasis: defaultEmphasis('teeter') });
    expect(broken()).toHaveLength(0);
  });
});
