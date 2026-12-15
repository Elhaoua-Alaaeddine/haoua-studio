import { describe, expect, it } from 'vitest';
import { commandFor, isSplitKey, SHORTCUT_LIST, SPLIT_KEYS } from './shortcuts';

// Session 3 on 0.8.7: S and Ctrl+B split the selected recording, on the timeline only.
const key = (code: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  key: code.replace('Key', '').toLowerCase(),
  code,
  ctrlKey: !!mods.ctrl,
  shiftKey: !!mods.shift,
  altKey: !!mods.alt,
});

describe('the timeline’s split keys', () => {
  it('are S and Ctrl+B, by the physical key, with no other modifier', () => {
    expect(isSplitKey(key('KeyS'))).toBe(true);
    expect(isSplitKey(key('KeyB', { ctrl: true }))).toBe(true);
    // The Arabic layout types "س" on that key: still S.
    expect(isSplitKey({ ...key('KeyS'), key: 'س' })).toBe(true);
    expect(isSplitKey(key('KeyS', { ctrl: true }))).toBe(false);
    expect(isSplitKey(key('KeyB'))).toBe(false);
    expect(isSplitKey(key('KeyB', { ctrl: true, shift: true }))).toBe(false);
    expect(isSplitKey(key('KeyK', { ctrl: true }))).toBe(false);
  });

  it('aren’t editor-wide commands, so typing and Ctrl+S, Ctrl+K and bold keep theirs', () => {
    expect(commandFor(key('KeyS'))).toBeNull();
    expect(commandFor(key('KeyB', { ctrl: true }))).toBeNull();
    expect(commandFor(key('KeyS', { ctrl: true }))).toBe('save');
  });

  it('are in the Keyboard shortcuts list, under Timeline', () => {
    const timeline = SHORTCUT_LIST.find((area) => area.area === 'keys.areaTimeline');
    expect(timeline?.items).toContainEqual([SPLIT_KEYS, 'keys.splitRecording']);
  });
});
