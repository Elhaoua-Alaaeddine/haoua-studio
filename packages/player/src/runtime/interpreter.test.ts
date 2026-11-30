import type { Action, Course, Layer, Trigger, TriggerEvent } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { testCourse } from '../test-course';
import { clickableObjects, dispatch, handlesPlayerButton } from './interpreter';
import { initialState, type PlayerState } from './state';

let counter = 0;
function trigger(event: TriggerEvent, actions: Action[], extra: Partial<Trigger> = {}): Trigger {
  return { id: `t${counter++}`, enabled: true, event, conditions: [], actions, ...extra };
}
const click = (objectId: string): TriggerEvent => ({
  type: 'click',
  target: { kind: 'object', objectId },
});
const clickPlayer = (button: 'next' | 'previous' | 'submit'): TriggerEvent => ({
  type: 'click',
  target: { kind: 'player', button },
});

/** Three slides; slide 1 has a "Tip" layer. Triggers are passed per layer. */
function course(triggers: {
  base1?: Trigger[];
  tip?: Trigger[];
  base2?: Trigger[];
  base3?: Trigger[];
}): Course {
  const c = testCourse();
  const [one, two] = c.slides;
  if (!one || !two) throw new Error('fixture');
  const tip: Layer = { id: 'tip', name: 'Tip', objects: [], triggers: triggers.tip ?? [] };
  return {
    ...c,
    variables: [
      { id: 'seen', name: 'Seen', type: 'boolean', defaultValue: false },
      { id: 'count', name: 'Count', type: 'number', defaultValue: 1 },
    ],
    slides: [
      { ...one, base: { ...one.base, triggers: triggers.base1 ?? [] }, layers: [tip] },
      { ...two, base: { ...two.base, triggers: triggers.base2 ?? [] } },
      {
        ...two,
        id: 'slide0000003',
        base: { ...two.base, id: 'base3', triggers: triggers.base3 ?? [] },
      },
    ],
  };
}

function start(c: Course): PlayerState {
  return dispatch(c, initialState(c), { type: 'slideStart' }).state;
}

describe('dispatch', () => {
  it('runs timeline-start triggers when a slide starts', () => {
    const c = course({ base1: [trigger({ type: 'timelineStart' }, [{ type: 'submitResults' }])] });
    // No questions in this course, so the score is 0 and below the pass mark.
    expect(dispatch(c, initialState(c), { type: 'slideStart' }).effects).toEqual([
      { type: 'resultsSubmitted', score: 0, passed: false, reported: true, final: false },
    ]);
  });

  it('shows a layer on click and starts that layer’s timeline', () => {
    const c = course({
      base1: [trigger(click('why'), [{ type: 'showLayer', layerId: 'tip' }])],
      tip: [
        trigger({ type: 'timelineStart' }, [
          { type: 'setVariable', variableId: 'seen', operation: { kind: 'set', value: true } },
        ]),
      ],
    });
    const { state } = dispatch(c, start(c), {
      type: 'click',
      target: { kind: 'object', objectId: 'why' },
    });
    expect(state.visibleLayers).toEqual(['tip']);
    expect(state.variables.seen).toBe(true);
  });

  it('ignores triggers on hidden layers until the layer is shown', () => {
    const c = course({ tip: [trigger(click('close'), [{ type: 'hideLayer', layerId: 'tip' }])] });
    const hidden = dispatch(c, start(c), {
      type: 'click',
      target: { kind: 'object', objectId: 'close' },
    });
    expect(hidden.state.visibleLayers).toEqual([]);
    const shown = { ...start(c), visibleLayers: ['tip'] };
    expect(
      dispatch(c, shown, { type: 'click', target: { kind: 'object', objectId: 'close' } }).state
        .visibleLayers,
    ).toEqual([]);
  });

  it('skips disabled triggers', () => {
    const c = course({
      base1: [trigger(click('x'), [{ type: 'showLayer', layerId: 'tip' }], { enabled: false })],
    });
    expect(
      dispatch(c, start(c), { type: 'click', target: { kind: 'object', objectId: 'x' } }).state
        .visibleLayers,
    ).toEqual([]);
  });

  it('runs a trigger only when all its conditions hold', () => {
    const showTip: Action[] = [{ type: 'showLayer', layerId: 'tip' }];
    const c = course({
      base1: [
        trigger(click('a'), showTip, {
          conditions: [
            { variableId: 'count', operator: 'greaterOrEqual', value: 2 },
            { variableId: 'builtin.language', operator: 'equals', value: 'en' },
          ],
        }),
      ],
    });
    const event = { type: 'click', target: { kind: 'object', objectId: 'a' } } as const;
    expect(dispatch(c, start(c), event).state.visibleLayers).toEqual([]);
    const counted = { ...start(c), variables: { ...start(c).variables, count: 2 } };
    expect(dispatch(c, counted, event).state.visibleLayers).toEqual(['tip']);
    expect(dispatch(c, { ...counted, language: 'ar' }, event).state.visibleLayers).toEqual([]);
  });

  it('adjusts variables and ignores changes of the wrong type', () => {
    const op = (operation: Extract<Action, { type: 'setVariable' }>['operation'], id = 'count') =>
      trigger(click(`${id}-${operation.kind}`), [
        { type: 'setVariable', variableId: id, operation },
      ]);
    const c = course({
      base1: [
        op({ kind: 'add', amount: 5 }),
        op({ kind: 'subtract', amount: 2 }),
        op({ kind: 'toggle' }, 'seen'),
        op({ kind: 'set', value: 'text' }),
        op({ kind: 'set', value: 3 }, 'missing'),
      ],
    });
    let state = start(c);
    for (const objectId of [
      'count-add',
      'count-subtract',
      'seen-toggle',
      'count-set',
      'missing-set',
    ]) {
      state = dispatch(c, state, { type: 'click', target: { kind: 'object', objectId } }).state;
    }
    expect(state.variables).toEqual({ seen: true, count: 4 });
  });

  it('jumps, starts the new slide, and skips what was left on the old one', () => {
    const c = course({
      base1: [
        trigger(clickPlayer('next'), [
          { type: 'jumpToSlide', target: { kind: 'next' } },
          { type: 'showLayer', layerId: 'tip' },
        ]),
        trigger(clickPlayer('next'), [{ type: 'submitResults' }]),
      ],
      base2: [
        trigger({ type: 'timelineStart' }, [
          { type: 'setVariable', variableId: 'seen', operation: { kind: 'set', value: true } },
        ]),
      ],
    });
    const result = dispatch(
      c,
      { ...start(c), visibleLayers: [], objectVisibility: { a: false } },
      {
        type: 'click',
        target: { kind: 'player', button: 'next' },
      },
    );
    expect(result.state.slideIndex).toBe(1);
    expect(result.state.visibleLayers).toEqual([]);
    expect(result.state.objectVisibility).toEqual({});
    expect(result.state.visited).toEqual(['slide0000001', 'slide0000002']);
    // The new slide's timeline started; the old slide's second trigger never ran.
    expect(result.state.variables.seen).toBe(true);
    expect(result.effects).toEqual([]);
  });

  it('jumps to a named slide or back, and ignores jumps off either end', () => {
    const c = course({
      base1: [
        trigger(click('third'), [
          { type: 'jumpToSlide', target: { kind: 'slide', slideId: 'slide0000003' } },
        ]),
        trigger(click('back'), [{ type: 'jumpToSlide', target: { kind: 'previous' } }]),
      ],
    });
    const at = (objectId: string, state = start(c)) =>
      dispatch(c, state, { type: 'click', target: { kind: 'object', objectId } }).state;
    expect(at('third').slideIndex).toBe(2);
    expect(at('back').slideIndex).toBe(0);
  });

  it('stops a course whose slides jump to each other forever', () => {
    const c = course({
      base1: [
        trigger({ type: 'timelineStart' }, [{ type: 'jumpToSlide', target: { kind: 'next' } }]),
      ],
      base2: [
        trigger({ type: 'timelineStart' }, [{ type: 'jumpToSlide', target: { kind: 'previous' } }]),
      ],
    });
    const result = dispatch(c, initialState(c), { type: 'slideStart' });
    expect([0, 1]).toContain(result.state.slideIndex);
  });

  it('changes the language and moves on, as the language-choice slide does', () => {
    const c = course({
      base1: [
        trigger(click('arabic'), [
          { type: 'changeLanguage', language: 'ar' },
          { type: 'jumpToSlide', target: { kind: 'next' } },
        ]),
      ],
    });
    const { state } = dispatch(c, start(c), {
      type: 'click',
      target: { kind: 'object', objectId: 'arabic' },
    });
    expect([state.language, state.slideIndex]).toEqual(['ar', 1]);
  });

  it('shows and hides objects', () => {
    const c = course({
      base1: [
        trigger(click('show'), [{ type: 'showObject', objectId: 'secret' }]),
        trigger(click('hide'), [{ type: 'hideObject', objectId: 'title' }]),
      ],
    });
    let state = start(c);
    for (const objectId of ['show', 'hide']) {
      state = dispatch(c, state, { type: 'click', target: { kind: 'object', objectId } }).state;
    }
    expect(state.objectVisibility).toEqual({ secret: true, title: false });
  });

  it('asks the player to open the link for the current language', () => {
    const c = course({
      base1: [
        trigger(click('policy'), [
          { type: 'openUrl', url: { en: 'https://example.com/policy', ar: '' } },
        ]),
      ],
    });
    const result = dispatch(
      c,
      { ...start(c), language: 'ar' },
      {
        type: 'click',
        target: { kind: 'object', objectId: 'policy' },
      },
    );
    expect(result.effects).toEqual([{ type: 'openUrl', url: 'https://example.com/policy' }]);
  });
});

describe('helpers', () => {
  it('tells the chrome which player buttons do something on this slide', () => {
    const c = course({
      base1: [trigger(clickPlayer('next'), [{ type: 'jumpToSlide', target: { kind: 'next' } }])],
    });
    expect(handlesPlayerButton(c, start(c), 'next')).toBe(true);
    expect(handlesPlayerButton(c, start(c), 'submit')).toBe(false);
  });

  it('lists the objects that react to clicks', () => {
    const c = course({
      base1: [trigger(click('why'), [])],
      tip: [trigger(click('close'), [])],
    });
    expect([...clickableObjects(c.slides[0] as Course['slides'][number])]).toEqual([
      'why',
      'close',
    ]);
  });
});
