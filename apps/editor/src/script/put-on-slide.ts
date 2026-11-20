import { type Block, LANGUAGES, type Rect, type RichText } from '@haoua/course-format';
import { type CourseDoc, readContent, type Segment } from '@haoua/schema';
import { t } from '../i18n';

const SIZE = { width: 960, height: 160 };

function isEmpty(rich: RichText): boolean {
  return rich.every(
    (block) =>
      block.type === 'paragraph' &&
      block.content.every((inline) => inline.type === 'text' && !inline.text.trim()),
  );
}

/**
 * "Put on slide" (user, 26 Oct): a segment's English and Arabic become a new text box, centred
 * on `at` or in the middle of the stage. With a text box given as `into`, the segment becomes a
 * new point at the end of that box instead, so a bullet list can be built segment by segment.
 * Returns the text box's ID.
 */
export function putSegmentOnSlide(
  course: CourseDoc,
  place: { slideId: string; layerId: string },
  segment: Segment,
  options: { into?: string; at?: { x: number; y: number } } = {},
): string {
  return course.transact(() => {
    // Heard where it is put: on this layer, or on the slide itself (stage N).
    course.setSegmentLayer(segment.id, place.layerId);
    if (options.into) {
      const address = { ...place, objectId: options.into };
      const content = readContent(course.objectAt(address));
      for (const language of LANGUAGES) {
        const point = segment.text[language];
        if (isEmpty(point)) continue;
        course.setRichText(address, language, withPoint(content[language], point));
      }
      return options.into;
    }
    const stage = course.stageSize();
    const width = Math.min(SIZE.width, stage.width);
    const height = Math.min(SIZE.height, stage.height);
    const centre = options.at ?? { x: stage.width / 2, y: stage.height / 2 };
    const rect: Pick<Rect, 'x' | 'y' | 'width' | 'height'> = {
      x: Math.round(Math.max(0, Math.min(stage.width - width, centre.x - width / 2))),
      y: Math.round(Math.max(0, Math.min(stage.height - height, centre.y - height / 2))),
      width,
      height,
    };
    // A point starts a bullet list, so the points put after it into the box match it.
    const content =
      segment.kind === 'point'
        ? {
            en: isEmpty(segment.text.en) ? segment.text.en : withPoint([], segment.text.en),
            ar: isEmpty(segment.text.ar) ? segment.text.ar : withPoint([], segment.text.ar),
          }
        : segment.text;
    return course.addObject(place.slideId, place.layerId, {
      type: 'text',
      name: t('script.boxName', { code: segment.code }),
      rect,
      content,
    });
  });
}

/** The box's text with `point` as a new bullet at the end, joining a list that ends it. */
export function withPoint(existing: RichText, point: RichText): RichText {
  const item: Block[] = point;
  if (isEmpty(existing)) return [{ type: 'bulletList', items: [item] }];
  const last = existing[existing.length - 1];
  if (last && last.type !== 'paragraph') {
    return [...existing.slice(0, -1), { ...last, items: [...last.items, item] }];
  }
  return [...existing, { type: 'bulletList', items: [item] }];
}
