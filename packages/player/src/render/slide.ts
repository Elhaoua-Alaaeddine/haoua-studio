import type { CourseObject, Layer, Slide } from '@haoua/course-format';
import { type RenderContext, renderObject } from './objects';

export interface SlideView {
  element: HTMLElement;
  layers: Map<string, HTMLElement>;
  objects: Map<string, HTMLElement>;
}

/**
 * The base layer plus every named layer, stacked in order; named layers start hidden.
 * Within a layer, z-order sets the stacking and the tab order sets the DOM order, so
 * keyboard and screen-reader order can differ from what's drawn on top.
 */
export function renderSlide(slide: Slide, context: RenderContext): SlideView {
  const element = document.createElement('div');
  element.className = 'haoua-slide';
  element.dataset.slideId = slide.id;
  const view: SlideView = { element, layers: new Map(), objects: new Map() };
  for (const layer of [slide.base, ...slide.layers]) {
    const layerElement = renderLayer(layer, context, view);
    layerElement.hidden = layer !== slide.base;
    element.append(layerElement);
  }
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

/** Brings the choice list in line with the state: the picked choice, and locked once submitted. */
export function syncChoices(view: SlideView, selectedId: string | null, locked: boolean): void {
  for (const input of view.element.querySelectorAll<HTMLInputElement>('.haoua-choice input')) {
    input.checked = input.value === selectedId;
    input.disabled = locked;
  }
}

export function setObjectVisible(view: SlideView, objectId: string, visible: boolean): void {
  const object = view.objects.get(objectId);
  if (object) object.hidden = !visible;
}
