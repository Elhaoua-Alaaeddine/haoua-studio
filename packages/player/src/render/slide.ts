import type { CourseObject, Layer, Slide } from '@haoua/course-format';
import { type RenderContext, renderObject } from './objects';

export interface SlideView {
  element: HTMLElement;
  layers: Map<string, HTMLElement>;
  objects: Map<string, HTMLElement>;
}

/**
 * The base layer plus every named layer, stacked in order; named layers start hidden.
 * Each layer is its own stacking context, so a layer is drawn above everything on the layers
 * before it, whatever the z-index of their objects. Within a layer, z-order sets the stacking
 * and the tab order sets the DOM order, so keyboard and screen-reader order can differ from
 * what's drawn on top.
 */
export function renderSlide(slide: Slide, context: RenderContext): SlideView {
  const element = document.createElement('div');
  element.className = 'haoua-slide';
  element.dataset.slideId = slide.id;
  const view: SlideView = { element, layers: new Map(), objects: new Map() };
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
  return element;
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
 * Brings the choice list in line with the state: the picked choice, locked once submitted, and
 * then the ✓ or ✗ mark on it when the question shows results on choices.
 */
export function syncChoices(view: SlideView, selectedId: string | null, locked: boolean): void {
  for (const choice of view.element.querySelectorAll<HTMLElement>('.haoua-choice')) {
    const input = choice.querySelector('input');
    if (!input) continue;
    input.checked = input.value === selectedId;
    input.disabled = locked;
    const mark = choice.querySelector<HTMLElement>('.haoua-choice-mark');
    const marked = locked && input.checked && !!mark;
    if (mark) mark.hidden = !marked;
    if (marked && mark?.dataset.result) choice.dataset.result = mark.dataset.result;
    else delete choice.dataset.result;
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

function controls(container: HTMLElement): HTMLElement[] {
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
 * Keeps Tab inside `container`: from its last control back to the first, and Shift+Tab the
 * other way. Returns true when it moved focus, so the caller cancels the browser's own move.
 */
export function wrapFocus(container: HTMLElement, backwards: boolean): boolean {
  const all = controls(container);
  const first = all[0];
  const last = all.at(-1);
  if (!first || !last) return false;
  const active = document.activeElement;
  const edge = backwards ? first : last;
  if (active !== edge && container.contains(active) && active !== container) return false;
  (backwards ? last : first).focus();
  return true;
}

export function setObjectVisible(view: SlideView, objectId: string, visible: boolean): void {
  const object = view.objects.get(objectId);
  if (object) object.hidden = !visible;
}
