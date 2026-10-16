import { describe, expect, it } from 'vitest';
import {
  bounds,
  boxFrom,
  contains,
  hitTest,
  intersects,
  resize,
  rounded,
  snapLines,
  snapMove,
  snapResize,
  stepZoom,
} from './geometry';

const rect = (x: number, y: number, width: number, height: number, rotation = 0) => ({
  x,
  y,
  width,
  height,
  rotation,
});

describe('hit testing', () => {
  it('finds the topmost object under the pointer, rotation included', () => {
    const items = [
      { id: 'back', rect: rect(0, 0, 200, 200) },
      { id: 'front', rect: rect(50, 50, 100, 100) },
    ];
    expect(hitTest(items, { x: 60, y: 60 })?.id).toBe('front');
    expect(hitTest(items, { x: 10, y: 10 })?.id).toBe('back');
    expect(hitTest(items, { x: 300, y: 300 })).toBeNull();
    // A thin bar turned 90°: its ends now point up and down.
    const bar = rect(0, 45, 100, 10, 90);
    expect(contains(bar, { x: 50, y: 5 })).toBe(true);
    expect(contains(bar, { x: 5, y: 50 })).toBe(false);
  });

  it('selects with a dragged box whichever way it was drawn', () => {
    const box = boxFrom({ x: 100, y: 100 }, { x: 20, y: 30 });
    expect(box).toEqual({ x: 20, y: 30, width: 80, height: 70 });
    expect(intersects(box, rect(90, 90, 50, 50))).toBe(true);
    expect(intersects(box, rect(100, 100, 50, 50))).toBe(false);
    expect(bounds([rect(0, 0, 10, 10), rect(20, 5, 10, 30)])).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 35,
    });
  });
});

describe('resizing', () => {
  const box = { x: 100, y: 100, width: 200, height: 100 };

  it('moves only the dragged edges', () => {
    expect(resize(box, 'e', 50, 999, false)).toEqual({ x: 100, y: 100, width: 250, height: 100 });
    expect(resize(box, 'nw', -10, -20, false)).toEqual({ x: 90, y: 80, width: 210, height: 120 });
  });

  it('never goes below the minimum size, keeping the opposite edge', () => {
    expect(resize(box, 'w', 500, 0, false)).toEqual({ x: 292, y: 100, width: 8, height: 100 });
  });

  it('keeps the ratio from a corner with Shift', () => {
    const result = resize(box, 'se', 100, 0, true);
    expect(result.width / result.height).toBeCloseTo(2);
    expect(result).toEqual({ x: 100, y: 100, width: 300, height: 150 });
  });
});

describe('snapping', () => {
  const stage = { x: 0, y: 0, width: 1280, height: 720 };
  const lines = snapLines(stage, [{ x: 400, y: 300, width: 200, height: 100 }]);

  it('pulls an edge or the centre onto nearby lines, per axis', () => {
    // Left edge 4 px right of the other object's left edge; centre 3 px above the stage middle.
    const snap = snapMove({ x: 404, y: 307, width: 100, height: 100 }, lines, 6);
    expect(snap.dx).toBe(-4);
    expect(snap.dy).toBe(3);
    expect(snap.guides).toEqual([
      { axis: 'x', at: 400 },
      { axis: 'y', at: 360 },
    ]);
  });

  it('leaves the box alone when nothing is close', () => {
    expect(snapMove({ x: 700, y: 500, width: 30, height: 30 }, lines, 6)).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
  });

  it('snaps only the edges a resize moves', () => {
    const { box, guides } = snapResize({ x: 100, y: 100, width: 297, height: 50 }, 'e', lines, 6);
    expect(box).toEqual({ x: 100, y: 100, width: 300, height: 50 });
    expect(guides).toEqual([{ axis: 'x', at: 400 }]);
  });
});

describe('zoom', () => {
  it('steps through the zoom levels', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(0.83, -1)).toBe(0.75);
    expect(stepZoom(3, 1)).toBe(3);
  });
});

describe('pixels', () => {
  it('stores whole pixels', () => {
    expect(rounded({ x: 10.4, y: 10.6, width: 99.5, height: 20.49 })).toEqual({
      x: 10,
      y: 11,
      width: 100,
      height: 20,
    });
  });
});
