import type { CourseObject, Rect } from '@haoua/course-format';
import type { CourseDoc, ObjectInit } from '@haoua/schema';
import { t } from '../i18n';
import type { Box } from '../stage/geometry';
import type { Size } from '../stage/pictures';

export type InsertKind =
  | 'text'
  | 'rectangle'
  | 'ellipse'
  | 'button'
  | 'hotspot'
  | 'panel'
  | 'table';

const SIZES: Record<InsertKind, Size> = {
  text: { width: 480, height: 100 },
  rectangle: { width: 240, height: 160 },
  ellipse: { width: 200, height: 200 },
  button: { width: 220, height: 64 },
  hotspot: { width: 200, height: 120 },
  panel: { width: 640, height: 360 },
  table: { width: 720, height: 220 },
};

const NAMES: Record<InsertKind, Parameters<typeof t>[0]> = {
  text: 'insert.nameText',
  rectangle: 'insert.nameRectangle',
  ellipse: 'insert.nameEllipse',
  button: 'insert.nameButton',
  hotspot: 'insert.nameHotspot',
  panel: 'insert.namePanel',
  table: 'insert.nameTable',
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

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where a new button goes (stage AC: on a layer it landed on top of the text): the middle of
 * the stage when that is free, otherwise centred under everything already there, when it fits.
 */
export function placeButton(size: Size, stage: Size, taken: Box[]): Box {
  const middle = placeNew(size, stage, taken);
  if (!taken.some((other) => overlaps(other, middle))) return middle;
  const bottom = Math.max(...taken.map((other) => other.y + other.height));
  const below = { ...middle, x: Math.round((stage.width - size.width) / 2), y: bottom + 24 };
  return below.y + below.height <= stage.height ? below : middle;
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
    case 'panel':
      return { type: 'panel', name, rect };
    case 'table':
      return { type: 'table', name, rect, rows: 3, columns: 3 };
  }
}

/** Where a new object goes in a scrolling panel (stage S): near the top of its content. */
export function placeInPanel(size: Size, panel: Rect): Box {
  const width = Math.min(size.width, Math.max(40, panel.width - 32));
  return { x: panel.x + 16, y: panel.y + 16, width, height: size.height };
}

/**
 * Adds a new object to the slide's layer and returns its ID; `into` puts it in a scrolling
 * panel (never a panel in a panel).
 */
export function insertObject(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  kind: InsertKind,
  stage: Size,
  existing: Array<{ object: CourseObject; rect: Rect }>,
  into?: { panelId: string; rect: Rect },
): string {
  const inPanel = into && kind !== 'panel' ? into : undefined;
  const rect = inPanel
    ? placeInPanel(SIZES[kind], inPanel.rect)
    : (kind === 'button' ? placeButton : placeNew)(
        SIZES[kind],
        stage,
        existing.map((item) => item.rect),
      );
  const name = nextName(
    kind,
    existing.map((item) => item.object.name),
  );
  return course.addObject(slideId, layerId, {
    ...initFor(kind, name, rect),
    ...(inPanel ? { panelId: inPanel.panelId } : {}),
  });
}
