import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';

function slideWithTriggers() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide({ defaultTrigger: false });
  const layerId = course.baseLayerId(slideId);
  const ids = (['timelineStart', 'timelineEnd'] as const).map((type) =>
    course.addTrigger(slideId, layerId, {
      event: { type },
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    }),
  );
  const triggers = () => toCourseJson(doc).slides[0]?.base.triggers ?? [];
  return { course, slideId, layerId, ids, triggers };
}

describe('triggers', () => {
  it('can be switched off and changed', () => {
    const { course, slideId, layerId, ids, triggers } = slideWithTriggers();
    const [first] = ids as [string];
    course.updateTrigger(slideId, layerId, first, {
      enabled: false,
      actions: [{ type: 'submitResults' }],
      conditions: [{ variableId: 'builtin.score', operator: 'greaterOrEqual', value: 80 }],
    });
    expect(triggers()[0]).toMatchObject({
      enabled: false,
      event: { type: 'timelineStart' },
      actions: [{ type: 'submitResults' }],
      conditions: [{ variableId: 'builtin.score', operator: 'greaterOrEqual', value: 80 }],
    });
  });

  it('run in list order, which the author can change, and can be deleted', () => {
    const { course, slideId, layerId, ids, triggers } = slideWithTriggers();
    const [first, second] = ids as [string, string];
    course.moveTrigger(slideId, layerId, second, 0);
    expect(triggers().map((t) => t.event.type)).toEqual(['timelineEnd', 'timelineStart']);
    course.removeTrigger(slideId, layerId, first);
    expect(triggers().map((t) => t.id)).toEqual([second]);
    expect(() => course.updateTrigger(slideId, layerId, first, { enabled: true })).toThrow(
      /no longer exists/,
    );
  });
});
