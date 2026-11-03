import type { CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { edgePose, poseAt } from './render/animation';
import { testCourse, textObject } from './test-course';

afterEach(() => {
  vi.useRealTimers();
});

function timed(
  id: string,
  startMs: number,
  endMs: number | null,
  animations: CourseObject['animations'] = [],
): CourseObject {
  return { ...textObject(id, id, id), timeline: { startMs, endMs }, animations };
}

const hidden = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-object-id="${id}"]`)?.hidden;

describe('the player’s timelines (stage L)', () => {
  it('shows each object from its start to its end on the slide’s timeline', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const player = new Player(
      root,
      testCourse([timed('early', 0, 2000), timed('late', 1500, null)]),
    );
    vi.advanceTimersByTime(1);
    expect([hidden(root, 'early'), hidden(root, 'late')]).toEqual([false, true]);
    vi.advanceTimersByTime(1500);
    expect([hidden(root, 'early'), hidden(root, 'late')]).toEqual([false, false]);
    vi.advanceTimersByTime(500);
    expect([hidden(root, 'early'), hidden(root, 'late')]).toEqual([true, false]);
    player.destroy();
  });

  it('runs triggers at cue points and when a layer’s own timeline ends', () => {
    vi.useFakeTimers();
    const course = testCourse([timed('title', 0, null)], [timed('note', 0, null)]);
    const [slide] = course.slides;
    if (!slide) throw new Error('no slide');
    const layer = slide.layers[0];
    if (!layer) throw new Error('no layer');
    slide.base.cuePoints = [{ id: 'cue000000001', name: 'Show note', atMs: 1000 }];
    slide.base.triggers = [
      {
        id: 't1',
        enabled: true,
        event: { type: 'cuePoint', cuePointId: 'cue000000001' },
        conditions: [],
        actions: [{ type: 'showLayer', layerId: layer.id }],
      },
    ];
    layer.durationMs = 2000;
    layer.triggers = [
      {
        id: 't2',
        enabled: true,
        event: { type: 'timelineEnd' },
        conditions: [],
        actions: [{ type: 'hideLayer', layerId: layer.id }],
      },
    ];
    const root = document.createElement('div');
    const player = new Player(root, course);
    const shown = () => player.snapshot.visibleLayers.includes(layer.id);
    vi.advanceTimersByTime(999);
    expect(shown()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(shown()).toBe(true);
    // The layer's timeline started when it was shown: it ends 2 s later, not at the slide's end.
    vi.advanceTimersByTime(1999);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown()).toBe(false);
    player.destroy();
  });
});

describe('entrances and exits', () => {
  const context = {
    stage: { width: 1280, height: 720 },
    language: 'en' as const,
    rtl: false,
    reducedMotion: false,
  };
  const fly: CourseObject['animations'][number] = {
    kind: 'entrance',
    effect: 'fly',
    direction: 'start',
    durationMs: 1000,
  };

  it('fly in from the start side: the left in English, the right in Arabic', () => {
    const rect = { x: 100, y: 50, width: 200, height: 100 };
    expect(edgePose(fly, rect, context)).toMatchObject({ dx: -300, dy: 0, opacity: 1 });
    expect(edgePose(fly, rect, { ...context, language: 'ar', rtl: true })).toMatchObject({
      dx: 1180,
      dy: 0,
    });
    expect(edgePose({ ...fly, effect: 'float', direction: 'bottom' }, rect, context)).toMatchObject(
      { dy: 40, opacity: 0 },
    );
  });

  it('without movement when the learner asks for reduced motion: a fade instead', () => {
    const rect = { x: 100, y: 50, width: 200, height: 100 };
    expect(edgePose(fly, rect, { ...context, reducedMotion: true })).toMatchObject({
      visible: true,
      opacity: 0,
      dx: 0,
      dy: 0,
    });
  });

  it('pose an object along its timeline: hidden, entering, at rest, leaving, gone', () => {
    const object = timed('box', 1000, 4000, [
      { kind: 'entrance', effect: 'fade', direction: 'bottom', durationMs: 1000 },
      { kind: 'exit', effect: 'float', direction: 'top', durationMs: 1000 },
    ]);
    expect(poseAt(object, 500, context).visible).toBe(false);
    expect(poseAt(object, 1500, context).opacity).toBeCloseTo(0.75);
    expect(poseAt(object, 2500, context)).toMatchObject({
      visible: true,
      opacity: 1,
      dx: 0,
      dy: 0,
    });
    expect(poseAt(object, 3500, context).dy).toBeCloseTo(-10);
    expect(poseAt(object, 4000, context).visible).toBe(false);
  });

  it('enter a text box point by point, each part in its turn', () => {
    const object = timed('points', 0, null, [
      {
        kind: 'entrance',
        effect: 'fade',
        direction: 'bottom',
        durationMs: 500,
        byParagraph: { stepMs: 1000 },
      },
    ]);
    expect(poseAt(object, 0, context).opacity).toBe(1);
    expect(poseAt(object, 600, context, 0).opacity).toBe(1);
    expect(poseAt(object, 600, context, 1).opacity).toBe(0);
    expect(poseAt(object, 1600, context, 1).opacity).toBe(1);
  });
});
