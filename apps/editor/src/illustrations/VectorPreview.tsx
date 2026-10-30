import {
  mapDrawingColours,
  type Palette,
  resolveColour,
  type VectorDrawing,
  type VectorNode,
} from '@haoua/course-format';
import { createElement, type ReactNode } from 'react';

/** `stroke-width` as React's `strokeWidth`. */
const camel = (name: string) =>
  name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

function node(n: VectorNode, key: number): ReactNode {
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(n.attrs)) props[camel(name)] = value;
  return createElement(n.tag, props, n.children?.map(node));
}

/** A drawing at rest, in the course's colours: the library's previews. */
export function VectorPreview({
  drawing,
  palette,
  className,
}: {
  drawing: VectorDrawing;
  palette: Palette;
  className?: string;
}) {
  const coloured = mapDrawingColours(drawing, (colour) => resolveColour(colour, palette));
  return (
    <svg viewBox={drawing.viewBox.join(' ')} className={className} aria-hidden="true">
      {coloured.nodes.map(node)}
    </svg>
  );
}
