import type { Course, Trigger } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { conditionsHold, dispatch, playerButtonReady } from './runtime/interpreter';
import { initialState } from './runtime/state';
import { testCourse, textObject } from './test-course';

// Conditions on object states, all or any of them, and "a variable changes" (stage T).

function course(triggers: Trigger[]): Course {
  const base = testCourse([textObject('b1', 'One', 'واحد'), textObject('b2', 'Two', 'اثنان')]);
  base.variables = [
    { id: 'score1', name: 'Q1 Score', type: 'number', defaultValue: 0 },
    { id: 'told', name: 'Told', type: 'boolean', defaultValue: false },
  ];
  const slide = base.slides[0];
  if (slide) slide.base.triggers = triggers;
  return base;
}

const trigger = (id: string, rest: Partial<Trigger>): Trigger => ({
  id,
  enabled: true,
  event: { type: 'timelineStart' },
  conditions: [],
  actions: [],
  ...rest,
});

describe('conditions', () => {
  it('test object states, "is" or "is not", and variables, needing all or any', () => {
    const played = course([]);
    let state = initialState(played, { language: 'en' });
    const visited = { kind: 'state', objectId: 'b2', is: true, state: 'visited' } as const;
    const notDisabled = { kind: 'state', objectId: 'b1', is: false, state: 'disabled' } as const;
    const over50 = { variableId: 'score1', operator: 'greaterThan', value: 50 } as const;
    expect(conditionsHold(played, state, [visited])).toBe(false);
    expect(conditionsHold(played, state, [notDisabled])).toBe(true);
    expect(conditionsHold(played, state, [over50, visited])).toBe(false);
    expect(conditionsHold(played, state, [over50, notDisabled], 'any')).toBe(true);
    state = {
      ...state,
      objectStates: { b2: 'visited' },
      variables: { ...state.variables, score1: 60 },
    };
    expect(conditionsHold(played, state, [over50, visited])).toBe(true);
    expect(conditionsHold(played, state, [], 'any')).toBe(true);
  });

  it('keep Next disabled until every reveal button is visited', () => {
    const played = course([
      trigger('next', {
        event: { type: 'click', target: { kind: 'player', button: 'next' } },
        conditions: [
          { kind: 'state', objectId: 'b1', is: true, state: 'visited' },
          { kind: 'state', objectId: 'b2', is: true, state: 'visited' },
        ],
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      }),
      trigger('open1', {
        event: { type: 'click', target: { kind: 'object', objectId: 'b1' } },
        actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
      }),
      trigger('open2', {
        event: { type: 'click', target: { kind: 'object', objectId: 'b2' } },
        actions: [{ type: 'showLayer', layerId: 'layer0000001' }],
      }),
    ]);
    let state = initialState(played, { language: 'en' });
    expect(playerButtonReady(played, state, 'next')).toBe(false);
    state = dispatch(played, state, {
      type: 'click',
      target: { kind: 'object', objectId: 'b1' },
    }).state;
    expect(playerButtonReady(played, state, 'next')).toBe(false);
    state = dispatch(played, state, {
      type: 'click',
      target: { kind: 'object', objectId: 'b2' },
    }).state;
    expect(playerButtonReady(played, state, 'next')).toBe(true);
  });
});

describe('"when a variable changes"', () => {
  it('runs when a trigger changes the value, not when it sets the same one', () => {
    const played = course([
      trigger('set', {
        event: { type: 'click', target: { kind: 'object', objectId: 'b1' } },
        actions: [
          { type: 'setVariable', variableId: 'score1', operation: { kind: 'add', amount: 10 } },
        ],
      }),
      trigger('same', {
        event: { type: 'click', target: { kind: 'object', objectId: 'b2' } },
        actions: [
          { type: 'setVariable', variableId: 'score1', operation: { kind: 'set', value: 10 } },
        ],
      }),
      trigger('changed', {
        event: { type: 'variableChange', variableId: 'score1' },
        actions: [{ type: 'setVariable', variableId: 'told', operation: { kind: 'toggle' } }],
      }),
    ]);
    let state = initialState(played, { language: 'en' });
    const click = (objectId: string) =>
      dispatch(played, state, { type: 'click', target: { kind: 'object', objectId } }).state;
    state = click('b1');
    expect(state.variables).toMatchObject({ score1: 10, told: true });
    // 10 again: no change, so "told" stays.
    state = click('b2');
    expect(state.variables).toMatchObject({ score1: 10, told: true });
    state = click('b1');
    expect(state.variables).toMatchObject({ score1: 20, told: false });
  });
});
