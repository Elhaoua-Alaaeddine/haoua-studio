/**
 * Vector drawings: icons and illustrations (stage M, ADR 0019). A drawing is a small tree of
 * SVG shapes kept as plain data, never as SVG text: the player builds it element by element
 * from these lists only, so a drawing can't carry scripts, links, styles or external files.
 */

export const VECTOR_TAGS = [
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
] as const;
export type VectorTag = (typeof VECTOR_TAGS)[number];

export const VECTOR_ATTRIBUTES = [
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'width',
  'height',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'fill-rule',
  'clip-rule',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
] as const;
export type VectorAttribute = (typeof VECTOR_ATTRIBUTES)[number];

export interface VectorNode {
  tag: VectorTag;
  attrs: Partial<Record<VectorAttribute, string>>;
  /** A named part of an illustration (a group), which can move on its own. */
  part?: string;
  children?: VectorNode[];
}

export interface VectorDrawing {
  /** min-x, min-y, width, height, as in SVG's viewBox. */
  viewBox: [number, number, number, number];
  nodes: VectorNode[];
}

/**
 * Numbers, path letters, `#RRGGBB`, keywords and transform functions only: never `url(…)`,
 * quotes or anything that could reach outside the drawing. In the editor's document, `fill`
 * and `stroke` may also be a colour role (`role:primary`), which the export resolves.
 */
const SAFE_VALUE = /^[-+.,\s#()%:\w]*$/;

export function isSafeVectorValue(name: string, value: string): boolean {
  if (!(VECTOR_ATTRIBUTES as readonly string[]).includes(name)) return false;
  if (!SAFE_VALUE.test(value) || /url|script|expression/i.test(value)) return false;
  // Only colours, `none` and `currentColor` (or a role, before export) colour a shape.
  if (name === 'fill' || name === 'stroke') {
    return /^(none|currentColor|#[0-9a-fA-F]{3,8}|role:[a-zA-Z]+([+-]\d{1,3})?)$/.test(value);
  }
  return !value.includes(':');
}

/** The drawing with every `fill` and `stroke` passed through `colour` (roles to `#RRGGBB`). */
export function mapDrawingColours(
  drawing: VectorDrawing,
  colour: (value: string) => string,
): VectorDrawing {
  const node = (n: VectorNode): VectorNode => {
    const attrs = { ...n.attrs };
    if (attrs.fill !== undefined) attrs.fill = colour(attrs.fill);
    if (attrs.stroke !== undefined) attrs.stroke = colour(attrs.stroke);
    return { ...n, attrs, ...(n.children ? { children: n.children.map(node) } : {}) };
  };
  return { ...drawing, nodes: drawing.nodes.map(node) };
}

/**
 * Session 3 on 0.8.3 (ADR 0050): a placeholder illustration without the dashed frame our two
 * placeholders were first drawn with. Placeholders say what they are in Properties and the
 * picker instead, so learners never see the frame.
 */
export function withoutPlaceholderFrame(drawing: VectorDrawing): VectorDrawing {
  const frame = (n: VectorNode) =>
    n.tag === 'rect' && !n.part && n.attrs.fill === 'none' && !!n.attrs['stroke-dasharray'];
  return { ...drawing, nodes: drawing.nodes.filter((n) => !frame(n)) };
}

/** Every value a drawing uses for `fill` or `stroke`. */
export function drawingColours(drawing: VectorDrawing): string[] {
  const found = new Set<string>();
  const visit = (n: VectorNode) => {
    if (n.attrs.fill) found.add(n.attrs.fill);
    if (n.attrs.stroke) found.add(n.attrs.stroke);
    n.children?.forEach(visit);
  };
  drawing.nodes.forEach(visit);
  return [...found];
}

/** The names of the drawing's parts, in document order. */
export function drawingParts(drawing: VectorDrawing): string[] {
  const names: string[] = [];
  const visit = (n: VectorNode) => {
    if (n.part) names.push(n.part);
    n.children?.forEach(visit);
  };
  drawing.nodes.forEach(visit);
  return names;
}
