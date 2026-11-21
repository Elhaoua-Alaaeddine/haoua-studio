import type { Rect } from '@haoua/course-format';
import type { CourseDoc } from './course-doc';
import { readGeometry } from './read';
import { getEntity, getString, type YEntity } from './roots';

/**
 * Named slide layouts (stage L, ADR 0018): named slots in 1280×720, which the course outline
 * (stage O) names too. Applying one places the slide's objects in its slots, the Arabic layout
 * mirrored, and remembers which object fills which slot, so changing the layout moves the
 * content. Phase 2's slide masters build on this.
 */
export type SlotKind = 'text' | 'picture';

export interface LayoutSlot {
  name: string;
  kind: SlotKind;
  /** In 1280×720, scaled to the course's slide size. */
  rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'>;
}

export interface SlideLayout {
  id: string;
  slots: LayoutSlot[];
}

const TITLE: LayoutSlot = {
  name: 'title',
  kind: 'text',
  rect: { x: 80, y: 60, width: 1120, height: 90 },
};

export const LAYOUTS = [
  {
    id: 'titleAndBody',
    slots: [
      TITLE,
      { name: 'body', kind: 'text', rect: { x: 80, y: 180, width: 1120, height: 460 } },
    ],
  },
  {
    id: 'titlePointsIllustration',
    slots: [
      TITLE,
      { name: 'points', kind: 'text', rect: { x: 80, y: 180, width: 680, height: 460 } },
      { name: 'illustration', kind: 'picture', rect: { x: 800, y: 180, width: 400, height: 460 } },
    ],
  },
  {
    id: 'titleIllustrationPoints',
    slots: [
      TITLE,
      { name: 'illustration', kind: 'picture', rect: { x: 80, y: 180, width: 400, height: 460 } },
      { name: 'points', kind: 'text', rect: { x: 520, y: 180, width: 680, height: 460 } },
    ],
  },
  {
    id: 'titleTwoColumns',
    slots: [
      TITLE,
      { name: 'first', kind: 'text', rect: { x: 80, y: 180, width: 540, height: 460 } },
      { name: 'second', kind: 'text', rect: { x: 660, y: 180, width: 540, height: 460 } },
    ],
  },
  {
    id: 'sectionTitle',
    slots: [
      { name: 'title', kind: 'text', rect: { x: 80, y: 250, width: 1120, height: 140 } },
      { name: 'subtitle', kind: 'text', rect: { x: 80, y: 410, width: 1120, height: 80 } },
    ],
  },
  {
    id: 'pictureAndText',
    slots: [
      { name: 'picture', kind: 'picture', rect: { x: 0, y: 0, width: 600, height: 720 } },
      { name: 'title', kind: 'text', rect: { x: 660, y: 120, width: 540, height: 90 } },
      { name: 'body', kind: 'text', rect: { x: 660, y: 230, width: 540, height: 400 } },
    ],
  },
] as const satisfies readonly SlideLayout[];

export type LayoutId = (typeof LAYOUTS)[number]['id'];

/** What a slide remembers: its layout and which object fills each slot. */
export interface SlideLayoutChoice {
  id: string;
  slots: Record<string, string>;
}

export function readSlideLayout(slide: YEntity): SlideLayoutChoice | null {
  const value = slide.get('layout');
  if (!value || typeof value !== 'object') return null;
  const { id, slots } = value as { id?: unknown; slots?: unknown };
  if (typeof id !== 'string') return null;
  return {
    id,
    slots:
      slots && typeof slots === 'object'
        ? Object.fromEntries(
            Object.entries(slots as Record<string, unknown>).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          )
        : {},
  };
}

function kindOf(object: YEntity): SlotKind | null {
  const type = getString(object, 'type');
  if (type === 'text') return 'text';
  if (type === 'image' && !object.get('logo')) return 'picture';
  // Stage AC: an illustration or a video fills a picture place too (the dry run found an
  // inserted illustration left over the text).
  if (type === 'illustration' || type === 'video') return 'picture';
  return null;
}

/**
 * Lays the slide out again with the layout it has, if any, so an object just put on it takes
 * a free place (stage AC: a box put from the Script tab, or an inserted illustration, landed
 * in the middle of a slide that had a layout). Returns whether the slide has a layout.
 */
export function refitLayout(course: CourseDoc, slideId: string): boolean {
  const choice = readSlideLayout(course.slide(slideId));
  if (!choice || !LAYOUTS.some((layout) => layout.id === choice.id)) return false;
  applyLayout(course, slideId, choice.id);
  return true;
}

/**
 * Lays the slide's base layer out with `layoutId` (null forgets the layout and leaves the
 * objects where they are), in one undo step. A slot keeps the object it had by name; the rest
 * take the objects that filled slots of the same kind before, then the slide's other objects
 * of that kind, title first, in reading order. The Arabic layout is the English one mirrored.
 * Returns the slot each object fills. Objects in `first` take free slots of their kind before
 * the rest (decision 61: a video the layout changed for takes the picture place).
 */
export function applyLayout(
  course: CourseDoc,
  slideId: string,
  layoutId: string | null,
  first: readonly string[] = [],
): Record<string, string> {
  return course.transact(() => {
    const slide = course.slide(slideId);
    if (layoutId === null) {
      slide.delete('layout');
      return {};
    }
    const layout = LAYOUTS.find((candidate) => candidate.id === layoutId);
    if (!layout) throw new Error(`There is no layout called ${layoutId}.`);
    const base = course.baseLayerId(slideId);
    const objects = getEntity(course.layer(slideId, base), 'objects');
    const ids = course.objectIds(slideId, base);
    const entity = (id: string) => objects?.get(id) as YEntity | undefined;
    const previous = readSlideLayout(slide);
    const previousLayout = LAYOUTS.find((candidate) => candidate.id === previous?.id);

    const taken = new Set<string>();
    const assigned: Record<string, string> = {};
    const usable = (id: string | undefined, kind: SlotKind) =>
      id !== undefined &&
      ids.includes(id) &&
      !taken.has(id) &&
      entity(id) &&
      kindOf(entity(id) as YEntity) === kind;
    // 1. Same slot name as before.
    for (const slot of layout.slots) {
      const id = previous?.slots[slot.name];
      if (usable(id, slot.kind)) {
        assigned[slot.name] = id as string;
        taken.add(id as string);
      }
    }
    // 2. Objects that filled slots of this kind before, in the old layout's order.
    const before = (kind: SlotKind) =>
      (previousLayout?.slots ?? [])
        .filter((slot) => slot.kind === kind)
        .map((slot) => previous?.slots[slot.name])
        .filter((id): id is string => typeof id === 'string');
    // 3. The rest of the slide, title first, then in reading order (top to bottom).
    const rest = (kind: SlotKind) =>
      ids
        .filter((id) => entity(id) && kindOf(entity(id) as YEntity) === kind)
        .sort((a, b) => {
          const wanted = (id: string) => (first.includes(id) ? 0 : 1);
          if (wanted(a) !== wanted(b)) return wanted(a) - wanted(b);
          const title = (id: string) =>
            /title/i.test(getString(entity(id) as YEntity, 'name')) ? 0 : 1;
          const top = (id: string) => readGeometry(entity(id) as YEntity).base.y;
          return title(a) - title(b) || top(a) - top(b);
        });
    for (const slot of layout.slots) {
      if (assigned[slot.name]) continue;
      const preferred = rest(slot.kind).filter((id) => first.includes(id));
      const id = [...preferred, ...before(slot.kind), ...rest(slot.kind)].find((candidate) =>
        usable(candidate, slot.kind),
      );
      if (id) {
        assigned[slot.name] = id;
        taken.add(id);
      }
    }

    const stage = course.stageSize();
    const sx = stage.width / 1280;
    const sy = stage.height / 720;
    for (const slot of layout.slots) {
      const id = assigned[slot.name];
      if (!id) continue;
      const rect = {
        x: Math.round(slot.rect.x * sx),
        y: Math.round(slot.rect.y * sy),
        width: Math.round(slot.rect.width * sx),
        height: Math.round(slot.rect.height * sy),
      };
      const address = { slideId, layerId: base, objectId: id };
      course.setGeometry(address, rect);
      course.setGeometry(address, { x: stage.width - rect.x - rect.width }, 'ar');
    }
    slide.set('layout', { id: layout.id, slots: assigned } satisfies SlideLayoutChoice);
    return assigned;
  });
}
