import {
  type IconGlyph,
  type IconObject,
  type IllustrationObject,
  isSafeVectorValue,
  VECTOR_TAGS,
  type VectorDrawing,
  type VectorNode,
} from '@haoua/course-format';

/**
 * Icons and illustrations (stage M, ADR 0019), drawn as inline SVG built element by element
 * from the allowed shapes and attributes only (never from SVG text), so a drawing can't run
 * anything. Each shape is marked for draw-on: whether it is filled, outlined or both, and the
 * colour its outline is traced in.
 */
const SVG = 'http://www.w3.org/2000/svg';

interface Paint {
  fill: string;
  stroke: string;
}

function svgElement(tag: string): SVGElement {
  return document.createElementNS(SVG, tag) as SVGElement;
}

function build(node: VectorNode, inherited: Paint): SVGElement | null {
  if (!(VECTOR_TAGS as readonly string[]).includes(node.tag)) return null;
  const element = svgElement(node.tag);
  for (const [name, value] of Object.entries(node.attrs)) {
    // Roles are resolved on export; one left over draws in the inherited colour instead.
    if (value && !value.startsWith('role:') && isSafeVectorValue(name, value)) {
      element.setAttribute(name, value);
    }
  }
  const paint = {
    fill: element.getAttribute('fill') ?? inherited.fill,
    stroke: element.getAttribute('stroke') ?? inherited.stroke,
  };
  if (node.tag === 'g') {
    if (node.part) element.setAttribute('data-part', node.part);
    for (const child of node.children ?? []) {
      const built = build(child, paint);
      if (built) element.append(built);
    }
  } else {
    const filled = paint.fill !== 'none';
    const stroked = paint.stroke !== 'none';
    element.setAttribute('data-draw', filled && stroked ? 'both' : stroked ? 'stroke' : 'fill');
    element.setAttribute('data-trace', stroked ? paint.stroke : paint.fill);
  }
  return element;
}

/** A drawing's shapes inside `parent`, which has the paint `inherited`. */
function appendDrawing(parent: SVGElement, drawing: VectorDrawing, inherited: Paint): void {
  for (const node of drawing.nodes) {
    const built = build(node, inherited);
    if (built) parent.append(built);
  }
}

function svgRoot(drawing: VectorDrawing): SVGSVGElement {
  const svg = svgElement('svg') as SVGSVGElement;
  svg.setAttribute('viewBox', drawing.viewBox.join(' '));
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('haoua-vector');
  return svg;
}

/** A glyph in its own coordinates, fitted into a `width` × `height` box at the origin. */
function nestedGlyph(glyph: IconGlyph, width: number, height: number): SVGElement {
  const inner = svgElement('svg');
  inner.setAttribute('viewBox', glyph.drawing.viewBox.join(' '));
  inner.setAttribute('width', String(width));
  inner.setAttribute('height', String(height));
  inner.setAttribute('overflow', 'visible');
  appendDrawing(inner, glyph.drawing, { fill: 'currentColor', stroke: 'none' });
  return inner;
}

/**
 * An icon in its colour (`currentColor`). Everything sits in one `.haoua-motion` group that its
 * motion moves; a swap's second icon waits, transparent, in `.haoua-glyph-swap`.
 */
/** A glyph on its own, in the text's colour (30 Nov: pictures on drag and drop items). */
export function glyphSvg(glyph: IconGlyph): SVGSVGElement {
  const svg = svgRoot(glyph.drawing);
  svg.setAttribute('fill', 'currentColor');
  appendDrawing(svg, glyph.drawing, { fill: 'currentColor', stroke: 'none' });
  return svg;
}

export function renderIcon(object: IconObject): HTMLElement {
  const frame = document.createElement('div');
  frame.style.color = object.colour;
  const svg = svgRoot(object.glyph.drawing);
  svg.setAttribute('fill', 'currentColor');
  const [x, y, width, height] = object.glyph.drawing.viewBox;
  const motion = svgElement('g');
  motion.classList.add('haoua-motion');
  const glyph = svgElement('g');
  glyph.classList.add('haoua-glyph');
  appendDrawing(glyph, object.glyph.drawing, { fill: 'currentColor', stroke: 'none' });
  motion.append(glyph);
  if (object.motion?.preset === 'swap' && object.swapTo) {
    const swap = svgElement('g');
    swap.classList.add('haoua-glyph-swap');
    swap.setAttribute('transform', `translate(${x} ${y})`);
    swap.style.opacity = '0';
    swap.append(nestedGlyph(object.swapTo, width, height));
    motion.append(swap);
  }
  svg.append(motion);
  frame.append(svg);
  return frame;
}

/** An illustration; each named part is a group (`data-part`) its motion moves. */
export function renderIllustration(object: IllustrationObject): HTMLElement {
  const frame = document.createElement('div');
  const svg = svgRoot(object.illustration.drawing);
  appendDrawing(svg, object.illustration.drawing, { fill: '#000000', stroke: 'none' });
  frame.append(svg);
  return frame;
}
