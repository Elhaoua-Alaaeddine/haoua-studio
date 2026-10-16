/**
 * Windows' direction shortcut, which Arabic typists use in every text box: Ctrl with the
 * right Shift (or the right Ctrl with Shift) makes the paragraph right to left, Ctrl with
 * the left Shift makes it left to right. Only a press of those two keys alone counts.
 */

const MODIFIERS = new Set(['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight']);

/** The direction a finished key chord asks for (`event.code` of every key in it), or null. */
export function directionFromChord(codes: ReadonlySet<string>): 'rtl' | 'ltr' | null {
  if (![...codes].every((code) => MODIFIERS.has(code))) return null;
  const ctrl = codes.has('ControlLeft') || codes.has('ControlRight');
  const shift = codes.has('ShiftLeft') || codes.has('ShiftRight');
  if (!ctrl || !shift) return null;
  return codes.has('ShiftRight') || codes.has('ControlRight') ? 'rtl' : 'ltr';
}

/**
 * Follows key presses and reports a direction chord once all its keys are released. Any
 * other key in the chord (Ctrl+Shift+Z, say) cancels it.
 */
export class DirectionChord {
  private readonly down = new Set<string>();
  private chord = new Set<string>();

  keyDown(code: string): void {
    this.down.add(code);
    this.chord.add(code);
  }

  /** Returns the direction once the last key of a valid chord is released. */
  keyUp(code: string): 'rtl' | 'ltr' | null {
    this.down.delete(code);
    if (this.down.size > 0) return null;
    const result = directionFromChord(this.chord);
    this.chord = new Set();
    return result;
  }

  reset(): void {
    this.down.clear();
    this.chord = new Set();
  }
}
