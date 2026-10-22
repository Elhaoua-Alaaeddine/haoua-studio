import { type ColourRole, roleColour } from '@haoua/course-format';
import * as Y from 'yjs';
import type { Migration } from './migrations';
import { getRoots, type YEntity } from './roots';

/**
 * Schema 2 (ADR 0015, stage J1): colours the starter, templates and sample have always used
 * become colour roles, so a client's palette can restyle older courses too. Only exact
 * matches change, by where the colour is used; every other colour was chosen on purpose and
 * stays fixed. The roles' default colours are these same colours, so nothing changes on
 * screen.
 */
const FILLS: Record<string, ColourRole> = {
  '#1E40AF': 'primary',
  '#E5E7EB': 'secondary',
  '#F8FAFC': 'background',
};
const STROKES: Record<string, ColourRole> = { '#1E40AF': 'primary' };
const TEXT: Record<string, ColourRole> = { '#1F2937': 'bodyText', '#1E40AF': 'textAccent' };

function role(map: Record<string, ColourRole>, colour: unknown): string | undefined {
  if (typeof colour !== 'string') return undefined;
  const found = map[colour.toUpperCase()];
  return found ? roleColour(found) : undefined;
}

function migrateStyle(object: YEntity): void {
  const style = object.get('style');
  if (!style || typeof style !== 'object') return;
  const { fill, stroke, text } = style as { fill?: unknown; stroke?: unknown; text?: unknown };
  const textColour =
    text && typeof text === 'object' ? (text as { color?: unknown }).color : undefined;
  const next = {
    fill: role(FILLS, fill),
    stroke: role(STROKES, stroke),
    textColour: role(TEXT, textColour),
  };
  if (!next.fill && !next.stroke && !next.textColour) return;
  // Setting the same values on two devices converges.
  object.set('style', {
    ...(style as object),
    ...(next.fill ? { fill: next.fill } : {}),
    ...(next.stroke ? { stroke: next.stroke } : {}),
    ...(next.textColour ? { text: { ...(text as object), color: next.textColour } } : {}),
  });
}

/**
 * Colour marks inside rich text, changed in place with `format`, never by rewriting the text:
 * two devices formatting the same stretch with the same value converge, where two rewrites
 * would leave the text twice.
 */
function migrateMarks(node: Y.XmlFragment | Y.XmlElement): void {
  for (const child of node.toArray()) {
    if (child instanceof Y.XmlText) {
      let at = 0;
      for (const piece of child.toDelta() as Array<{
        insert: unknown;
        attributes?: Record<string, unknown>;
      }>) {
        const length = typeof piece.insert === 'string' ? piece.insert.length : 1;
        const textStyle = piece.attributes?.textStyle as Record<string, unknown> | undefined;
        const next = role(TEXT, textStyle?.color);
        if (textStyle && next)
          child.format(at, length, { textStyle: { ...textStyle, color: next } });
        at += length;
      }
    } else if (child instanceof Y.XmlElement) {
      migrateMarks(child);
    }
  }
}

function eachObject(doc: Y.Doc, visit: (object: YEntity) => void): void {
  for (const slide of getRoots(doc).slides.values()) {
    const layers: YEntity[] = [];
    const base = slide.get('base');
    if (base instanceof Y.Map) layers.push(base as YEntity);
    const named = slide.get('layers');
    if (named instanceof Y.Map) for (const layer of named.values()) layers.push(layer as YEntity);
    for (const layer of layers) {
      const objects = layer.get('objects');
      if (!(objects instanceof Y.Map)) continue;
      for (const object of objects.values()) visit(object as YEntity);
    }
  }
}

export const COLOUR_ROLES_MIGRATION: Migration = {
  to: 2,
  description: 'Colours the templates use become colour roles',
  migrate(doc) {
    eachObject(doc, (object) => {
      migrateStyle(object);
      const content = object.get('content');
      if (!(content instanceof Y.Map)) return;
      for (const fragment of content.values()) {
        if (fragment instanceof Y.XmlFragment) migrateMarks(fragment);
      }
    });
  },
};
