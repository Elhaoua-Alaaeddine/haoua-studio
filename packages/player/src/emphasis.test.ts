import type { Course, CourseObject, Emphasis } from '@haoua/course-format';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// Emphasis in the player (stage AA, ADR 0032). The test DOM has no Web Animations, so each
// element's animate() is replaced by one that records what it is asked to play.

interface Played {
  id: string | undefined;
  frames: Keyframe[];
  options: KeyframeAnimationOptions;
}
let played: Played[] = [];
let reduced = false;

beforeEach(() => {
  played = [];
  reduced = false;
  vi.useFakeTimers();
  HTMLElement.prototype.animate = function (frames, options) {
    played.push({
      id: (this as HTMLElement).dataset.objectId,
      frames: frames as Keyframe[],
      options: options as KeyframeAnimationOptions,
    });
    return { playState: 'running', pause() {}, play() {}, cancel() {} } as unknown as Animation;
  };
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce') && reduced,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // biome-ignore lint/performance/noDelete: the test DOM had no animate() before
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

function withEmphasis(id: string, emphasis: Emphasis, startMs = 0): CourseObject {
  return { ...textObject(id, id, id), timeline: { startMs, endMs: null }, emphasis };
}

function mount(objects: CourseObject[], change: (course: Course) => void = () => {}) {
  const course = testCourse(objects);
  change(course);
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course);
  const emphasised = () => played.filter((entry) => entry.options.composite !== undefined);
  return { root, player, emphasised };
}

describe('emphasis', () => {
  it('plays this long after the object appears, with its length and repeats', () => {
    const { emphasised, player } = mount([
      withEmphasis('badge', { effect: 'pulse', durationMs: 800, repeat: 2, atMs: 1500 }, 1000),
    ]);
    vi.advanceTimersByTime(2499);
    expect(emphasised()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(emphasised()).toEqual([
      {
        id: 'badge',
        frames: [
          { transform: 'scale(1)' },
          { transform: 'scale(1.08)' },
          { transform: 'scale(1)' },
        ],
        options: { duration: 800, iterations: 2, easing: 'ease-in-out', composite: 'add' },
      },
    ]);
    player.destroy();
  });

  it('waits for a trigger when it has no time, and plays each time the trigger runs', () => {
    const { emphasised, player } = mount(
      [withEmphasis('badge', { effect: 'spin', durationMs: 1000, repeat: 1, atMs: null })],
      (course) => {
        const slide = course.slides[0];
        if (!slide) return;
        slide.base.cuePoints = [{ id: 'cue000000001', name: 'Look', atMs: 2000 }];
        slide.base.triggers = [
          {
            id: 't1',
            enabled: true,
            event: { type: 'cuePoint', cuePointId: 'cue000000001' },
            conditions: [],
            actions: [{ type: 'emphasise', objectId: 'badge' }],
          },
        ];
      },
    );
    vi.advanceTimersByTime(1999);
    expect(emphasised()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(emphasised().map((entry) => entry.frames.at(-1))).toEqual([
      { transform: 'rotate(360deg)' },
    ]);
    player.destroy();
  });

  it('with reduced motion, nothing moves; a colour pulse, which doesn’t move, still plays', () => {
    reduced = true;
    const { emphasised, player } = mount([
      withEmphasis('moves', { effect: 'teeter', durationMs: 800, repeat: 1, atMs: 0 }),
      withEmphasis('rings', {
        effect: 'colourPulse',
        durationMs: 1200,
        repeat: 2,
        atMs: 0,
        colour: '#B91C1C',
      }),
    ]);
    vi.advanceTimersByTime(1);
    expect(emphasised().map((entry) => entry.id)).toEqual(['rings']);
    expect(emphasised()[0]?.frames[1]).toEqual({ boxShadow: '0 0 0 10px #B91C1Caa' });
    expect(emphasised()[0]?.options.composite).toBe('replace');
    player.destroy();
  });

  it('isn’t played on an object that is hidden', () => {
    const hidden = {
      ...withEmphasis('later', { effect: 'grow', durationMs: 800, repeat: 1, atMs: 0 }),
      hiddenAtStart: true,
    };
    const { emphasised, player } = mount([hidden]);
    vi.advanceTimersByTime(10);
    expect(emphasised()).toEqual([]);
    player.destroy();
  });
});
