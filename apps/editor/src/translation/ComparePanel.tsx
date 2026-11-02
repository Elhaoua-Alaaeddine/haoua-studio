import { LANGUAGES } from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { useEffect, useMemo, useRef } from 'react';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { editorRenderContext } from '../editor/render-context';
import { t } from '../i18n';
import { LANGUAGE_NAMES } from './gaps';

const WIDTH = 320;

/**
 * Compare (decided 16 Oct): the slide in the other language, smaller and read-only, beside
 * the stage, to check the Arabic layout while editing English or the other way round. Shows
 * the base layer and the layer being edited, as the stage does.
 */
export function ComparePanel() {
  const { current, slideId, language, assetUrl, layerId } = useEditor();
  const other = LANGUAGES.find((l) => l !== language) ?? language;
  const slide = editedSlide(current, slideId);
  const host = useRef<HTMLDivElement>(null);
  const { stage } = current.settings;
  const scale = WIDTH / stage.width;
  const drawing = useMemo(
    () => JSON.stringify([slide, current.settings, current.variables, other, layerId]),
    [slide, current.settings, current.variables, other, layerId],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for its inputs
  useEffect(() => {
    if (!host.current) return;
    if (!slide) {
      host.current.replaceChildren();
      return;
    }
    const view = renderSlide(slide, editorRenderContext(current, other, assetUrl, slide));
    for (const [id, element] of view.layers) {
      element.hidden = id !== slide.base.id && id !== layerId;
    }
    host.current.replaceChildren(view.element);
  }, [drawing, assetUrl]);

  const name = t(LANGUAGE_NAMES[other]);
  return (
    <aside
      aria-label={t('compare.region', { language: name })}
      className="flex w-[354px] shrink-0 flex-col gap-2 overflow-x-hidden overflow-y-auto border-s bg-muted/40 p-4"
    >
      <h2 className="font-medium text-sm">{t('compare.title', { language: name })}</h2>
      <p className="text-muted-foreground text-xs">{t('compare.help')}</p>
      {slide && (
        <div
          className="relative overflow-hidden rounded-sm border bg-white"
          style={{ width: WIDTH, height: stage.height * scale }}
          aria-hidden="true"
        >
          <div
            ref={host}
            inert
            dir="ltr"
            className="haoua-editor-stage absolute top-0 left-0 origin-top-left"
            style={{ width: stage.width, height: stage.height, transform: `scale(${scale})` }}
          />
        </div>
      )}
    </aside>
  );
}
