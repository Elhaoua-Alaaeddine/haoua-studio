import type { Course, CourseObject } from '@haoua/course-format';
import { MockAdapter, type TrackingEvent } from '@haoua/lms';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from '../player';
import { quizCourse } from '../quiz-course';
import { testCourse, textObject } from '../test-course';
import { scenarioOptions } from './scenario';
import { Tracker } from './tracker';

// Stage 4C (ADR 0039): what Detailed reporting adds, as the tracking layer reports it:
// scenario choices and video progress.

class TrackingAdapter extends MockAdapter {
  readonly events: TrackingEvent[] = [];
  track(event: TrackingEvent): void {
    this.events.push(event);
  }
}

function button(id: string, en: string, ar: string): CourseObject {
  return { ...textObject(id, en, ar), type: 'button' } as CourseObject;
}

/** A scenario: two options that open their outcome layers, and a third button that doesn't. */
function scenarioCourse(marked = true): Course {
  const course = testCourse([
    button('optionA00001', 'Report it', 'أبلغ عنه'),
    button('optionB00001', 'Ignore it', 'تجاهله'),
    button('helpButton01', 'Help', 'مساعدة'),
  ]);
  const slide = course.slides[0];
  if (!slide) throw new Error('no slide');
  if (marked) slide.scenario = true;
  slide.base.triggers = ['optionA00001', 'optionB00001'].map((objectId, index) => ({
    id: `trigger${index}0000`,
    enabled: true,
    event: { type: 'click', target: { kind: 'object', objectId } },
    conditions: [],
    actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
  }));
  return course;
}

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

describe('scenario choices', () => {
  it('are the buttons of a marked slide that open a layer, named in both languages', () => {
    expect(scenarioOptions(scenarioCourse().slides[0])).toEqual([
      { id: 'optionA00001', name: { en: 'Report it', ar: 'أبلغ عنه' } },
      { id: 'optionB00001', name: { en: 'Ignore it', ar: 'تجاهله' } },
    ]);
    expect(scenarioOptions(scenarioCourse(false).slides[0])).toEqual([]);
  });

  it('are reported when the learner clicks one, with every option and the language', () => {
    const lms = new TrackingAdapter();
    const root = document.createElement('div');
    document.body.append(root);
    const player = new Player(root, scenarioCourse(), { lms, language: 'ar' });
    mounted.push(player);
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'helpButton01' } });
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'optionB00001' } });
    const choices = lms.events.filter((event) => event.kind === 'scenarioChoice');
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({
      slideId: 'slide0000001',
      title: { en: 'One', ar: 'واحد' },
      choice: { id: 'optionB00001', name: { en: 'Ignore it', ar: 'تجاهله' } },
      language: 'ar',
    });
    expect(choices[0]?.kind === 'scenarioChoice' && choices[0].choices).toHaveLength(2);
  });
});

describe('video progress', () => {
  it('reports played, paused, seeked and completed, with the parts watched', () => {
    const lms = new TrackingAdapter();
    const tracker = new Tracker(quizCourse(), lms);
    const video = { id: 'video0000001', name: { en: 'Welcome', ar: 'مرحبًا' } };
    tracker.video(video, 'played', 0, 60_000, 'en');
    tracker.video(video, 'time', 10_000, 60_000, 'en');
    tracker.video(video, 'paused', 10_000, 60_000, 'en');
    tracker.video(video, 'played', 10_000, 60_000, 'en');
    tracker.video(video, 'time', 20_000, 60_000, 'en');
    tracker.video(video, 'seeked', 40_000, 60_000, 'en');
    tracker.video(video, 'completed', 60_000, 60_000, 'en');
    const events = lms.events.filter((event) => event.kind === 'video');
    expect(events.map((event) => event.kind === 'video' && event.action)).toEqual([
      'played',
      'paused',
      'played',
      'seeked',
      'completed',
    ]);
    const seek = events[3];
    expect(seek?.kind === 'video' && [seek.fromMs, seek.positionMs]).toEqual([20_000, 40_000]);
    const done = events[4];
    expect(done?.kind === 'video' && done.watched).toEqual([
      [0, 10_000],
      [10_000, 20_000],
      [40_000, 60_000],
    ]);
  });
});
