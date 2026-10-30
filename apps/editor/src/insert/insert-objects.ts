import type { CourseObject, Rect } from '@haoua/course-format';
import type { CourseDoc, ObjectInit } from '@haoua/schema';
import { t } from '../i18n';
import type { Box } from '../stage/geometry';
import type { Size } from '../stage/pictures';

export type InsertKind = 'text' | 'rectangle' | 'ellipse' | 'button' | 'hotspot';

const SIZES: Record<InsertKind, Size> = {
  text: { width: 480, height: 100 },
  rectangle: { width: 240, height: 160 },
  ellipse: { width: 200, height: 200 },
  button: { width: 220, height: 64 },
  hotspot: { width: 200, height: 120 },
};

const NAMES: Record<InsertKind, Parameters<typeof t>[0]> = {
  text: 'insert.nameText',
  rectangle: 'insert.nameRectangle',
  ellipse: 'insert.nameEllipse',
  button: 'insert.nameButton',
  hotspot: 'insert.nameHotspot',
};

/** New objects already in the same spot step down and right by this much. */
const CASCADE = 24;

/**
 * Where a new object of `size` goes: the middle of the stage, or a step down and right of
 * every object already sitting exactly there, as PowerPoint does with repeated inserts.
 */
export function placeNew(size: Size, stage: Size, taken: Box[]): Box {
  let box = {
    x: Math.round((stage.width - size.width) / 2),
    y: Math.round((stage.height - size.height) / 2),
    ...size,
  };
  while (taken.some((other) => other.x === box.x && other.y === box.y)) {
    box = { ...box, x: box.x + CASCADE, y: box.y + CASCADE };
    if (box.x + box.width > stage.width || box.y + box.height > stage.height) break;
  }
  return box;
}

/** "Button 3": the kind's name with the first number not used on the slide. */
export function nextName(kind: InsertKind, names: string[]): string {
  for (let number = 1; ; number++) {
    const name = t(NAMES[kind], { number });
    if (!names.includes(name)) return name;
  }
}

/** `base`, or "base 2", "base 3"… when the slide already has it. */
export function uniqueName(base: string, names: string[]): string {
  if (!names.includes(base)) return base;
  for (let number = 2; ; number++) {
    const name = `${base} ${number}`;
    if (!names.includes(name)) return name;
  }
}

/** The size a new icon or illustration starts at, keeping the drawing's shape. */
export function drawingSize(viewBox: readonly number[], width: number): Size {
  const [, , w = 1, h = 1] = viewBox;
  return { width, height: Math.round((width * h) / w) };
}

function initFor(kind: InsertKind, name: string, rect: Box): ObjectInit {
  switch (kind) {
    case 'text':
      return { type: 'text', name, rect };
    case 'rectangle':
    case 'ellipse':
      return { type: 'shape', name, rect, shape: kind };
    case 'button':
      return { type: 'button', name, rect };
    case 'hotspot':
      return { type: 'hotspot', name, rect };
  }
}

/** Adds a new object to the slide's layer and returns its ID. */
export function insertObject(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  kind: InsertKind,
  stage: Size,
  existing: Array<{ object: CourseObject; rect: Rect }>,
): string {
  const rect = placeNew(
    SIZES[kind],
    stage,
    existing.map((item) => item.rect),
  );
  const name = nextName(
    kind,
    existing.map((item) => item.object.name),
  );
  return course.addObject(slideId, layerId, initFor(kind, name, rect));
}
