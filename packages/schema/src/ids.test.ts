import { describe, expect, it } from 'vitest';
import { isEntityId, newId, sequentialIds } from './ids';

describe('newId', () => {
  it('makes 12-character alphanumeric IDs', () => {
    for (let i = 0; i < 100; i++) expect(newId()).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('does not repeat across many IDs', () => {
    const ids = new Set(Array.from({ length: 20_000 }, newId));
    expect(ids.size).toBe(20_000);
  });

  it('uses the whole alphabet', () => {
    const seen = new Set(Array.from({ length: 2_000 }, newId).join(''));
    expect(seen.size).toBe(62);
  });
});

describe('isEntityId', () => {
  it('accepts generated IDs and rejects anything else', () => {
    expect(isEntityId(newId())).toBe(true);
    expect(isEntityId('builtin.score')).toBe(false);
    expect(isEntityId('short')).toBe(false);
    expect(isEntityId(42)).toBe(false);
  });
});

describe('sequentialIds', () => {
  it('makes predictable valid IDs', () => {
    const next = sequentialIds('s');
    expect([next(), next()]).toEqual(['s00000000001', 's00000000002']);
    expect(isEntityId(next())).toBe(true);
  });
});
