import { describe, expect, it } from 'vitest';
import { canPlay } from './index';

describe('canPlay', () => {
  it('plays the current course format', () => {
    expect(canPlay(1)).toBe(true);
  });

  it('refuses newer or invalid formats', () => {
    expect(canPlay(2)).toBe(false);
    expect(canPlay(0)).toBe(false);
    expect(canPlay(1.5)).toBe(false);
  });
});
