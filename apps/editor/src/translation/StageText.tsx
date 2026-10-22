import type { Language, RichText } from '@haoua/course-format';
import { fontStack, renderRichText } from '@haoua/player/render';
import { useEffect, useRef } from 'react';
import { useEditor } from '../editor/editor-context';
import { editorRenderContext } from '../editor/render-context';

/**
 * Rich text drawn by the player's own renderer, as the stage draws it: bold, italic,
 * underline, colour, lists, paragraph direction, variables as their values. Used where an
 * author must see the formatting, such as the import summary (ADR 0013).
 */
export function StageText({ rich, language }: { rich: RichText; language: Language }) {
  const { current, assetUrl } = useEditor();
  const host = useRef<HTMLDivElement>(null);
  const drawing = JSON.stringify(rich);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for `rich`
  useEffect(() => {
    if (!host.current) return;
    host.current.replaceChildren(
      renderRichText(rich, editorRenderContext(current, language, assetUrl)),
    );
  }, [drawing, current, language, assetUrl]);

  return (
    <div
      ref={host}
      lang={language}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="haoua-text-content text-sm"
      style={{ fontFamily: fontStack(current.settings.fonts[language]) }}
    />
  );
}
