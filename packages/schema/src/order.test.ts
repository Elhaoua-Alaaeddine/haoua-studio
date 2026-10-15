import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { moveId, orderedIds, removeId } from './order';

function setup(order: string[], entities: string[]) {
  const doc = new Y.Doc();
  const array = doc.getArray<string>('order');
  const map = doc.getMap<unknown>('entities');
  array.push(order);
  for (const id of entities) map.set(id, true);
  return { array, map };
}

describe('orderedIds', () => {
  it('follows the order array', () => {
    const { array, map } = setup(['b', 'a', 'c'], ['a', 'b', 'c']);
    expect(orderedIds(array, map)).toEqual(['b', 'a', 'c']);
  });

  it('keeps the first of duplicate entries', () => {
    const { array, map } = setup(['a', 'b', 'a', 'c', 'b'], ['a', 'b', 'c']);
    expect(orderedIds(array, map)).toEqual(['a', 'b', 'c']);
  });

  it('skips deleted entities', () => {
    const { array, map } = setup(['a', 'gone', 'b'], ['a', 'b']);
    expect(orderedIds(array, map)).toEqual(['a', 'b']);
  });

  it('appends entities missing from the order, sorted so every device agrees', () => {
    const { array, map } = setup(['b'], ['b', 'z', 'a']);
    expect(orderedIds(array, map)).toEqual(['b', 'a', 'z']);
  });
});

describe('removeId', () => {
  it('removes every occurrence', () => {
    const { array } = setup(['a', 'b', 'a'], ['a', 'b']);
    removeId(array, 'a');
    expect(array.toArray()).toEqual(['b']);
  });
});

describe('moveId', () => {
  it('moves an entity to a visible position', () => {
    const { array, map } = setup(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']);
    moveId(array, map, 'd', 1);
    expect(orderedIds(array, map)).toEqual(['a', 'd', 'b', 'c']);
    moveId(array, map, 'a', 3);
    expect(orderedIds(array, map)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('counts positions in the visible order, ignoring stale entries', () => {
    const { array, map } = setup(['gone', 'a', 'gone', 'b', 'c'], ['a', 'b', 'c']);
    moveId(array, map, 'c', 1);
    expect(orderedIds(array, map)).toEqual(['a', 'c', 'b']);
  });

  it('clamps positions outside the list', () => {
    const { array, map } = setup(['a', 'b'], ['a', 'b']);
    moveId(array, map, 'a', 99);
    expect(orderedIds(array, map)).toEqual(['b', 'a']);
    moveId(array, map, 'a', -5);
    expect(orderedIds(array, map)).toEqual(['a', 'b']);
  });

  it('collapses duplicates of the moved entity', () => {
    const { array, map } = setup(['a', 'b', 'a'], ['a', 'b']);
    moveId(array, map, 'a', 1);
    expect(array.toArray()).toEqual(['b', 'a']);
  });
});
