import type { t } from '../i18n';

/**
 * Editor keyboard shortcuts, following Windows, PowerPoint and Storyline where they exist.
 * Kept as data, so the help screen, menus and tests all read the same table.
 *
 * Letters and brackets match the physical key (`event.code`), as Windows does: with the
 * Arabic keyboard layout on, Ctrl+C still copies although the key types "ؤ".
 */
export type Command =
  | 'save'
  | 'undo'
  | 'redo'
  | 'newSlide'
  | 'duplicate'
  | 'delete'
  | 'moveUp'
  | 'moveDown'
  | 'previousItem'
  | 'nextItem'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'selectAll'
  | 'bringForward'
  | 'sendBackward'
  | 'bringToFront'
  | 'sendToBack'
  | 'previewFromStart'
  | 'previewSlide'
  | 'find'
  | 'replace'
  | 'group'
  | 'ungroup';

export interface KeyInput {
  key: string;
  code?: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey?: boolean;
}

interface Binding {
  /** A named key (Delete, ArrowUp, F2) … */
  key?: string;
  /** … or a physical key (KeyC, BracketRight), whatever the keyboard layout. */
  code?: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  command: Command;
}

const BINDINGS: Binding[] = [
  { code: 'KeyS', ctrl: true, command: 'save' },
  { code: 'KeyZ', ctrl: true, command: 'undo' },
  { code: 'KeyY', ctrl: true, command: 'redo' },
  { code: 'KeyZ', ctrl: true, shift: true, command: 'redo' },
  { code: 'KeyM', ctrl: true, command: 'newSlide' },
  { code: 'KeyD', ctrl: true, command: 'duplicate' },
  { code: 'KeyC', ctrl: true, command: 'copy' },
  { code: 'KeyX', ctrl: true, command: 'cut' },
  { code: 'KeyV', ctrl: true, command: 'paste' },
  { code: 'KeyA', ctrl: true, command: 'selectAll' },
  { code: 'BracketRight', ctrl: true, command: 'bringForward' },
  { code: 'BracketLeft', ctrl: true, command: 'sendBackward' },
  { code: 'BracketRight', ctrl: true, shift: true, command: 'bringToFront' },
  { code: 'BracketLeft', ctrl: true, shift: true, command: 'sendToBack' },
  { key: 'Delete', command: 'delete' },
  { code: 'KeyG', ctrl: true, command: 'group' },
  { code: 'KeyG', ctrl: true, shift: true, command: 'ungroup' },
  { code: 'KeyF', ctrl: true, command: 'find' },
  { code: 'KeyH', ctrl: true, command: 'replace' },
  { key: 'F5', command: 'previewFromStart' },
  { key: 'F5', shift: true, command: 'previewSlide' },
  { key: 'ArrowUp', alt: true, command: 'moveUp' },
  { key: 'ArrowDown', alt: true, command: 'moveDown' },
  { key: 'ArrowUp', command: 'previousItem' },
  { key: 'ArrowDown', command: 'nextItem' },
];

/** The command a key press asks for, or null. Ctrl, Shift and Alt must match exactly. */
export function commandFor(input: KeyInput): Command | null {
  const ctrl = input.ctrlKey || !!input.metaKey;
  // Without a code (synthetic events), a single letter stands for its key.
  const code =
    input.code ??
    (input.key.length === 1 && /[a-z]/i.test(input.key) ? `Key${input.key.toUpperCase()}` : '');
  const binding = BINDINGS.find(
    (b) =>
      (b.code ? b.code === code : b.key === input.key) &&
      !!b.ctrl === ctrl &&
      !!b.shift === input.shiftKey &&
      !!b.alt === input.altKey,
  );
  return binding?.command ?? null;
}

/** True when the key press is going to a text field, which keeps its own editing keys. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(target.type))
  );
}

/**
 * Session 3 on 0.8.7: with the timeline focused, S or Ctrl+B splits the selected recording at
 * the playhead. Only there: in text, Ctrl+B is bold and Ctrl+K a link, as before.
 */
export const SPLIT_KEYS = 'S / Ctrl+B';

/** True for S, or Ctrl+B, with no other modifier: Split at playhead on the timeline. */
export function isSplitKey(input: KeyInput): boolean {
  const ctrl = input.ctrlKey || !!input.metaKey;
  const code =
    input.code ??
    (input.key.length === 1 && /[a-z]/i.test(input.key) ? `Key${input.key.toUpperCase()}` : '');
  if (input.shiftKey || input.altKey) return false;
  return (code === 'KeyS' && !ctrl) || (code === 'KeyB' && ctrl);
}

/** What the Keyboard shortcuts screen lists, by area, with the keys as Windows writes them. */
export const SHORTCUT_LIST: Array<{
  area: Parameters<typeof t>[0];
  items: Array<[string, Parameters<typeof t>[0]]>;
}> = [
  {
    area: 'keys.areaGeneral',
    items: [
      ['Ctrl+S', 'keys.save'],
      ['Ctrl+Z', 'keys.undo'],
      ['Ctrl+Y', 'keys.redo'],
      ['F8', 'keys.language'],
      ['Ctrl+M', 'keys.newSlide'],
      ['Shift+F5', 'keys.previewSlide'],
      ['F5', 'keys.previewStart'],
      ['Ctrl+F / Ctrl+H', 'keys.find'],
    ],
  },
  {
    area: 'keys.areaSlides',
    items: [
      ['↑ ↓', 'keys.pickSlide'],
      ['Alt+↑ / Alt+↓', 'keys.moveSlide'],
      ['Ctrl+D', 'keys.duplicateSlide'],
      ['Ctrl+C / Ctrl+X / Ctrl+V', 'keys.copySlide'],
      ['Delete', 'keys.deleteSlide'],
    ],
  },
  {
    area: 'keys.areaStage',
    items: [
      ['Tab', 'keys.nextObject'],
      ['Ctrl+A', 'keys.selectAll'],
      ['← → ↑ ↓', 'keys.nudge'],
      ['Shift+← → ↑ ↓', 'keys.nudgeMore'],
      ['Enter / F2', 'keys.editText'],
      ['Escape', 'keys.escape'],
      ['Ctrl+C / Ctrl+X / Ctrl+V', 'keys.copyObjects'],
      ['Ctrl+D', 'keys.duplicateObjects'],
      ['Delete', 'keys.deleteObjects'],
      ['Ctrl+] / Ctrl+[', 'keys.forwardBackward'],
      ['Ctrl+Shift+] / Ctrl+Shift+[', 'keys.frontBack'],
      ['Ctrl+G / Ctrl+Shift+G', 'keys.group'],
      ['Ctrl+Plus / Ctrl+Minus / Ctrl+0', 'keys.zoom'],
      ['Alt', 'keys.noSnap'],
    ],
  },
  {
    area: 'keys.areaTimeline',
    items: [
      ['← → / Shift+← →', 'keys.timelineMove'],
      [SPLIT_KEYS, 'keys.splitRecording'],
      ['Delete', 'keys.removeRecording'],
    ],
  },
  {
    area: 'keys.areaText',
    items: [
      ['Ctrl+B / Ctrl+I / Ctrl+U', 'keys.marks'],
      ['Ctrl+K', 'keys.link'],
      ['Right Ctrl+Shift', 'keys.rtl'],
      ['Left Ctrl+Shift', 'keys.ltr'],
    ],
  },
];

/** The keys for a command as menus show them, written the way Windows does. */
export const KEY_NAMES: Partial<Record<Command, string>> = {
  copy: 'Ctrl+C',
  cut: 'Ctrl+X',
  paste: 'Ctrl+V',
  duplicate: 'Ctrl+D',
  delete: 'Delete',
  selectAll: 'Ctrl+A',
  newSlide: 'Ctrl+M',
  bringForward: 'Ctrl+]',
  sendBackward: 'Ctrl+[',
  bringToFront: 'Ctrl+Shift+]',
  sendToBack: 'Ctrl+Shift+[',
  group: 'Ctrl+G',
  ungroup: 'Ctrl+Shift+G',
  moveUp: 'Alt+↑',
  moveDown: 'Alt+↓',
};
