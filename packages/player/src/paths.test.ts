import type { AnimationSpec, CourseObject, MotionPath } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { animationPose, edgePose, type PoseContext, poseAt } from './render/animation';
import { movedAt, pathMirrored, pathOffset, pointOnPath, timedMoves } from './render/paths';
import { dispatch } from './runtime/interpreter';
import { testCourse, textObject } from './test-course';

// Motion paths, more effects and slide transitions in the player (stage R, ADR 0022).

afterEach(() => {
  vi.useRealTimers();
});

const RECT = { x: 100, y: 100, width: 200, height: 100 };
const LTR: PoseContext = {
  stage: { width: 1280, height: 720 },
  language: 'en',
  rtl: false,
  reducedMotion: false,
};
const RTL: PoseContext = { ...LTR, language: 'ar', rtl: true };

const entrance = (
  effect: AnimationSpec['effect'],
  direction: AnimationSpec['direction'] = 'start',
) => ({ kind: 'entrance', effect, direction, durationMs: 1000 }) as AnimationSpec;

const PATH: MotionPath = {
  id: 'path00000001',
  name: 'Line 1',
  shape: 'line',
  dx: 300,
  dy: 100,
  bend: 0,
  durationMs: 1000,
  easing: 'none',
  mirror: true,
};

/** A box with an Arabic place across the slide from its English one: a mirrored layout. */
function box(paths: MotionPath[] = [PATH], mirrored = true): CourseObject {
  const object = textObject('ball', 'Ball', 'كرة');
  return {
    ...object,
    geometry: {
      base: { x: 100, y: 100, width: 200, height: 100, rotation: 0 },
      ...(mirrored ? { ar: { x: 980 } } : {}),
    },
    paths,
  };
}

describe('more entrance and exit effects', () => {
  it('zoom and grow scale, swivel turns, a bounce comes from its side', () => {
    expect(edgePose(entrance('zoom'), RECT, LTR)).toMatchObject({ scale: 0.3, opacity: 0 });
    expect(edgePose(entrance('grow'), RECT, LTR)).toMatchObject({ scale: 0, opacity: 1 });
    expect(edgePose(entrance('swivel'), RECT, LTR)).toMatchObject({ turn: 90, opacity: 0 });
    expect(edgePose(entrance('bounce', 'top'), RECT, LTR)).toMatchObject({ dy: -120, dx: 0 });
    expect(edgePose(entrance('bounce', 'start'), RECT, RTL)).toMatchObject({ dx: 120 });
  });

  it('a wipe from the start side shows the start side first, mirrored in Arabic', () => {
    // English: revealed from the left, so the right is cut off at first.
    expect(edgePose(entrance('wipe'), RECT, LTR).clip).toEqual([0, 1, 0, 0]);
    expect(edgePose(entrance('wipe'), RECT, RTL).clip).toEqual([0, 0, 0, 1]);
    expect(edgePose(entrance('wipe', 'top'), RECT, RTL).clip).toEqual([0, 0, 1, 0]);
    // A split opens from the middle, sideways or up and down, the same in both languages.
    expect(edgePose(entrance('split'), RECT, RTL).clip).toEqual([0, 0.5, 0, 0.5]);
    expect(edgePose(entrance('split', 'bottom'), RECT, LTR).clip).toEqual([0.5, 0, 0.5, 0]);
  });

  it('bounces past nothing and settles exactly in place', () => {
    const spec = entrance('bounce', 'top');
    const settled = animationPose(spec, RECT, 1, LTR);
    expect(settled).toMatchObject({ dy: 0, opacity: 1, scale: 1 });
    // On the way, it is never further away than where it started.
    for (let p = 0; p <= 1; p += 0.05) {
      expect(animationPose(spec, RECT, p, LTR).dy).toBeGreaterThanOrEqual(-120);
      expect(animationPose(spec, RECT, p, LTR).dy).toBeLessThanOrEqual(0.001);
    }
  });

  it('with reduced motion, every effect only fades', () => {
    const reduced = { ...LTR, reducedMotion: true };
    for (const effect of ['zoom', 'grow', 'wipe', 'split', 'bounce', 'swivel'] as const) {
      expect(edgePose(entrance(effect), RECT, reduced)).toEqual({
        visible: true,
        opacity: 0,
        dx: 0,
        dy: 0,
        scale: 1,
        turn: 0,
        clip: [0, 0, 0, 0],
      });
    }
  });

  it('the playhead shows an exit half way', () => {
    const object: CourseObject = {
      ...box([]),
      timeline: { startMs: 0, endMs: 2000 },
      animations: [{ kind: 'exit', effect: 'zoom', direction: 'bottom', durationMs: 1000 }],
    };
    const pose = poseAt(object, 1500, LTR);
    expect(pose.scale).toBeGreaterThan(0.3);
    expect(pose.scale).toBeLessThan(1);
  });
});

describe('motion paths', () => {
  it('a line goes straight; an arc bows to the left of its way by its bend', () => {
    expect(pointOnPath({ shape: 'line', dx: 300, dy: 100, bend: 0 }, 0.5)).toEqual({
      dx: 150,
      dy: 50,
    });
    // Going right, "left of the way" is up: the middle of the arc is 80 px above the line.
    const middle = pointOnPath({ shape: 'arc', dx: 400, dy: 0, bend: 80 }, 0.5);
    expect(middle.dx).toBeCloseTo(200);
    expect(middle.dy).toBeCloseTo(-80);
    expect(pointOnPath({ shape: 'arc', dx: 400, dy: 0, bend: 80 }, 1)).toEqual({ dx: 400, dy: 0 });
  });

  it('runs mirrored in Arabic when its object’s layout is, unless it keeps its way', () => {
    const object = box();
    expect(pathMirrored(object, PATH, 'en')).toBe(false);
    expect(pathMirrored(object, PATH, 'ar')).toBe(true);
    expect(pathOffset(object, PATH, 1000, 'ar', false)).toEqual({ dx: -300, dy: 100 });
    expect(pathMirrored(object, { ...PATH, mirror: false }, 'ar')).toBe(false);
    expect(pathMirrored(box([PATH], false), PATH, 'ar')).toBe(false);
    // The arc's bow mirrors with it.
    const arc = { ...PATH, shape: 'arc' as const, dx: 400, dy: 0, bend: 80 };
    expect(pathOffset(object, arc, 500, 'ar', false).dy).toBeCloseTo(-80);
  });

  it('eases, and with reduced motion is at the end at once', () => {
    const object = box();
    const eased = { ...PATH, easing: 'in' as const };
    expect(pathOffset(object, eased, 500, 'en', false).dx).toBeCloseTo(75);
    expect(pathOffset(object, PATH, 0, 'en', true)).toEqual({ dx: 300, dy: 100 });
  });

  it('the timeline knows the moves its triggers start when it starts and at cue points', () => {
    const object = box();
    const course = testCourse([object]);
    const layer = course.slides[0]?.base;
    if (!layer) throw new Error('no layer');
    layer.cuePoints = [{ id: 'cue1', name: 'Go', atMs: 1500 }];
    layer.triggers = [
      {
        id: 't1',
        enabled: true,
        event: { type: 'cuePoint', cuePointId: 'cue1' },
        conditions: [],
        actions: [{ type: 'movePath', objectId: 'ball', pathId: PATH.id }],
      },
      {
        id: 't2',
        enabled: true,
        event: { type: 'click', target: { kind: 'object', objectId: 'ball' } },
        conditions: [],
        actions: [{ type: 'movePath', objectId: 'ball', pathId: PATH.id }],
      },
    ];
    const moves = timedMoves(layer);
    expect(moves).toEqual([{ objectId: 'ball', pathId: PATH.id, atMs: 1500 }]);
    expect(movedAt(object, moves, 1000, 'en', false)).toEqual({ dx: 0, dy: 0 });
    expect(movedAt(object, moves, 2000, 'en', false)).toEqual({ dx: 150, dy: 50 });
    expect(movedAt(object, moves, 9000, 'en', false)).toEqual({ dx: 300, dy: 100 });
  });

  it('a "move along" action asks the player to move the object, which stays at the end', () => {
    vi.useFakeTimers();
    const course = testCourse([box()]);
    const layer = course.slides[0]?.base;
    if (!layer) throw new Error('no layer');
    layer.triggers = [
      {
        id: 't1',
        enabled: true,
        event: { type: 'timelineStart' },
        conditions: [],
        actions: [{ type: 'movePath', objectId: 'ball', pathId: PATH.id }],
      },
    ];
    const root = document.createElement('div');
    const player = new Player(root, course);
    // The interpreter only asks; the player does the moving.
    expect(dispatch(course, player.snapshot, { type: 'slideStart' }).effects).toEqual([
      { type: 'movePath', objectId: 'ball', pathId: PATH.id },
    ]);
    vi.advanceTimersByTime(1);
    const element = root.querySelector<HTMLElement>('[data-object-id="ball"]');
    expect(element?.style.translate).toBe('300px 100px');
    // After a language switch, it is at the end of the mirrored path.
    player.setLanguage('ar');
    expect(root.querySelector<HTMLElement>('[data-object-id="ball"]')?.style.translate).toBe(
      '-300px 100px',
    );
    // Back on the slide, it starts in its place and moves again as the timeline starts.
    player.goToSlide(1);
    expect(root.querySelector('[data-object-id="ball"]')).toBeNull();
    player.goToSlide(0);
    expect(root.querySelector<HTMLElement>('[data-object-id="ball"]')?.style.translate).toBe(
      '-300px 100px',
    );
    player.destroy();
  });
});

describe('slide transitions', () => {
  it('a slide with a fade comes in over the one before, which goes when the fade ends', () => {
    const course = testCourse([box([])]);
    const second = course.slides[1];
    if (!second) throw new Error('no second slide');
    second.transition = { effect: 'fade', durationMs: 600 };
    const root = document.createElement('div');
    const finished: Array<() => void> = [];
    // happy-dom has no Web Animations: a stand-in that finishes when told.
    const animate = vi.fn(function (this: HTMLElement) {
      const listeners: Array<() => void> = [];
      finished.push(() => {
        for (const listener of listeners) listener();
      });
      return {
        addEventListener: (_: string, listener: () => void) => listeners.push(listener),
        cancel() {},
      };
    });
    const original = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    try {
      const player = new Player(root, course);
      player.goToSlide(1);
      const slides = () => root.querySelectorAll('.haoua-slide');
      expect(slides()).toHaveLength(2);
      expect((slides()[0] as HTMLElement).inert).toBe(true);
      expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
        duration: 600,
        easing: 'ease-out',
      });
      for (const finish of finished) finish();
      expect(slides()).toHaveLength(1);
      // Back to the first slide: it has no transition.
      player.goToSlide(0);
      expect(slides()).toHaveLength(1);
      player.destroy();
    } finally {
      HTMLElement.prototype.animate = original;
    }
  });
});
