import { LANGUAGES, type RichText } from '@haoua/course-format';
import type * as Y from 'yjs';
import type { Issue } from './check';
import { orderedIds } from './order';
import { readClientCopy } from './profile';
import { readContent } from './read';
import { getArray, getEntity, getRoots, type YEntity } from './roots';

/** Colours a client's palette has no say in, on purpose: white and black text, for one. */
const NEUTRAL = new Set(['#FFFFFF', '#000000']);

function fixed(colour: unknown): string | null {
  if (typeof colour !== 'string' || !colour.startsWith('#')) return null;
  const upper = colour.toUpperCase();
  return NEUTRAL.has(upper) ? null : upper;
}

function markColour(rich: RichText): string | null {
  for (const block of rich) {
    if (block.type === 'paragraph') {
      for (const inline of block.content) {
        const colour = inline.type === 'text' ? fixed(inline.marks?.color) : null;
        if (colour) return colour;
      }
    } else {
      for (const item of block.items) {
        const colour = markColour(item);
        if (colour) return colour;
      }
    }
  }
  return null;
}

/**
 * Fixed colours that bypass the course's colour roles (stage J2, ADR 0015), once a client
 * profile is applied: the client's colours won't reach them. A warning with a Fix link, one
 * per object. White and black stay out of it. Read from the document, because course.json
 * has already turned every role into a fixed colour.
 */
export function fixedColourIssues(doc: Y.Doc): Issue[] {
  const { settings, slides, slideOrder } = getRoots(doc);
  if (!readClientCopy(settings)) return [];
  const issues: Issue[] = [];
  for (const slideId of orderedIds(slideOrder, slides)) {
    const slide = slides.get(slideId) as YEntity;
    const layers = [getEntity(slide, 'base'), ...(getEntity(slide, 'layers')?.values() ?? [])];
    for (const layer of layers as Array<YEntity | undefined>) {
      if (!layer) continue;
      const objects = getEntity(layer, 'objects');
      const order = getArray<string>(layer, 'objectOrder');
      if (!objects || !order) continue;
      for (const objectId of orderedIds(order, objects)) {
        const object = objects.get(objectId) as YEntity;
        const style = object.get('style') as
          | { fill?: unknown; stroke?: unknown; text?: { color?: unknown } }
          | undefined;
        const content = getEntity(object, 'content') ? readContent(object) : null;
        const colour =
          // An icon's own colour (stage M).
          fixed(object.get('colour')) ??
          fixed(style?.fill) ??
          fixed(style?.stroke) ??
          fixed(style?.text?.color) ??
          (content
            ? (LANGUAGES.map((language) => markColour(content[language])).find(Boolean) ?? null)
            : null);
        if (colour) {
          issues.push({
            severity: 'warning',
            code: 'fixedColour',
            slideId,
            layerId: layer.get('id') as string,
            objectId,
            detail: colour,
          });
        }
      }
    }
  }
  return issues;
}
