import type { Course, Language } from '@haoua/course-format';
import { renderSlide } from '@haoua/player/render';
import { type CourseDoc, type OutlineAssets, slideJson } from '@haoua/schema';
import { editorRenderContext } from '../editor/render-context';

/**
 * How tall text boxes must be to hold their text, as the player draws them (Session 3, ADR
 * 0049), for an outline's layouts to size their points by their text in each language. The
 * slide is drawn off screen at its full size, every layer showing, as `measureOverflows` does;
 * each box is let grow to its text's own height, and its padding and border are added.
 */
export function textMeasure(
  current: Course,
  assetUrl: (key: string) => string,
): NonNullable<OutlineAssets['measure']> {
  return (course: CourseDoc, slideId: string, objectIds: readonly string[], language: Language) => {
    const heights = new Map<string, number>();
    const slide = slideJson(course.doc, slideId);
    if (!slide) return heights;
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    Object.assign(host.style, {
      position: 'fixed',
      left: '-100000px',
      top: '0',
      width: `${current.settings.stage.width}px`,
      height: `${current.settings.stage.height}px`,
      visibility: 'hidden',
      pointerEvents: 'none',
    });
    host.className = 'haoua-player';
    document.body.append(host);
    try {
      const view = renderSlide(slide, editorRenderContext(current, language, assetUrl, slide));
      view.element.style.width = `${current.settings.stage.width}px`;
      view.element.style.height = `${current.settings.stage.height}px`;
      for (const layer of view.layers.values()) layer.hidden = false;
      host.replaceChildren(view.element);
      for (const id of objectIds) {
        const element = view.objects.get(id);
        const content = element?.querySelector<HTMLElement>(':scope > .haoua-text-content');
        if (!element || !content) continue;
        element.hidden = false;
        // Its own height, not the box's: the box grows to fit its text.
        element.style.height = 'auto';
        element.style.minHeight = '0';
        const style = getComputedStyle(element);
        const edges = [
          'paddingTop',
          'paddingBottom',
          'borderTopWidth',
          'borderBottomWidth',
        ] as const;
        const around = edges.reduce((sum, edge) => sum + (Number.parseFloat(style[edge]) || 0), 0);
        heights.set(id, Math.ceil(content.scrollHeight + around));
      }
    } finally {
      host.remove();
    }
    return heights;
  };
}
