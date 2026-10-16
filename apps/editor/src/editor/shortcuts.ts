/**
 * Editor keyboard shortcuts, following Windows, PowerPoint and Storyline where they exist.
 * Kept as data, so the help screen, menus and tests all read the same table.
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
  | 'nextItem';

export interface KeyInput {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey?: boolean;
}

interface Binding {
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
  command: Command;
}

const BINDINGS: Binding[] = [
  { key: 's', ctrl: true, command: 'save' },
  { key: 'z', ctrl: true, command: 'undo' },
  { key: 'y', ctrl: true, command: 'redo' },
  { key: 'z', ctrl: true, shift: true, command: 'redo' },
  { key: 'm', ctrl: true, command: 'newSlide' },
  { key: 'd', ctrl: true, command: 'duplicate' },
  { key: 'Delete', command: 'delete' },
  { key: 'ArrowUp', alt: true, command: 'moveUp' },
  { key: 'ArrowDown', alt: true, command: 'moveDown' },
  { key: 'ArrowUp', command: 'previousItem' },
  { key: 'ArrowDown', command: 'nextItem' },
];

/** The command a key press asks for, or null. Ctrl and Shift must match exactly. */
export function commandFor(input: KeyInput): Command | null {
  const ctrl = input.ctrlKey || !!input.metaKey;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  const binding = BINDINGS.find(
    (b) =>
      b.key === key &&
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
