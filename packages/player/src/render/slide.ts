import {
  type CourseObject,
  type Language,
  type Layer,
  resolveGeometry,
  type Slide,
} from '@haoua/course-format';
import { type RenderContext, renderObject } from './objects';
import { placeInPanels } from './panels';

export interface SlideView {
  element: HTMLElement;
  layers: Map<string, HTMLElement>;
  objects: Map<string, HTMLElement>;
  /** The course background behind the slide (stage Q), when it shows. */
  background?: HTMLElement;
  /** The end of each scrolling panel's content (stage S), by panel. */
  panelEnds?: Map<string, HTMLElement>;
}

/**
 * The base layer plus every named layer, stacked in order; named layers start hidden.
 * Each layer is its own stacking context, so a layer is drawn above everything on the layers
 * before it, whatever the z-index of their objects. Within a layer, z-order sets the stacking
 * and the tab order sets the DOM order, so keyboard and screen-reader order can differ from
 * what's drawn on top.
 */
export function renderSlide(slide: Slide, context: RenderContext, background?: Layer): SlideView {
  const element = document.createElement('div');
  element.className = 'haoua-slide';
  element.dataset.slideId = slide.id;
  const view: SlideView = { element, layers: new Map(), objects: new Map() };
  // The course background, behind everything (stage Q): always there, on no timeline.
  if (background?.objects.length && !slide.hideBackground) {
    const layer = document.createElement('div');
    layer.className = 'haoua-layer haoua-background';
    // Under the base layer, which comes after it at the same level.
    layer.style.zIndex = '0';
    for (const object of background.objects) layer.append(renderObject(object, context));
    element.append(layer);
    view.background = layer;
  }
  [slide.base, ...slide.layers].forEach((layer, index) => {
    const layerElement = renderLayer(layer, context, view);
    layerElement.style.zIndex = String(index);
    layerElement.hidden = layer !== slide.base;
    element.append(layerElement);
  });
  return view;
}

function renderLayer(layer: Layer, context: RenderContext, view: SlideView): HTMLElement {
  const element = document.createElement('div');
  element.className = 'haoua-layer';
  element.dataset.layerId = layer.id;
  view.layers.set(layer.id, element);
  const rendered = layer.objects.map((object, zIndex) => {
    const objectElement = renderObject(object, context);
    objectElement.style.zIndex = String(zIndex);
    view.objects.set(object.id, objectElement);
    return { object, element: objectElement, zIndex };
  });
  for (const { element: objectElement } of [...rendered].sort(byTabOrder)) {
    element.append(objectElement);
  }
  // Objects in scrolling panels move inside them (stage S), and objects in groups inside
  // their groups (Phase 5).
  const own = new Map(rendered.map(({ object, element: e }) => [object.id, e]));
  placeInGroups(layer, own, context.language);
  for (const [id, end] of placeInPanels(layer, own, context.language)) {
    view.panelEnds ??= new Map();
    view.panelEnds.set(id, end);
  }
  return element;
}

/**
 * Moves each group's members into its element, placed from its top-left, in their tab order,
 * so showing, hiding and animating the group does it to them all (Phase 5).
 */
function placeInGroups(
  layer: Layer,
  objects: ReadonlyMap<string, HTMLElement>,
  language: Language,
): void {
  const groups = new Map(
    layer.objects.flatMap((object) =>
      object.type === 'group' ? [[object.id, object] as const] : [],
    ),
  );
  const members = layer.objects
    .map((object, zIndex) => ({ object, zIndex }))
    .filter(({ object }) => object.groupId && groups.has(object.groupId))
    .sort(byTabOrder);
  for (const { object } of members) {
    const group = groups.get(object.groupId ?? '');
    const element = group ? objects.get(group.id) : undefined;
    const child = objects.get(object.id);
    if (!group || !element || !child) continue;
    const frame = resolveGeometry(group.geometry, language);
    const rect = resolveGeometry(object.geometry, language);
    child.style.left = `${rect.x - frame.x}px`;
    child.style.top = `${rect.y - frame.y}px`;
    element.append(child);
  }
}

/** Objects with an explicit tab order come first, in that order; the rest keep z-order. */
function byTabOrder(
  a: { object: CourseObject; zIndex: number },
  b: { object: CourseObject; zIndex: number },
): number {
  const order = (item: { object: CourseObject }) =>
    item.object.tabOrder ?? Number.POSITIVE_INFINITY;
  return order(a) - order(b) || a.zIndex - b.zIndex;
}

export function setLayerVisible(view: SlideView, layerId: string, visible: boolean): void {
  const layer = view.layers.get(layerId);
  if (layer) layer.hidden = !visible;
}

/**
 * Brings the choice list in line with the state: the picked choices, locked once submitted.
 * `marks.chosen` puts the ✓ or ✗ on the picked choices; `marks.right` (in review, stage V)
 * puts the ✓ on right choices the learner didn't pick as well.
 */
export function syncChoices(
  view: SlideView,
  selectedIds: readonly string[],
  locked: boolean,
  marks: { chosen: boolean; right: boolean },
): void {
  for (const choice of view.element.querySelectorAll<HTMLElement>('.haoua-choice')) {
    const input = choice.querySelector('input');
    if (!input) continue;
    input.checked = selectedIds.includes(input.value);
    input.disabled = locked;
    const mark = choice.querySelector<HTMLElement>('.haoua-choice-mark');
    const right = mark?.dataset.result === 'correct';
    const marked = input.checked ? marks.chosen : marks.right && right;
    if (mark) mark.hidden = !marked;
    if (marked && mark?.dataset.result) {
      choice.dataset.result = input.checked ? mark.dataset.result : 'right';
    } else delete choice.dataset.result;
  }
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Makes `layerId` the one layer the learner can use (decision 29), or none when null. Every
 * other layer goes inert: it can't be clicked or focused, and screen readers skip it. The
 * layer becomes a modal dialog named by its text. Returns the layer's element, if any.
 */
export function setModalLayer(view: SlideView, layerId: string | null): HTMLElement | null {
  let modal: HTMLElement | null = null;
  for (const [id, layer] of view.layers) {
    const isModal = id === layerId;
    layer.toggleAttribute('inert', layerId !== null && !isModal);
    if (isModal) {
      modal = layer;
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-modal', 'true');
      const texts = [
        ...layer.querySelectorAll<HTMLElement>(
          '.haoua-object:not(button):not([aria-hidden="true"]) > .haoua-text-content',
        ),
      ];
      for (const text of texts) text.id ||= `haoua-text-${text.parentElement?.dataset.objectId}`;
      if (texts.length) layer.setAttribute('aria-labelledby', texts.map((t) => t.id).join(' '));
    } else {
      for (const name of ['role', 'aria-modal', 'aria-labelledby']) layer.removeAttribute(name);
    }
  }
  return modal;
}

/** The controls inside `container` that Tab can reach, in document order. */
export function controls(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => !element.closest('[hidden]'),
  );
}

/** Moves focus into `container` unless it is already there: its first control, else itself. */
export function focusInside(container: HTMLElement): void {
  if (container.contains(document.activeElement)) return;
  const first = controls(container)[0];
  if (first) {
    first.focus();
  } else {
    container.tabIndex = -1;
    container.focus();
  }
}

/**
 * Moves focus to the next control in `cycle` (the previous one with Shift+Tab), wrapping at
 * the ends, so Tab never leaves it. Returns true when it moved focus, so the caller cancels
 * the browser's own move.
 */
export function cycleFocus(cycle: HTMLElement[], backwards: boolean): boolean {
  if (cycle.length === 0) return false;
  const index = cycle.indexOf(document.activeElement as HTMLElement);
  const next =
    index === -1
      ? backwards
        ? cycle.length - 1
        : 0
      : (index + (backwards ? -1 : 1) + cycle.length) % cycle.length;
  cycle[next]?.focus();
  return true;
}

export function setObjectVisible(view: SlideView, objectId: string, visible: boolean): void {
  const object = view.objects.get(objectId);
  if (object) object.hidden = !visible;
}
