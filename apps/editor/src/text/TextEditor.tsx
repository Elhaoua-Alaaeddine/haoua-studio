import type { BoxStyle, Language, TextDirection } from '@haoua/course-format';
import { fontStack, lineHeightFor } from '@haoua/player/render';
import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { useEffect } from 'react';
import type * as Y from 'yjs';
import { t } from '../i18n';
import type { Box } from '../stage/geometry';
import { LANGUAGE_NAMES } from '../translation/gaps';
import { textExtensions } from './extensions';

const JUSTIFY: Record<BoxStyle['verticalAlign'], string> = {
  top: 'flex-start',
  middle: 'center',
  bottom: 'flex-end',
};

interface TextEditorProps {
  fragment: Y.XmlFragment;
  /** Where the object is, in stage pixels. */
  box: Box;
  scale: number;
  style: BoxStyle;
  font: string;
  language: Language;
  dir: TextDirection | 'auto';
  variableLabel(variableId: string): string;
  undo: Y.UndoManager;
  onExit(): void;
  /** Hands the TipTap editor to the toolbar while this box is open. */
  onReady(editor: Editor | null): void;
}

/**
 * Edits an object's text in place, over the object, at the stage's zoom, with the same font,
 * size, colour, padding and alignment the player uses. Edits go straight into the course's
 * text for the language being edited, and are saved like any other change.
 */
export function TextEditor(props: TextEditorProps) {
  const { box, scale, style, onReady } = props;
  // Typing joins the project's history, so it can be undone after leaving the box. Set here,
  // not when the project opens, so the text editor loads only when a box is first edited.
  props.undo.addTrackedOrigin(ySyncPluginKey);
  const attributes = {
    class: 'haoua-text-content haoua-editing outline-none',
    dir: props.dir,
    lang: props.language,
    'data-placeholder': t('text.placeholder', { language: t(LANGUAGE_NAMES[props.language]) }),
    style: `font-family: ${fontStack(props.font)}; font-size: ${style.text.size}px; color: ${style.text.color};${
      lineHeightFor(props.font) ? ` line-height: ${lineHeightFor(props.font)};` : ''
    }`,
  };
  const editor = useEditor(
    {
      extensions: textExtensions({
        fragment: props.fragment,
        variableLabel: props.variableLabel,
        undo: () => props.undo.undo(),
        redo: () => props.undo.redo(),
        exit: props.onExit,
      }),
      autofocus: 'end',
      editorProps: { attributes },
    },
    [props.fragment],
  );

  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);

  // A new box direction, size or colour shows while the box is open.
  const attributesKey = JSON.stringify(attributes);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attributesKey` stands for `attributes`
  useEffect(() => {
    editor?.setOptions({ editorProps: { attributes } });
  }, [editor, attributesKey]);

  return (
    <div
      data-text-editor=""
      className="absolute origin-top-left"
      style={{
        left: box.x * scale,
        top: box.y * scale,
        width: box.width,
        height: box.height,
        transform: `scale(${scale})`,
      }}
    >
      <div
        className="box-border flex size-full flex-col overflow-hidden outline-2 outline-primary outline-dashed"
        style={{
          padding: style.padding,
          borderWidth: style.stroke && style.strokeWidth > 0 ? style.strokeWidth : 0,
          borderStyle: 'solid',
          borderColor: 'transparent',
          justifyContent: JUSTIFY[style.verticalAlign],
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
