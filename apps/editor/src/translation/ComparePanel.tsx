import {
  allLanguageIds,
  isBaseLanguage,
  type LanguageId,
  languageOf,
  parentLanguage,
} from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NativeSelect } from '../components/ui/native-select';
import { courseIn } from '../editor/edited-language';
import { editedSlide } from '../editor/edited-slide';
import { useEditor } from '../editor/editor-context';
import { editorRenderContext } from '../editor/render-context';
import { t } from '../i18n';
import { languageName } from './LanguageToggle';

const WIDTH = 320;

/**
 * Compare (decided 16 Oct): the slide in the other language, smaller and read-only, beside
 * the stage, to check the Arabic layout while editing English or the other way round. Shows
 * the base layer and the layer being edited, as the stage does.
 */
export function ComparePanel() {
  const { current: course, slideId, editingLanguage, assetUrl, layerId } = useEditor();
  // Dialects and added languages (ADR 0053): any language beside the one being edited; a
  // dialect's language by default, else English or Arabic, whichever isn't being edited.
  const options = allLanguageIds(course).filter((id) => id !== editingLanguage);
  const own = languageOf(course, editingLanguage);
  const fallback =
    own !== editingLanguage && options.includes(own)
      ? own
      : (options.find((id) => isBaseLanguage(id)) ?? options[0]);
  const [chosen, setChosen] = useState<LanguageId | null>(null);
  const compared = chosen && options.includes(chosen) ? chosen : (fallback ?? editingLanguage);
  // The layout it is drawn in: an added language's is that of its direction.
  const other = parentLanguage(course, compared);
  const current = useMemo(() => courseIn(course, compared), [course, compared]);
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

  const name = languageName(course, compared);
  return (
    <aside
      aria-label={t('compare.region', { language: name })}
      className="flex w-[354px] shrink-0 flex-col gap-2 overflow-x-hidden overflow-y-auto border-s bg-muted/40 p-4"
    >
      <h2 className="font-medium text-sm">{t('compare.title', { language: name })}</h2>
      {options.length > 1 && (
        <NativeSelect
          aria-label={t('compare.with')}
          className="h-8 text-xs"
          value={compared}
          onChange={(event) => setChosen(event.target.value)}
        >
          {options.map((id) => (
            <option key={id} value={id}>
              {languageName(course, id)}
            </option>
          ))}
        </NativeSelect>
      )}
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
