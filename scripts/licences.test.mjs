import { describe, expect, it } from 'vitest';
import { allowedBy, editorAllows, PLAYER_LICENCES } from './licences.mjs';

// The dependency licence lists (CLAUDE.md).

describe('licences', () => {
  it('let axe-core in test tools only, never in shipped code (user, 10 Nov 2026)', () => {
    expect(editorAllows('axe-core', 'MPL-2.0', { tests: true })).toBe(true);
    expect(editorAllows('axe-core', 'MPL-2.0')).toBe(false);
    expect(allowedBy('MPL-2.0', (l) => PLAYER_LICENCES.has(l))).toBe(false);
    // The exception names one package, not the licence.
    expect(editorAllows('some-mpl-package', 'MPL-2.0', { tests: true })).toBe(false);
  });

  it('keep the named editor exceptions for the editor and build tools', () => {
    expect(editorAllows('cssparser', 'MPL-2.0')).toBe(true);
    expect(editorAllows('tslib', '0BSD')).toBe(true);
    expect(editorAllows('left-pad', 'GPL-3.0')).toBe(false);
    expect(editorAllows('dual', 'MIT OR GPL-3.0')).toBe(true);
    expect(editorAllows('both', 'MIT AND GPL-3.0')).toBe(false);
  });
});
