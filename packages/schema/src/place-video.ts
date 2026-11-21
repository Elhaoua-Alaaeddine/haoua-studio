import { type Language, type Rect, resolveGeometry } from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import { applyLayout, LAYOUTS, type LayoutId, readSlideLayout } from './layouts';
import { readGeometry } from './read';
import { getEntity, getString, type YEntity } from './roots';

/**
 * Where a video added to a slide goes (decision 61): never over text.
 * - On a slide whose layout has a free picture place, it takes it.
 * - On a slide whose layout has no picture place, the slide changes to the nearest layout that
 *   has one, keeping its text (a second column goes under the first), and the video takes it.
 * - Elsewhere (no layout, every picture place taken, or a layer) it stays where it was put
 *   if it covers no text; else it moves to a free area, at its own size if one fits. With no
 *   free area on the slide itself, the slide takes a picture layout as above.
 * The Arabic placement is the English one mirrored, or found on its own when the mirror would
 * cover Arabic text.
 */

/** The nearest layout with a picture place, for a layout that has none. */
const WITH_PICTURE: Record<string, LayoutId> = {
  titleAndBody: 'titlePointsIllustration',
  titleTwoColumns: 'titlePointsIllustration',
  sectionTitle: 'pictureAndText',
};
/** For a slide with no layout and no free area. */
const DEFAULT_WITH_PICTURE: LayoutId = 'titlePointsIllustration';

export interface VideoPlacement {
  /** The layout the slide changed to, so the author can be told and undo it. */
  layoutChanged: LayoutId | null;
}

/** A rectangle on the slide, without rotation. */
type Box = Pick<Rect, 'x' | 'y' | 'width' | 'height'>;

/** Objects whose text a video must not cover. */
function holdsText(object: YEntity): boolean {
  const type = getString(object, 'type');
  return type === 'text' || type === 'shape' || type === 'button';
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const hasPictureSlot = (id: string) =>
  LAYOUTS.find((layout) => layout.id === id)?.slots.some((slot) => slot.kind === 'picture') ??
  false;

/** The text rectangles of a layer, in `language`, without `except`. */
function textRects(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  except: string,
  language: Language,
): Box[] {
  const objects = getEntity(course.layer(slideId, layerId), 'objects');
  return course
    .objectIds(slideId, layerId)
    .filter((id) => id !== except)
    .map((id) => objects?.get(id) as YEntity | undefined)
    .filter((object): object is YEntity => object !== undefined && holdsText(object))
    .map((object) => resolveGeometry(readGeometry(object), language));
}

/**
 * A rectangle of the video's proportions that covers none of `obstacles`, inside the
 * slide's margins and above the logo slots: as wide as `preferredWidth` if one fits, else the
 * widest that does, down to 160. Null when none does.
 */
export function freeArea(
  stage: { width: number; height: number },
  aspect: number,
  obstacles: readonly Box[],
  preferredWidth = Number.POSITIVE_INFINITY,
): Box | null {
  const sx = stage.width / 1280;
  const sy = stage.height / 720;
  const left = 80 * sx;
  const top = 60 * sy;
  const right = 1200 * sx;
  const bottom = 640 * sy;
  const gap = 16 * sx;
  const padded = obstacles.map((r) => ({
    x: r.x - gap,
    y: r.y - gap,
    width: r.width + 2 * gap,
    height: r.height + 2 * gap,
  }));
  const step = 20 * sx;
  for (let width = Math.min(right - left, preferredWidth); width >= 160 * sx; width -= 40 * sx) {
    const height = width / aspect;
    if (height > bottom - top) continue;
    for (let y = top; y + height <= bottom; y += step) {
      // Towards the end of the reading line first: the right in English.
      for (let x = right - width; x >= left; x -= step) {
        const rect = { x, y, width, height };
        if (!padded.some((obstacle) => overlaps(rect, obstacle))) {
          return {
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(width),
            height: Math.round(height),
          };
        }
      }
    }
  }
  return null;
}

/**
 * After a layout change, text objects left without a place (a second column) are stacked in
 * the text place with the one that has it, in reading order, so none sits in the picture place.
 */
function stackLeftoverText(
  course: CourseDoc,
  slideId: string,
  layoutId: LayoutId,
  assigned: Record<string, string>,
): void {
  const layout = LAYOUTS.find((candidate) => candidate.id === layoutId);
  const textSlot = layout?.slots.find((slot) => slot.kind === 'text' && slot.name !== 'title');
  if (!layout || !textSlot) return;
  const base = course.baseLayerId(slideId);
  const objects = getEntity(course.layer(slideId, base), 'objects');
  const placed = new Set(Object.values(assigned));
  const entity = (id: string) => objects?.get(id) as YEntity | undefined;
  const leftovers = course
    .objectIds(slideId, base)
    .filter((id) => !placed.has(id) && getString(entity(id) as YEntity, 'type') === 'text');
  if (leftovers.length === 0) return;
  const owner = assigned[textSlot.name];
  const stack = [...(owner ? [owner] : []), ...leftovers].sort(
    (a, b) =>
      readGeometry(entity(a) as YEntity).base.y - readGeometry(entity(b) as YEntity).base.y ||
      readGeometry(entity(a) as YEntity).base.x - readGeometry(entity(b) as YEntity).base.x,
  );
  const stage = course.stageSize();
  const sx = stage.width / 1280;
  const sy = stage.height / 720;
  const gap = 20 * sy;
  const slot = {
    x: Math.round(textSlot.rect.x * sx),
    y: Math.round(textSlot.rect.y * sy),
    width: Math.round(textSlot.rect.width * sx),
    height: Math.round(textSlot.rect.height * sy),
  };
  const each = Math.floor((slot.height - gap * (stack.length - 1)) / stack.length);
  stack.forEach((id, index) => {
    const rect = { ...slot, y: Math.round(slot.y + index * (each + gap)), height: each };
    const address = { slideId, layerId: base, objectId: id };
    course.setGeometry(address, rect);
    course.setGeometry(
      address,
      { x: stage.width - rect.x - rect.width, y: rect.y, width: rect.width, height: rect.height },
      'ar',
    );
  });
}

function changeLayout(
  course: CourseDoc,
  slideId: string,
  layoutId: LayoutId,
  videoId: string,
): VideoPlacement {
  // The video the layout changes for takes its picture place.
  const assigned = applyLayout(course, slideId, layoutId, [videoId]);
  stackLeftoverText(course, slideId, layoutId, assigned);
  return { layoutChanged: layoutId };
}

/** Puts the video in a free area of its layer, in English and Arabic. Returns whether it fit. */
function intoFreeArea(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  objectId: string,
): boolean {
  const stage = course.stageSize();
  const objects = getEntity(course.layer(slideId, layerId), 'objects');
  const object = objects?.get(objectId) as YEntity | undefined;
  if (!object) return false;
  const geometry = readGeometry(object);
  const englishText = textRects(course, slideId, layerId, objectId, 'en');
  const arabicText = textRects(course, slideId, layerId, objectId, 'ar');
  const aspect = geometry.base.width / Math.max(1, geometry.base.height);
  const address = { slideId, layerId, objectId };
  // English: where it was put, at its own size, unless that covers text.
  let english = resolveGeometry(geometry, 'en');
  if (englishText.some((rect) => overlaps(english, rect))) {
    const found = freeArea(stage, aspect, englishText, geometry.base.width);
    if (!found) return false;
    english = { ...english, ...found };
    course.setGeometry(address, found);
  }
  // Arabic: as it is if that covers no Arabic text, else the English place mirrored, else a
  // free area of its own.
  const arabicNow = resolveGeometry(readGeometry(object), 'ar');
  if (!arabicText.some((rect) => overlaps(arabicNow, rect))) return true;
  const mirrored = {
    x: stage.width - english.x - english.width,
    y: english.y,
    width: english.width,
    height: english.height,
  };
  const arabic = arabicText.some((rect) => overlaps(mirrored, rect))
    ? (freeArea(stage, aspect, arabicText, english.width) ?? mirrored)
    : mirrored;
  course.setGeometry(address, arabic, 'ar');
  return true;
}

export function placeVideo(
  course: CourseDoc,
  slideId: string,
  layerId: string,
  objectId: string,
): VideoPlacement {
  return course.transact(() => {
    const none: VideoPlacement = { layoutChanged: null };
    if (layerId !== course.baseLayerId(slideId)) {
      intoFreeArea(course, slideId, layerId, objectId);
      return none;
    }
    const choice = readSlideLayout(course.slide(slideId));
    const known = choice && LAYOUTS.some((layout) => layout.id === choice.id) ? choice.id : null;
    if (known && hasPictureSlot(known)) {
      const assigned = applyLayout(course, slideId, known);
      if (Object.values(assigned).includes(objectId)) return none;
      // Every picture place is taken: a free area, else the first picture place, over a
      // picture but never over text.
      if (!intoFreeArea(course, slideId, layerId, objectId)) {
        const slot = LAYOUTS.find((layout) => layout.id === known)?.slots.find(
          (s) => s.kind === 'picture',
        );
        if (slot) {
          const stage = course.stageSize();
          const rect = {
            x: Math.round((slot.rect.x * stage.width) / 1280),
            y: Math.round((slot.rect.y * stage.height) / 720),
            width: Math.round((slot.rect.width * stage.width) / 1280),
            height: Math.round((slot.rect.height * stage.height) / 720),
          };
          const address = { slideId, layerId, objectId };
          course.setGeometry(address, rect);
          course.setGeometry(address, { ...rect, x: stage.width - rect.x - rect.width }, 'ar');
        }
      }
      return none;
    }
    if (known)
      return changeLayout(course, slideId, WITH_PICTURE[known] ?? DEFAULT_WITH_PICTURE, objectId);
    if (intoFreeArea(course, slideId, layerId, objectId)) return none;
    return changeLayout(course, slideId, DEFAULT_WITH_PICTURE, objectId);
  });
}
