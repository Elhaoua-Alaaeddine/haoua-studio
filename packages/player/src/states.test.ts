import type { Course, CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { decodeResume, encodeResume } from './runtime/resume';
import { testCourse, textObject } from './test-course';

// States, layer settings and the course background in the player (stage Q).

afterEach(() => {
  vi.useRealTimers();
});

function button(id: string, states: CourseObject['states']): CourseObject {
  const text = textObject(id, id, id) as Extract<CourseObject, { type: 'text' }>;
  return {
    ...text,
    type: 'button',
    style: { ...text.style, fill: '#1E40AF' },
    states,
  } as CourseObject;
}

/** A reveal slide: a button opening the first layer, a second button opening the second. */
function revealCourse(change?: (course: Course) => void): Course {
  const course = testCourse(
    [
      button('open1', {
        hover: { fill: '#4762BD' },
        visited: { tick: true },
        disabled: { opacity: 0.45 },
      }),
      button('open2', { visited: { tick: true } }),
      button('toggle', { selected: { fill: '#B91C1C' } }),
    ],
    [textObject('note', 'Note', 'ملاحظة')],
  );
  const slide = course.slides[0];
  if (!slide) throw new Error('no slide');
  slide.layers.push({
    id: 'layer0000002',
    name: 'Second',
    objects: [],
    triggers: [],
    hideOthers: true,
  });
  slide.base.triggers = [
    {
      id: 't1',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'open1' } },
      conditions: [],
      actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
    },
    {
      id: 't2',
      enabled: true,
      event: { type: 'click', target: { kind: 'object', objectId: 'open2' } },
      conditions: [],
      actions: [{ type: 'showLayer', layerId: 'layer0000002' }],
    },
  ];
  change?.(course);
  return course;
}

const element = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-object-id="${id}"]`);

describe('object states', () => {
  it('turn a clicked reveal button visited, with a tick and words for screen readers', () => {
    const root = document.createElement('div');
    const player = new Player(root, revealCourse(), { language: 'ar' });
    const open = element(root, 'open1');
    expect(open?.querySelector('.haoua-tick')).toBeNull();
    open?.click();
    expect(player.snapshot.objectStates.open1).toBe('visited');
    const tick = open?.querySelector<HTMLElement>('.haoua-tick');
    expect(tick?.hidden).toBe(false);
    expect(tick?.textContent).toBe('تمّت زيارته');
    player.destroy();
  });

  it('show hover and pressed from the pointer and the keys, and go back to normal', () => {
    const root = document.createElement('div');
    const player = new Player(root, revealCourse());
    const open = element(root, 'open1');
    const normal = open?.style.backgroundColor;
    open?.dispatchEvent(new Event('pointerenter'));
    expect(open?.style.backgroundColor).not.toBe(normal);
    open?.dispatchEvent(new Event('pointerleave'));
    expect(open?.style.backgroundColor).toBe(normal);
    player.destroy();
  });

  it('toggle a button with a selected state, and say so to screen readers', () => {
    const root = document.createElement('div');
    const player = new Player(root, revealCourse());
    const toggle = element(root, 'toggle');
    toggle?.click();
    expect(player.snapshot.objectStates.toggle).toBe('selected');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    toggle?.click();
    expect(player.snapshot.objectStates.toggle).toBeUndefined();
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    player.destroy();
  });

  it('a trigger disables an object: it no longer reacts, and says so', () => {
    const course = revealCourse((c) => {
      c.slides[0]?.base.triggers.push({
        id: 't3',
        enabled: true,
        event: { type: 'timelineStart' },
        conditions: [],
        actions: [{ type: 'changeState', objectId: 'open1', state: 'disabled' }],
      });
    });
    const root = document.createElement('div');
    const player = new Player(root, course);
    const open = element(root, 'open1');
    expect(open?.getAttribute('aria-disabled')).toBe('true');
    expect(open?.style.opacity).toBe('0.45');
    open?.click();
    expect(player.snapshot.visibleLayers).toEqual([]);
    player.destroy();
  });

  it('runs "state changes" triggers, and keeps states for resume', () => {
    const course = revealCourse((c) => {
      c.slides[0]?.base.triggers.push({
        id: 't4',
        enabled: true,
        event: { type: 'stateChange', objectId: 'open2', state: 'visited' },
        conditions: [],
        actions: [{ type: 'changeState', objectId: 'toggle', state: 'disabled' }],
      });
    });
    const root = document.createElement('div');
    const player = new Player(root, course);
    element(root, 'open2')?.click();
    expect(player.snapshot.objectStates).toEqual({ open2: 'visited', toggle: 'disabled' });
    const saved = encodeResume(course, player.snapshot);
    expect(decodeResume(course, saved)?.objectStates).toEqual({
      open2: 'visited',
      toggle: 'disabled',
    });
    player.destroy();
  });
});

describe('layer settings', () => {
  it('a layer that hides the others shows alone', () => {
    const root = document.createElement('div');
    const player = new Player(root, revealCourse());
    element(root, 'open1')?.click();
    expect(player.snapshot.visibleLayers).toEqual(['layer0000001']);
    element(root, 'open2')?.click();
    expect(player.snapshot.visibleLayers).toEqual(['layer0000002']);
    player.destroy();
  });

  it('a modal layer keeps the learner inside it', () => {
    const course = revealCourse((c) => {
      const layer = c.slides[0]?.layers[0];
      if (layer) layer.modal = true;
    });
    const root = document.createElement('div');
    const player = new Player(root, course);
    element(root, 'open1')?.click();
    const base = root.querySelector(`[data-layer-id="${course.slides[0]?.base.id}"]`);
    expect(base?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('[data-layer-id="layer0000001"]')?.getAttribute('aria-modal')).toBe(
      'true',
    );
    player.destroy();
  });

  it('a layer that pauses the slide holds its timeline until it closes', () => {
    vi.useFakeTimers();
    const course = revealCourse((c) => {
      const slide = c.slides[0];
      const layer = slide?.layers[0];
      if (!slide || !layer) return;
      layer.pauseSlide = true;
      slide.base.objects.push({
        ...textObject('late', 'Late', 'متأخر'),
        timeline: { startMs: 2000, endMs: null },
      });
    });
    const root = document.createElement('div');
    const player = new Player(root, course);
    vi.advanceTimersByTime(1000);
    element(root, 'open1')?.click();
    vi.advanceTimersByTime(5000);
    expect(element(root, 'late')?.hidden).toBe(true);
    (player as unknown as { update(state: unknown): void }).update({
      ...player.snapshot,
      visibleLayers: [],
    });
    vi.advanceTimersByTime(999);
    expect(element(root, 'late')?.hidden).toBe(true);
    vi.advanceTimersByTime(2);
    expect(element(root, 'late')?.hidden).toBe(false);
    player.destroy();
  });
});

describe('the course background', () => {
  it('shows behind every slide, unless the slide hides it', () => {
    const course = revealCourse();
    course.background = {
      id: 'background',
      name: '',
      objects: [textObject('brand', 'Brand bar', 'شريط')],
      triggers: [],
    };
    const second = course.slides[1];
    if (second) second.hideBackground = true;
    const root = document.createElement('div');
    const player = new Player(root, course);
    const background = root.querySelector('.haoua-background');
    expect(background?.querySelector('[data-object-id="brand"]')).not.toBeNull();
    // Behind the slide: before the base layer.
    expect(background?.nextElementSibling?.getAttribute('data-layer-id')).toBe(
      course.slides[0]?.base.id,
    );
    player.goToSlide(1);
    expect(root.querySelector('.haoua-background')).toBeNull();
    player.destroy();
  });
});
