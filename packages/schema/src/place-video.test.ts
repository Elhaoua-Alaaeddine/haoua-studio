import { type Language, type Rect, resolveGeometry } from '@haoua/course-format';

type Box = Pick<Rect, 'x' | 'y' | 'width' | 'height'>;

import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { applyLayout } from './layouts';
import { freeArea, placeVideo } from './place-video';
import { newTestCourse } from './test-utils';

const text = (en: string) => ({
  en: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text: en }] }],
  ar: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'نص' }] }],
});

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** A slide with the given text boxes, a layout if any, and a video added in its middle. */
function slideWithVideo(boxes: Array<{ name: string; rect: Box }>, layout?: string) {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const base = course.baseLayerId(slideId);
  for (const box of boxes) {
    course.addObject(slideId, base, {
      type: 'text',
      name: box.name,
      rect: box.rect,
      content: text(box.name),
    });
  }
  if (layout) applyLayout(course, slideId, layout);
  const video = course.addObject(slideId, base, {
    type: 'video',
    name: 'Clip',
    rect: { x: 320, y: 180, width: 640, height: 360 },
    media: { base: 'clip.mp4' },
    poster: { base: null },
  });
  return { doc, course, slideId, base, video };
}

/** The video and every text box, in `language`, from the exported course. */
function drawn(doc: ReturnType<typeof newTestCourse>['doc'], slideId: string, language: Language) {
  const slide = toCourseJson(doc).slides.find((s) => s.id === slideId);
  const objects = slide?.base.objects ?? [];
  const rect = (o: (typeof objects)[number]) => resolveGeometry(o.geometry, language);
  return {
    video: rect(objects.find((o) => o.type === 'video') as (typeof objects)[number]),
    texts: objects.filter((o) => o.type === 'text').map(rect),
    layout: slide,
  };
}

function coversNoText(doc: ReturnType<typeof newTestCourse>['doc'], slideId: string) {
  for (const language of ['en', 'ar'] as const) {
    const { video, texts } = drawn(doc, slideId, language);
    for (const box of texts)
      expect(overlaps(video, box), `${language} ${JSON.stringify(box)}`).toBe(false);
  }
}

const TITLE = { name: 'Title', rect: { x: 80, y: 60, width: 1120, height: 90 } };
const BODY = { name: 'Body', rect: { x: 80, y: 180, width: 1120, height: 460 } };

describe('where a video goes (decision 61)', () => {
  it('takes the picture place of a layout that has one', () => {
    const { doc, course, slideId, base, video } = slideWithVideo(
      [TITLE, BODY],
      'titlePointsIllustration',
    );
    expect(placeVideo(course, slideId, base, video)).toEqual({ layoutChanged: null });
    expect(drawn(doc, slideId, 'en').video).toMatchObject({
      x: 800,
      y: 180,
      width: 400,
      height: 460,
    });
    coversNoText(doc, slideId);
  });

  it('changes a layout with no picture place to the nearest one that has one, keeping the text', () => {
    const { doc, course, slideId, base, video } = slideWithVideo([TITLE, BODY], 'titleAndBody');
    expect(placeVideo(course, slideId, base, video)).toEqual({
      layoutChanged: 'titlePointsIllustration',
    });
    expect(drawn(doc, slideId, 'en').video).toMatchObject({
      x: 800,
      y: 180,
      width: 400,
      height: 460,
    });
    // Arabic: mirrored.
    expect(drawn(doc, slideId, 'ar').video).toMatchObject({ x: 80, width: 400 });
    expect(drawn(doc, slideId, 'en').texts).toHaveLength(2);
    coversNoText(doc, slideId);
  });

  it('takes the new picture place before a picture the slide already has', () => {
    const { doc, course, slideId, base, video } = slideWithVideo([TITLE, BODY], 'titleAndBody');
    course.addObject(slideId, base, {
      type: 'image',
      name: 'Photo',
      rect: { x: 100, y: 500, width: 200, height: 100 },
      media: { base: 'photo.png' },
    });
    expect(placeVideo(course, slideId, base, video).layoutChanged).toBe('titlePointsIllustration');
    expect(drawn(doc, slideId, 'en').video).toMatchObject({
      x: 800,
      y: 180,
      width: 400,
      height: 460,
    });
  });

  it('stacks a second column under the first, so neither is under the video', () => {
    const { doc, course, slideId, base, video } = slideWithVideo(
      [
        TITLE,
        { name: 'First', rect: { x: 80, y: 180, width: 540, height: 460 } },
        { name: 'Second', rect: { x: 660, y: 180, width: 540, height: 460 } },
      ],
      'titleTwoColumns',
    );
    expect(placeVideo(course, slideId, base, video).layoutChanged).toBe('titlePointsIllustration');
    expect(drawn(doc, slideId, 'en').texts).toHaveLength(3);
    coversNoText(doc, slideId);
  });

  it('goes beside the text on a slide without a layout, when there is room', () => {
    const { doc, course, slideId, base, video } = slideWithVideo([
      TITLE,
      { name: 'Note', rect: { x: 80, y: 180, width: 500, height: 300 } },
    ]);
    expect(placeVideo(course, slideId, base, video)).toEqual({ layoutChanged: null });
    coversNoText(doc, slideId);
  });

  it('stays where it was put, at its own size, when it covers no text', () => {
    const { doc, course, slideId, base, video } = slideWithVideo([TITLE]);
    expect(placeVideo(course, slideId, base, video)).toEqual({ layoutChanged: null });
    expect(drawn(doc, slideId, 'en').video).toMatchObject({
      x: 320,
      y: 180,
      width: 640,
      height: 360,
    });
  });

  it('gives a slide without a layout and without room a picture layout', () => {
    const { doc, course, slideId, base, video } = slideWithVideo([TITLE, BODY]);
    expect(placeVideo(course, slideId, base, video).layoutChanged).toBe('titlePointsIllustration');
    coversNoText(doc, slideId);
  });

  it('finds the largest free area of the video’s proportions, or none', () => {
    const stage = { width: 1280, height: 720 };
    const area = freeArea(stage, 16 / 9, [TITLE.rect]);
    expect(area?.width).toBeGreaterThanOrEqual(800);
    // Its own size first, when it fits.
    expect(freeArea(stage, 16 / 9, [TITLE.rect], 320)?.width).toBe(320);
    expect(freeArea(stage, 16 / 9, [TITLE.rect, BODY.rect])).toBeNull();
  });
});
