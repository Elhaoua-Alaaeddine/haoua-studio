import { Extension, type Extensions, mergeAttributes, Node } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { TextAlign } from '@tiptap/extension-text-align';
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import type * as Y from 'yjs';
import { DirectionChord } from './direction-keys';

export type ParagraphDirection = 'ltr' | 'rtl' | 'auto';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphDirection: {
      /** Sets the direction of the paragraphs in the selection; null goes back to the box's. */
      setParagraphDirection: (dir: ParagraphDirection | null) => ReturnType;
    };
  }
}

/**
 * A `dir` on paragraphs (decision 5's per-paragraph override; ADR 0004 stores it as the
 * paragraph's `dir`), with Windows' Right Ctrl+Shift / Left Ctrl+Shift chords.
 */
export const ParagraphDirectionExtension = Extension.create({
  name: 'paragraphDirection',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => element.getAttribute('dir'),
            renderHTML: (attributes) => (attributes.dir ? { dir: attributes.dir } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setParagraphDirection:
        (dir) =>
        ({ commands }) =>
          commands.updateAttributes('paragraph', { dir }),
    };
  },
  addProseMirrorPlugins() {
    const chord = new DirectionChord();
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey('directionChord'),
        props: {
          handleDOMEvents: {
            keydown: (_view, event) => {
              chord.keyDown(event.code);
              return false;
            },
            keyup: (_view, event) => {
              const dir = chord.keyUp(event.code);
              if (dir) editor.commands.setParagraphDirection(dir);
              return false;
            },
            blur: () => {
              chord.reset();
              return false;
            },
          },
        },
      }),
    ];
  },
});

/** A variable reference in text, shown as `{Name}`; the player shows its value (ADR 0004). */
export const VariableNode = Node.create<{ label: (variableId: string) => string }>({
  name: 'variable',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addOptions() {
    return { label: (variableId: string) => variableId };
  },
  addAttributes() {
    return {
      variableId: { default: '' },
      format: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'span[data-variable]',
        getAttrs: (element) => ({
          variableId: element.getAttribute('data-variable') ?? '',
          format: element.getAttribute('data-format'),
        }),
      },
    ];
  },
  renderText({ node }) {
    return `{${this.options.label(node.attrs.variableId)}}`;
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-variable': node.attrs.variableId,
        'data-format': node.attrs.format,
        class: 'haoua-variable-chip',
      }),
      `{${this.options.label(node.attrs.variableId)}}`,
    ];
  },
});

/**
 * Ctrl+Z and Ctrl+Y in a text box use the editor's one undo history, so typing can still be
 * undone after leaving the box. Escape leaves the box.
 */
const EditorKeys = Extension.create<{ undo(): void; redo(): void; exit(): void }>({
  name: 'editorKeys',
  // Above Collaboration (1000), whose own Ctrl+Z would undo only within this box.
  priority: 1100,
  addOptions() {
    return { undo: () => {}, redo: () => {}, exit: () => {} };
  },
  addKeyboardShortcuts() {
    const run = (action: () => void) => () => {
      action();
      return true;
    };
    return {
      'Mod-z': run(this.options.undo),
      'Mod-y': run(this.options.redo),
      'Shift-Mod-z': run(this.options.redo),
      Escape: run(this.options.exit),
    };
  },
});

export interface TextExtensionOptions {
  /** The object's text in one language, edited in place and saved as it changes. */
  fragment: Y.XmlFragment;
  variableLabel(variableId: string): string;
  undo(): void;
  redo(): void;
  exit(): void;
}

/**
 * Exactly what the course's rich-text format holds (ADR 0004): paragraphs with alignment and
 * direction, bold, italic, underline, size, colour, font, lists, line breaks and variables.
 * Nothing else can be typed or pasted in.
 */
export function textExtensions(options: TextExtensionOptions): Extensions {
  return [
    StarterKit.configure({
      blockquote: false,
      code: false,
      codeBlock: false,
      heading: false,
      horizontalRule: false,
      strike: false,
      link: false,
      undoRedo: false,
      trailingNode: false,
    }),
    TextStyle,
    Color,
    FontSize,
    FontFamily,
    TextAlign.configure({
      types: ['paragraph'],
      alignments: ['start', 'center', 'end', 'justify'],
      defaultAlignment: null,
    }),
    ParagraphDirectionExtension,
    VariableNode.configure({ label: options.variableLabel }),
    Collaboration.configure({ fragment: options.fragment }),
    EditorKeys.configure({ undo: options.undo, redo: options.redo, exit: options.exit }),
  ];
}
