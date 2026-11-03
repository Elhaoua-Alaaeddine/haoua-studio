import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addRevealSlide } from './templates';
import { newTestCourse } from './test-utils';

// Conditions on object states, "any of these", and "a variable changes" (stage T, ADR 0024).

describe('conditions and the variable event', () => {
  it('keep "any of these" and state conditions; broken ones are found before publishing', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const base = course.baseLayerId(slideId);
    const button = course.addObject(slideId, base, {
      type: 'button',
      name: 'Button 2',
      rect: { x: 0, y: 0, width: 100, height: 40 },
    });
    const score = course.addVariable({ name: 'Q1 Score', type: 'number', defaultValue: 0 });
    course.addTrigger(slideId, base, {
      event: { type: 'variableChange', variableId: score },
      conditions: [
        { variableId: score, operator: 'greaterThan', value: 50 },
        { kind: 'state', objectId: button, is: true, state: 'visited' },
      ],
      match: 'any',
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    const trigger = () =>
      toCourseJson(doc)
        .slides.find((s) => s.id === slideId)
        ?.base.triggers.at(-1);
    expect(trigger()).toMatchObject({
      event: { type: 'variableChange', variableId: score },
      match: 'any',
      conditions: [
        { variableId: score, operator: 'greaterThan', value: 50 },
        { kind: 'state', objectId: button, is: true, state: 'visited' },
      ],
    });
    const broken = () =>
      checkCourse(toCourseJson(doc))
        .filter((issue) => issue.code === 'brokenTrigger')
        .map((issue) => issue.detail);
    expect(broken()).toEqual([]);
    course.removeObject({ slideId, layerId: base, objectId: button });
    expect(broken()).toEqual(['object']);
  });

  it('click to reveal can keep Next waiting until every point is visited', () => {
    const { doc, course } = newTestCourse();
    const plain = addRevealSlide(course, null);
    const waiting = addRevealSlide(course, plain, { nextAfterAll: true });
    const next = (slideId: string) =>
      toCourseJson(doc)
        .slides.find((s) => s.id === slideId)
        ?.base.triggers.find((t) => t.event.type === 'click' && t.event.target.kind === 'player');
    expect(next(plain)?.conditions).toEqual([]);
    const buttons = toCourseJson(doc)
      .slides.find((s) => s.id === waiting)
      ?.base.objects.filter((o) => o.type === 'button')
      .map((o) => o.id);
    expect(buttons).toHaveLength(3);
    expect(next(waiting)?.match ?? 'all').toBe('all');
    expect(next(waiting)?.conditions).toEqual(
      buttons?.map((objectId) => ({ kind: 'state', objectId, is: true, state: 'visited' })),
    );
  });
});
