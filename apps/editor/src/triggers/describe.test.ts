import type { Course, Slide, Trigger } from '@haoua/course-format';
import { buildSampleCourse, sequentialIds, toCourseJson } from '@haoua/schema';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { describeTrigger, namesFor } from './describe';

function sample(): Course {
  const doc = new Y.Doc();
  buildSampleCourse(doc, { newId: sequentialIds('s'), createdAt: '2026-10-16T00:00:00Z' });
  return toCourseJson(doc);
}

/** Every trigger of a slide as sentences, layer by layer. */
function sentences(course: Course, index: number): string[] {
  const slide = course.slides[index] as Slide;
  return [slide.base, ...slide.layers].flatMap((layer) =>
    layer.triggers.map((trigger) =>
      describeTrigger(trigger, namesFor(course, slide, layer.id, 'en')),
    ),
  );
}

describe('triggers read as sentences', () => {
  const course = sample();

  it('for the sample’s language choice, hotspot and layer triggers', () => {
    expect(sentences(course, 0)).toEqual([
      'When the learner clicks English button, switch the course to English, then go to the next slide.',
      'When the learner clicks Arabic button, switch the course to Arabic, then go to the next slide.',
    ]);
    expect(sentences(course, 1)).toEqual([
      'When the learner clicks Next, go to the next slide.',
      'When the learner clicks Why button, show the layer Why it matters.',
      'When the learner clicks Close button, hide the layer Why it matters.',
    ]);
    expect(sentences(course, 2)).toContain(
      'When the learner clicks Sender hotspot, set SawSenderTip to true, then show the layer Sender.',
    );
    expect(sentences(course, 4)[0]).toBe('When the slide starts, show the quiz results.');
  });

  it('with conditions, deleted targets and a disabled-looking empty action list', () => {
    const slide = course.slides[1] as Slide;
    const trigger: Trigger = {
      id: 'x',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'gone00000000' } },
      conditions: [
        { variableId: 'builtin.score', operator: 'greaterOrEqual', value: 80 },
        { variableId: 'builtin.language', operator: 'equals', value: 'ar' },
      ],
      actions: [
        { type: 'jumpToSlide', target: { kind: 'slide', slideId: course.slides[4]?.id ?? '' } },
      ],
    };
    expect(describeTrigger(trigger, namesFor(course, slide, slide.base.id, 'en'))).toBe(
      'When the learner clicks a deleted object, go to slide 5, Your result, only if Score is at least 80 and Language is “ar”.',
    );
    expect(
      describeTrigger(
        { ...trigger, conditions: [], actions: [] },
        namesFor(course, slide, slide.base.id, 'en'),
      ),
    ).toBe('When the learner clicks a deleted object, do nothing yet.');
  });
});
