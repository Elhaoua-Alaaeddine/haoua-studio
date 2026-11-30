import type { Course, Slide } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// A slide's navigation (stage W, ADR 0027): revisit, hidden buttons, the menu.

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
  vi.useRealTimers();
});

/**
 * Slide one: a box that can be selected, a button that shows its layer, and a timeline-start
 * trigger that counts how often the slide starts, in the Attempts variable.
 */
function course(revisit?: Slide['revisit']): Course {
  const value = testCourse(
    [
      { ...textObject('box', 'Box', 'مربع'), states: { selected: {} } },
      textObject('opener', 'Open', 'افتح'),
    ],
    [textObject('more', 'More', 'المزيد')],
  );
  const first = value.slides[0] as Slide;
  first.base.triggers = [
    {
      id: 'opens',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'opener' } },
      conditions: [],
      actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
    },
    {
      id: 'counts',
      enabled: true,
      event: { type: 'timelineStart' },
      conditions: [],
      actions: [
        { type: 'setVariable', variableId: 'attempts0001', operation: { kind: 'add', amount: 1 } },
      ],
    },
  ];
  if (revisit) first.revisit = revisit;
  return value;
}

function mount(value: Course) {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, value, { language: 'en' });
  mounted.push(player);
  const click = (objectId: string) =>
    player.dispatch({ type: 'click', target: { kind: 'object', objectId } });
  return { root, player, click };
}

/** Selects the box, opens the layer, goes to slide two and back. */
function leaveAndComeBack(player: Player, click: (id: string) => void) {
  click('box');
  click('opener');
  player.goToSlide(1);
  player.goToSlide(0);
}

describe('when the learner comes back to a slide', () => {
  it('by default, the timeline starts again with its layers closed; objects keep their states', () => {
    const { player, click } = mount(course());
    leaveAndComeBack(player, click);
    expect(player.snapshot.visibleLayers).toEqual([]);
    expect(player.snapshot.objectStates).toEqual({ box: 'selected', opener: 'visited' });
    // Started at the first visit (2 + 1) and again on return.
    expect(player.snapshot.variables.attempts0001).toBe(4);
  });

  it('“resume” brings back the open layer, without starting again', () => {
    const { player, click } = mount(course('resume'));
    leaveAndComeBack(player, click);
    expect(player.snapshot.visibleLayers).toEqual(['layer0000001']);
    expect(player.snapshot.objectStates).toEqual({ box: 'selected', opener: 'visited' });
    expect(player.snapshot.variables.attempts0001).toBe(3);
  });

  it('“resume” carries on where the timeline was', () => {
    vi.useFakeTimers();
    const { player } = mount(course('resume'));
    vi.advanceTimersByTime(2000);
    player.goToSlide(1);
    vi.advanceTimersByTime(10_000);
    player.goToSlide(0);
    expect(player.slidePosition.atMs).toBeGreaterThanOrEqual(2000);
    expect(player.slidePosition.atMs).toBeLessThan(2500);
  });

  it('“reset” starts afresh, objects back to normal', () => {
    const { player, click } = mount(course('reset'));
    leaveAndComeBack(player, click);
    expect(player.snapshot.visibleLayers).toEqual([]);
    expect(player.snapshot.objectStates).toEqual({});
    expect(player.snapshot.variables.attempts0001).toBe(4);
  });
});

describe('the bar and the menu', () => {
  it('hide the buttons a slide hides, which can’t be pressed either', () => {
    const value = course();
    (value.slides[1] as Slide).hideButtons = ['previous', 'next'];
    const { root, player } = mount(value);
    const previous = () => root.querySelector<HTMLButtonElement>('.haoua-previous');
    const next = () => root.querySelector<HTMLButtonElement>('.haoua-next');
    expect(previous()?.hidden).toBe(false);
    player.goToSlide(1);
    expect(previous()?.hidden).toBe(true);
    expect(next()?.hidden).toBe(true);
    player.press('previous');
    expect(player.currentSlideIndex).toBe(1);
  });

  it('leave out a slide the course leaves out of the menu, keeping the others’ numbers', () => {
    const value = course();
    (value.slides[0] as Slide).hideFromMenu = true;
    const { root } = mount(value);
    const items = [...root.querySelectorAll('.haoua-menu-item')].map((item) =>
      item.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(items).toEqual(['2Two', 'Accessibility']);
  });
});
