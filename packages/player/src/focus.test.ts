import type { Course, CourseObject } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// Focus on slide change and on layers closing, and the slide announced (stage X, ADR 0029).

function button(id: string): CourseObject {
  const text = textObject(id, id, id) as Extract<CourseObject, { type: 'text' }>;
  return { ...text, type: 'button', style: { ...text.style, fill: '#1E40AF' } } as CourseObject;
}

/** Slide one: "open" shows the layer, whose "close" hides it; "go" jumps to slide two. */
function course(): Course {
  const result = testCourse([button('open'), button('go')], [button('close')]);
  const slide = result.slides[0];
  if (!slide) throw new Error('no slide');
  const click = (objectId: string) => ({
    type: 'click' as const,
    target: { kind: 'object' as const, objectId },
  });
  slide.base.triggers = [
    {
      id: 't1',
      enabled: true,
      event: click('open'),
      conditions: [],
      actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
    },
    {
      id: 't2',
      enabled: true,
      event: click('go'),
      conditions: [],
      actions: [{ type: 'jumpToSlide', target: { kind: 'slide', slideId: 'slide0000002' } }],
    },
  ];
  const layer = slide.layers[0];
  if (!layer) throw new Error('no layer');
  layer.triggers = [
    {
      id: 't3',
      enabled: true,
      event: click('close'),
      conditions: [],
      actions: [{ type: 'hideLayer', layerId: 'layer0000001' }],
    },
  ];
  return result;
}

const players: Player[] = [];
afterEach(() => {
  for (const player of players.splice(0)) player.destroy();
  document.body.replaceChildren();
});

function mount(language: 'en' | 'ar' = 'en') {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course(), { language });
  players.push(player);
  const object = (id: string) =>
    root.querySelector<HTMLElement>(`[data-object-id="${id}"]`) as HTMLElement;
  return { root, player, object };
}

describe('the slide announcement', () => {
  it('says the new slide’s number and title, politely, in the learner’s language', () => {
    const { root, player } = mount();
    const announcer = root.querySelector('.haoua-announcer');
    expect(announcer?.getAttribute('role')).toBe('status');
    // Not on the first slide when the course starts: the page itself says where it is.
    expect(announcer?.textContent).toBe('');
    player.goToSlide(1);
    expect(announcer?.textContent).toBe('Slide 2 of 2: Two');
    player.setLanguage('ar');
    player.goToSlide(0);
    expect(announcer?.textContent).toBe('الشريحة 1 من 2: واحد');
  });
});

describe('focus', () => {
  it('stays on a control that is still there when the slide changes', () => {
    const { root, player } = mount();
    const menu = root.querySelector<HTMLElement>('.haoua-menu-button');
    menu?.focus();
    player.goToSlide(1);
    expect(document.activeElement).toBe(menu);
  });

  it('moves to the new slide when the control that had it went with the old one', () => {
    const { root, object } = mount();
    object('go').focus();
    object('go').click();
    const slide = root.querySelector<HTMLElement>('.haoua-slide');
    expect(slide?.dataset.slideId).toBe('slide0000002');
    expect(document.activeElement).toBe(slide);
    expect(slide?.tabIndex).toBe(-1);
  });

  it('goes back to the button that opened a layer when the layer closes from inside', () => {
    const { object } = mount();
    object('open').focus();
    object('open').click();
    object('close').focus();
    object('close').click();
    expect(object('close').closest('[hidden]')).not.toBeNull();
    expect(document.activeElement).toBe(object('open'));
  });

  it('is left alone when a layer closes while focus is elsewhere', () => {
    const { root, player, object } = mount();
    object('open').click();
    const menu = root.querySelector<HTMLElement>('.haoua-menu-button');
    menu?.focus();
    player.dispatch({ type: 'click', target: { kind: 'object', objectId: 'close' } });
    expect(document.activeElement).toBe(menu);
  });
});
