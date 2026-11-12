import type { Course, CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// The learner's pause (stage X, ADR 0029; WCAG 2.2.1 and 2.2.2): the bar's play/pause button
// and Space.

const players: Player[] = [];
afterEach(() => {
  for (const player of players.splice(0)) player.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function timed(id: string, startMs: number, endMs: number | null = null): CourseObject {
  return { ...textObject(id, id, id), timeline: { startMs, endMs } };
}

function button(id: string): CourseObject {
  const text = textObject(id, id, id) as Extract<CourseObject, { type: 'text' }>;
  return { ...text, type: 'button', style: { ...text.style, fill: '#1E40AF' } } as CourseObject;
}

/**
 * Slide one (5 s) moves on when its timeline ends. "late" appears at 3 s; "open" shows the
 * layer, whose "note" is there from its start and whose "later" comes after 1 s.
 */
function course(): Course {
  const result = testCourse(
    [timed('early', 0), timed('late', 3000), button('open')],
    [timed('note', 0), timed('later', 1000)],
  );
  const slide = result.slides[0];
  if (!slide) throw new Error('no slide');
  slide.base.triggers = [
    {
      id: 't1',
      enabled: true,
      event: { type: 'timelineEnd' },
      conditions: [],
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    },
    {
      id: 't2',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'open' } },
      conditions: [],
      actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
    },
  ];
  return result;
}

function mount(language: 'en' | 'ar' = 'en') {
  vi.useFakeTimers();
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course(), { language });
  players.push(player);
  const object = (id: string) =>
    root.querySelector<HTMLElement>(`[data-object-id="${id}"]`) as HTMLElement;
  const play = root.querySelector<HTMLButtonElement>('.haoua-play') as HTMLButtonElement;
  return { root, player, object, play };
}

const space = (target: EventTarget) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));

describe('pausing', () => {
  it('holds the timeline: nothing appears, and the slide doesn’t move on, until Play', () => {
    const { player, object } = mount();
    vi.advanceTimersByTime(2000);
    player.pause();
    expect(player.paused).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(player.currentSlideIndex).toBe(0);
    expect(object('late').hidden).toBe(true);
    expect(player.slidePosition.atMs).toBe(2000);

    // Exactly where it was: one more second to "late", three to the slide's end.
    player.play();
    vi.advanceTimersByTime(999);
    expect(object('late').hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(object('late').hidden).toBe(false);
    vi.advanceTimersByTime(1999);
    expect(player.currentSlideIndex).toBe(0);
    vi.advanceTimersByTime(1);
    expect(player.currentSlideIndex).toBe(1);
  });

  it('leaves the learner free to click: a layer opened while paused waits at its start', () => {
    const { player, object } = mount();
    vi.advanceTimersByTime(1000);
    player.pause();
    object('open').click();
    expect(player.snapshot.visibleLayers).toEqual(['layer0000001']);
    expect([object('note').hidden, object('later').hidden]).toEqual([false, true]);
    vi.advanceTimersByTime(30_000);
    expect(object('later').hidden).toBe(true);
    player.play();
    vi.advanceTimersByTime(1000);
    expect(object('later').hidden).toBe(false);
  });

  it('is for the slide it was pressed on: the next slide plays', () => {
    const { player } = mount();
    player.pause();
    player.goToSlide(1);
    expect(player.paused).toBe(false);
  });

  it('keeps the seekbar’s place when the learner seeks while paused', () => {
    const { player, object } = mount();
    vi.advanceTimersByTime(5000);
    expect(player.currentSlideIndex).toBe(1);
    player.goToSlide(0);
    player.pause();
    player.seek(3500);
    expect(player.slidePosition.atMs).toBe(3500);
    expect(object('late').hidden).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(player.slidePosition.atMs).toBe(3500);
    expect(player.currentSlideIndex).toBe(0);
  });
});

describe('pausing, with the rest of the player', () => {
  it('stays paused through a language switch', () => {
    const { player, object } = mount();
    vi.advanceTimersByTime(2000);
    player.pause();
    player.setLanguage('ar');
    expect(player.paused).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(player.currentSlideIndex).toBe(0);
    expect(object('late').hidden).toBe(true);
    player.play();
    vi.advanceTimersByTime(5000);
    expect(player.currentSlideIndex).toBe(1);
  });

  it('waits for Play when a layer that pauses the slide closes meanwhile', () => {
    vi.useFakeTimers();
    const built = course();
    const slide = built.slides[0];
    const layer = slide?.layers[0];
    if (!slide || !layer) throw new Error('no layer');
    layer.pauseSlide = true;
    const root = document.createElement('div');
    document.body.append(root);
    const player = new Player(root, built);
    players.push(player);
    const show = (type: 'showLayer' | 'hideLayer') =>
      player.dispatch({ type: 'click', target: { kind: 'object', objectId: type } });
    slide.base.triggers.push(
      ...(['showLayer', 'hideLayer'] as const).map((type) => ({
        id: `t-${type}`,
        enabled: true,
        event: { type: 'click' as const, target: { kind: 'object' as const, objectId: type } },
        conditions: [],
        actions: [{ type, layerId: layer.id }],
      })),
    );
    vi.advanceTimersByTime(2000);
    show('showLayer');
    // The layer holds the slide at 2 s; the learner pauses, then the layer closes.
    vi.advanceTimersByTime(1000);
    player.pause();
    show('hideLayer');
    vi.advanceTimersByTime(60_000);
    expect(player.currentSlideIndex).toBe(0);
    expect(player.slidePosition.atMs).toBe(2000);
    player.play();
    vi.advanceTimersByTime(2999);
    expect(player.currentSlideIndex).toBe(0);
    vi.advanceTimersByTime(1);
    expect(player.currentSlideIndex).toBe(1);
  });
});

describe('the play/pause button', () => {
  it('is named by what a press does, in the learner’s language', () => {
    const { player, play } = mount();
    expect(play.getAttribute('aria-label')).toBe('Pause');
    play.click();
    expect(player.paused).toBe(true);
    expect(play.getAttribute('aria-label')).toBe('Play');
    player.setLanguage('ar');
    expect(play.getAttribute('aria-label')).toBe('تشغيل');
    play.click();
    expect(play.getAttribute('aria-label')).toBe('إيقاف مؤقت');
  });

  it('comes first in the bar’s media controls', () => {
    const { root } = mount();
    expect(root.querySelector('.haoua-bar-media')?.firstElementChild?.className).toBe('haoua-play');
  });
});

describe('Space', () => {
  it('pauses and plays when focus is on nothing that uses it', () => {
    const { root, player } = mount();
    space(document.body);
    expect(player.paused).toBe(true);
    space(root.querySelector('.haoua-slide') as HTMLElement);
    expect(player.paused).toBe(false);
  });

  it('is left to buttons, sliders and other controls', () => {
    const { root, player, object } = mount();
    for (const control of [
      object('open'),
      root.querySelector('.haoua-next'),
      root.querySelector('.haoua-seekbar'),
      root.querySelector('.haoua-language'),
    ]) {
      space(control as HTMLElement);
      expect(player.paused).toBe(false);
    }
  });

  it('is not ours outside the course', () => {
    const { player } = mount();
    const elsewhere = document.createElement('div');
    document.body.append(elsewhere);
    space(elsewhere);
    expect(player.paused).toBe(false);
  });
});
