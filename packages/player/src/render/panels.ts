import {
  type CourseObject,
  type Language,
  type Layer,
  type PanelObject,
  resolveGeometry,
} from '@haoua/course-format';

/**
 * Scrolling panels (stage S, ADR 0023). A panel is drawn as a scroll container; the objects in
 * it are moved inside, placed from its top-left, so they scroll with it. A marker at the end of
 * the content tells when the learner has seen it all, however they scrolled.
 */

/** The panels a layer's objects sit in, with the objects in each, in the layer's order. */
export function panelContents(layer: Layer): Map<PanelObject, CourseObject[]> {
  const panels = new Map<string, PanelObject>();
  for (const object of layer.objects) if (object.type === 'panel') panels.set(object.id, object);
  const contents = new Map<PanelObject, CourseObject[]>([...panels.values()].map((p) => [p, []]));
  for (const object of layer.objects) {
    const panel = object.panelId ? panels.get(object.panelId) : undefined;
    if (panel && object.type !== 'panel') contents.get(panel)?.push(object);
  }
  return contents;
}

function border(panel: PanelObject): number {
  return panel.style.stroke && panel.style.strokeWidth > 0 ? panel.style.strokeWidth : 0;
}

/**
 * Moves each object rendered in `objects` into its panel's element, placed from the panel's
 * inner top-left, and marks the end of each panel's content. Returns the end markers by panel.
 */
export function placeInPanels(
  layer: Layer,
  objects: ReadonlyMap<string, HTMLElement>,
  language: Language,
): Map<string, HTMLElement> {
  const ends = new Map<string, HTMLElement>();
  for (const [panel, inside] of panelContents(layer)) {
    const element = objects.get(panel.id);
    if (!element) continue;
    const frame = resolveGeometry(panel.geometry, language);
    const edge = border(panel);
    let bottom = 0;
    for (const object of inside) {
      const child = objects.get(object.id);
      if (!child) continue;
      const rect = resolveGeometry(object.geometry, language);
      child.style.left = `${rect.x - frame.x - edge}px`;
      child.style.top = `${rect.y - frame.y - edge}px`;
      element.append(child);
      bottom = Math.max(bottom, rect.y + rect.height - frame.y - edge);
    }
    const end = document.createElement('div');
    end.className = 'haoua-panel-end';
    end.setAttribute('aria-hidden', 'true');
    end.style.top = `${Math.max(0, bottom - 1)}px`;
    element.append(end);
    ends.set(panel.id, end);
  }
  return ends;
}

/** True when the panel shows the end of its content (or all of it fits). */
export function atPanelEnd(panel: HTMLElement): boolean {
  return panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 2;
}

/**
 * Calls `reached` once when the learner has seen the end of the panel's content: as it comes
 * into view by wheel, touch, keys, a screen reader moving through it or a focused object
 * scrolled into view, or at once when everything fits. Only while the panel shows. Returns a
 * function that stops watching.
 */
export function watchPanelEnd(
  panel: HTMLElement,
  end: HTMLElement,
  reached: () => void,
): () => void {
  let done = false;
  const reach = () => {
    if (done || panel.hidden || !panel.isConnected) return;
    done = true;
    stop();
    reached();
  };
  let stop = () => {};
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) reach();
      },
      { root: panel },
    );
    observer.observe(end);
    stop = () => observer.disconnect();
  } else {
    const onScroll = () => atPanelEnd(panel) && reach();
    panel.addEventListener('scroll', onScroll);
    stop = () => panel.removeEventListener('scroll', onScroll);
  }
  return () => {
    done = true;
    stop();
  };
}
