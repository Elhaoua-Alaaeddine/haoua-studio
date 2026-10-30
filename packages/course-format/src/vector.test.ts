import { describe, expect, it } from 'vitest';
import {
  drawingColours,
  drawingParts,
  isSafeVectorValue,
  mapDrawingColours,
  type VectorDrawing,
} from './vector';

const drawing: VectorDrawing = {
  viewBox: [0, 0, 100, 100],
  nodes: [
    {
      tag: 'g',
      part: 'bulb',
      attrs: { fill: 'role:primary' },
      children: [{ tag: 'circle', attrs: { cx: '50', cy: '50', r: '20', stroke: '#112233' } }],
    },
    { tag: 'path', attrs: { d: 'M0 0 L10 10', fill: 'none', stroke: 'role:accent+20' } },
  ],
};

describe('vector drawings', () => {
  it('allow numbers, path data, colours and transforms', () => {
    expect(isSafeVectorValue('d', 'M10,20 L30 40 Z')).toBe(true);
    expect(isSafeVectorValue('transform', 'rotate(45 320 330)')).toBe(true);
    expect(isSafeVectorValue('fill', '#1E40AF')).toBe(true);
    expect(isSafeVectorValue('fill', 'currentColor')).toBe(true);
    expect(isSafeVectorValue('stroke', 'role:background+20')).toBe(true);
  });

  it('refuse anything that could reach outside the drawing', () => {
    expect(isSafeVectorValue('onload', 'alert(1)')).toBe(false);
    expect(isSafeVectorValue('href', '#a')).toBe(false);
    expect(isSafeVectorValue('style', 'fill:red')).toBe(false);
    expect(isSafeVectorValue('fill', 'url(#gradient)')).toBe(false);
    expect(isSafeVectorValue('fill', 'red; background: url(x)')).toBe(false);
    expect(isSafeVectorValue('d', 'javascript:alert(1)')).toBe(false);
    expect(isSafeVectorValue('transform', 'expression(alert(1))')).toBe(false);
    expect(isSafeVectorValue('width', '"100"')).toBe(false);
  });

  it('map every fill and stroke, inside groups too', () => {
    const mapped = mapDrawingColours(drawing, (colour) => colour.toLowerCase());
    expect(drawingColours(mapped)).toEqual(['role:primary', '#112233', 'none', 'role:accent+20']);
    expect(drawingColours(drawing)).toContain('role:primary');
    expect(drawingParts(drawing)).toEqual(['bulb']);
  });
});
