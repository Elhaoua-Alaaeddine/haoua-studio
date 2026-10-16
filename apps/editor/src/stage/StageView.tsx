import { fitStage, renderSlide } from '@haoua/player/render';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../editor/editor-context';
import { editorRenderContext } from '../editor/render-context';
import { t } from '../i18n';

/** The current slide, drawn by the player's renderers and fitted to the space available. */
export function StageView() {
  const { current, slideId, language, assetUrl } = useEditor();
  const area = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const slide = current.slides.find((s) => s.id === slideId);
  const { stage } = current.settings;
  const drawing = useMemo(
    () => JSON.stringify([slide, current.settings, current.variables, language]),
    [slide, current.settings, current.variables, language],
  );

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `drawing` stands for its inputs
  useEffect(() => {
    if (!host.current) return;
    if (!slide) {
      host.current.replaceChildren();
      return;
    }
    const view = renderSlide(slide, editorRenderContext(current, language, assetUrl, slide));
    host.current.replaceChildren(view.element);
  }, [drawing, assetUrl]);

  const margin = 32;
  const fit = fitStage(
    { width: Math.max(0, size.width - margin * 2), height: Math.max(0, size.height - margin * 2) },
    stage,
  );

  return (
    <div ref={area} className="relative min-w-0 flex-1 overflow-hidden bg-muted">
      {slide ? (
        <div
          role="img"
          aria-label={t('stage.label', { title: slide.title[language] || slide.title.en })}
          className="absolute bg-white shadow-sm"
          style={{
            left: margin + fit.x,
            top: margin + fit.y,
            width: stage.width * fit.scale,
            height: stage.height * fit.scale,
          }}
        >
          <div
            ref={host}
            inert
            dir="ltr"
            className="absolute top-0 left-0 origin-top-left"
            style={{
              width: stage.width,
              height: stage.height,
              transform: `scale(${fit.scale})`,
            }}
          />
        </div>
      ) : (
        <p className="absolute inset-0 flex items-center justify-center text-muted-foreground">
          {t('stage.empty')}
        </p>
      )}
    </div>
  );
}
