import { describe, expect, it } from 'vitest';
import { alignBoxes, distributeBoxes } from './align';

// Align and distribute (Phase 5, ADR 0041).

const stage = { width: 1280, height: 720 };
const boxes = new Map([
  ['a', { x: 100, y: 100, width: 100, height: 50 }],
  ['b', { x: 300, y: 250, width: 200, height: 100 }],
]);

describe('aligning', () => {
  it('aligns two or more to their own bounds; start is the left in English, the right in Arabic', () => {
    expect(alignBoxes(boxes, 'start', stage, false)).toEqual(new Map([['b', { x: 100 }]]));
    expect(alignBoxes(boxes, 'start', stage, true)).toEqual(new Map([['a', { x: 400 }]]));
    expect(alignBoxes(boxes, 'end', stage, false)).toEqual(new Map([['a', { x: 400 }]]));
    expect(alignBoxes(boxes, 'center', stage, false)).toEqual(
      new Map([
        ['a', { x: 250 }],
        ['b', { x: 200 }],
      ]),
    );
    expect(alignBoxes(boxes, 'bottom', stage, false)).toEqual(new Map([['a', { y: 300 }]]));
    expect(alignBoxes(boxes, 'middle', stage, false).get('a')).toEqual({ y: 200 });
  });

  it('aligns one object to the slide', () => {
    const one = new Map([['a', { x: 100, y: 100, width: 100, height: 50 }]]);
    expect(alignBoxes(one, 'center', stage, false)).toEqual(new Map([['a', { x: 590 }]]));
    expect(alignBoxes(one, 'start', stage, true)).toEqual(new Map([['a', { x: 1180 }]]));
    expect(alignBoxes(one, 'bottom', stage, false)).toEqual(new Map([['a', { y: 670 }]]));
  });
});

describe('distributing', () => {
  it('evens the gaps between three or more, keeping the first and last where they are', () => {
    const three = new Map([
      ['a', { x: 0, y: 0, width: 100, height: 10 }],
      ['c', { x: 900, y: 0, width: 100, height: 10 }],
      ['b', { x: 150, y: 0, width: 200, height: 10 }],
    ]);
    expect(distributeBoxes(three, 'across')).toEqual(new Map([['b', { x: 400 }]]));
    expect(distributeBoxes(new Map([...three].slice(0, 2)), 'across').size).toBe(0);
  });
});
