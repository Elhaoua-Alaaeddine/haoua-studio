import { describe, expect, it } from 'vitest';
import { fitStage } from './fit';

const STAGE = { width: 1280, height: 720 };

describe('fitStage', () => {
  it('fills a matching area exactly', () => {
    expect(fitStage({ width: 1280, height: 720 }, STAGE)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it('letterboxes top and bottom in a tall area', () => {
    expect(fitStage({ width: 640, height: 600 }, STAGE)).toEqual({ scale: 0.5, x: 0, y: 120 });
  });

  it('pillarboxes left and right in a wide area', () => {
    expect(fitStage({ width: 2000, height: 720 }, STAGE)).toEqual({ scale: 1, x: 360, y: 0 });
  });

  it('keeps a scale it is given, from the top left where it no longer fits', () => {
    expect(fitStage({ width: 640, height: 600 }, STAGE, 1)).toEqual({ scale: 1, x: 0, y: 0 });
    // Still room above and below: centred there, scrolled sideways.
    expect(fitStage({ width: 640, height: 600 }, STAGE, 0.75)).toEqual({
      scale: 0.75,
      x: 0,
      y: 30,
    });
  });

  it('copes with an area that has no size yet', () => {
    expect(fitStage({ width: 0, height: 0 }, STAGE)).toEqual({ scale: 1, x: 0, y: 0 });
  });
});
