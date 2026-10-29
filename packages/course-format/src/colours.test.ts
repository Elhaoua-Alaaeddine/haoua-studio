import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  DEFAULT_PALETTE,
  MIN_CONTRAST,
  parseRole,
  resolveColour,
  roleColour,
  tintHex,
} from './colours';

describe('colour roles', () => {
  it('writes and reads roles with a tint', () => {
    expect(roleColour('primary')).toBe('role:primary');
    expect(roleColour('background', 20)).toBe('role:background+20');
    expect(roleColour('accent', -150)).toBe('role:accent-100');
    expect(parseRole('role:background+20')).toEqual({ role: 'background', tint: 20 });
    expect(parseRole('role:textAccent')).toEqual({ role: 'textAccent', tint: 0 });
    expect(parseRole('#1E40AF')).toBeNull();
    expect(parseRole('role:unknown')).toBeNull();
    expect(parseRole(null)).toBeNull();
  });

  it('resolves roles from the palette and leaves fixed colours alone', () => {
    expect(resolveColour('role:primary', DEFAULT_PALETTE)).toBe('#1E40AF');
    expect(resolveColour('role:bodyText', { ...DEFAULT_PALETTE, bodyText: '#ffffff' })).toBe(
      '#FFFFFF',
    );
    expect(resolveColour('#FEF2F2', DEFAULT_PALETTE)).toBe('#FEF2F2');
    expect(resolveColour(null, DEFAULT_PALETTE)).toBeNull();
  });

  it('tints towards white or black', () => {
    expect(tintHex('#1E40AF', 0)).toBe('#1E40AF');
    expect(tintHex('#000000', 50)).toBe('#808080');
    expect(tintHex('#FFFFFF', -50)).toBe('#808080');
    expect(tintHex('#1E40AF', 100)).toBe('#FFFFFF');
    expect(tintHex('#1E40AF', -100)).toBe('#000000');
  });
});

describe('contrast', () => {
  it('measures as WCAG does', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBe(1);
    // The starter's body text on white, and white text on its primary buttons.
    expect(contrastRatio('#1F2937', '#FFFFFF')).toBeGreaterThan(MIN_CONTRAST);
    expect(contrastRatio('#FFFFFF', '#1E40AF')).toBeGreaterThan(MIN_CONTRAST);
    expect(contrastRatio('#FFFFFF', '#FACC15')).toBeLessThan(MIN_CONTRAST);
  });
});
