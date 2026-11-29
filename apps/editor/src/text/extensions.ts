import { parseRole } from '@haoua/course-format';
import { Extension, type Extensions, mergeAttributes, Node } from '@tiptap/core';
import { Collaboration } from '@tiptap/extension-collaboration';
import { TextAlign } from '@tiptap/extension-text-align';
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { StarterKit } from '@tiptap/starter-kit';
import type * as Y from 'yjs';
import { DirectionChord } from './direction-keys';

export type ParagraphDirection = 'ltr' | 'rtl' | 'auto';

/** Ctrl+K in a text box asks the toolbar to open its link field. */
export const EDIT_LINK_EVENT = 'haoua:edit-link';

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
const EditorKeys = Extension.create<{
  undo(): void;
  redo(): void;
  exit(): void;
  link(): void;
}>({
  name: 'editorKeys',
  // Above Collaboration (1000), whose own Ctrl+Z would undo only within this box.
  priority: 1100,
  addOptions() {
    return { undo: () => {}, redo: () => {}, exit: () => {}, link: () => {} };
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
      'Mod-k': run(this.options.link),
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
  /** Ctrl+K: open the toolbar's link field. */
  link?(): void;
}

/** Addresses a link may hold: web, email, or `{Name}` of a company detail (Phase 5). */
export function allowedLink(href: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(href.trim()) || /\{[A-Za-z][A-Za-z0-9_]*\}/.test(href);
}

/**
 * Exactly what the course's rich-text format holds (ADR 0004): paragraphs with alignment and
 * direction, bold, italic, underline, size, colour, font, links, lists, line breaks and
 * variables. Nothing else can be typed or pasted in.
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
      // Phase 5: links, set from the toolbar; never followed in the editor.
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        enableClickSelection: true,
        isAllowedUri: (url) => allowedLink(url),
        HTMLAttributes: { target: null, rel: null, class: 'haoua-link' },
      },
      undoRedo: false,
      trailingNode: false,
    }),
    TextStyle,
    RoleColor,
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
    EditorKeys.configure({
      undo: options.undo,
      redo: options.redo,
      exit: options.exit,
      link: options.link ?? (() => window.dispatchEvent(new Event(EDIT_LINK_EVENT))),
    }),
  ];
}

/**
 * The CSS colour for a stored colour: a role (ADR 0015) reads the course's palette from a
 * CSS variable the stage sets, `--haoua-role-primary`, mixed with white or black for a tint,
 * so text being edited follows a palette change at once. Fixed colours are as they are.
 */
export function cssColour(value: string): string {
  const role = parseRole(value);
  if (!role) return value;
  const variable = `var(--haoua-role-${role.role})`;
  if (role.tint === 0) return variable;
  const towards = role.tint > 0 ? 'white' : 'black';
  return `color-mix(in srgb, ${variable} ${100 - Math.abs(role.tint)}%, ${towards})`;
}

/** TipTap's colour, keeping roles as they are stored and drawing them through `cssColour`. */
const RoleColor = Color.extend({
  addGlobalAttributes() {
    return [
      {
        types: ['textStyle'],
        attributes: {
          color: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute('data-colour') ||
              element.style.color.replace(/['"]+/g, '') ||
              null,
            renderHTML: (attributes: Record<string, unknown>) => {
              const color = attributes.color;
              if (typeof color !== 'string' || color === '') return {};
              return { 'data-colour': color, style: `color: ${cssColour(color)}` };
            },
          },
        },
      },
    ];
  },
});
