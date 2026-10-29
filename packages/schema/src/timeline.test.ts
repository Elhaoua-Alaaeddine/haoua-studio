import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { applyLayout, LAYOUTS } from './layouts';
import { readGeometry } from './read';
import { newTestCourse } from './test-utils';
import { readAnimations, withPreset } from './timeline';
import { createUndoManager } from './undo';

function slideWithBoxes() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const base = course.baseLayerId(slideId);
  const rect = { x: 10, y: 10, width: 100, height: 50 };
  const title = course.addObject(slideId, base, {
    type: 'text',
    name: 'Title',
    rect: { ...rect, y: 300 },
  });
  const body = course.addObject(slideId, base, { type: 'text', name: 'Text box 1', rect });
  const picture = course.addObject(slideId, base, {
    type: 'image',
    name: 'Picture',
    rect,
    media: { base: null },
  });
  return { doc, course, slideId, base, title, body, picture };
}

describe('timelines', () => {
  it('give each object a time on its layer, lengthening the timeline as Storyline does', () => {
    const { doc, course, slideId, base, body } = slideWithBoxes();
    const address = { slideId, layerId: base, objectId: body };
    course.setTiming(address, { startMs: 1500, endMs: 7250 });
    expect(course.timelineDuration(slideId, base)).toBe(7250);
    const json = toCourseJson(doc);
    expect(json.slides[0]?.durationMs).toBe(7250);
    expect(json.slides[0]?.base.durationMs).toBe(7250);
    expect(json.slides[0]?.base.objects.find((o) => o.id === body)?.timeline).toEqual({
      startMs: 1500,
      endMs: 7250,
    });
    // The timeline can't end before what's on it starts.
    course.setTimelineDuration(slideId, base, 200);
    expect(course.timelineDuration(slideId, base)).toBe(1500);
  });

  it('give each named layer a timeline of its own, 5 seconds to start with', () => {
    const { doc, course, slideId } = slideWithBoxes();
    const layer = course.addLayer(slideId, 'Feedback');
    expect(course.timelineDuration(slideId, layer)).toBe(5000);
    course.setTimelineDuration(slideId, layer, 3000);
    expect(toCourseJson(doc).slides[0]?.layers[0]?.durationMs).toBe(3000);
  });

  it('keep named cue points in time order, made, moved, renamed and deleted', () => {
    const { doc, course, slideId, base } = slideWithBoxes();
    const late = course.addCuePoint(slideId, base, 4000);
    const early = course.addCuePoint(slideId, base, 1000, 'Point two');
    course.updateCuePoint(slideId, base, late, { name: 'Wrap up', atMs: 6000 });
    expect(course.cuePoints(slideId, base)).toEqual([
      { id: early, name: 'Point two', atMs: 1000 },
      { id: late, name: 'Wrap up', atMs: 6000 },
    ]);
    expect(course.timelineDuration(slideId, base)).toBe(6000);
    expect(toCourseJson(doc).slides[0]?.base.cuePoints).toHaveLength(2);
    course.removeCuePoint(slideId, base, early);
    expect(course.cuePoints(slideId, base).map((cue) => cue.name)).toEqual(['Wrap up']);
  });

  it('keep one entrance and one exit per object, and presets replace them', () => {
    const { doc, course, slideId, base, body } = slideWithBoxes();
    const address = { slideId, layerId: base, objectId: body };
    course.setAnimations(address, withPreset(withPreset([], 'flyInFromStart'), 'fadeOut'));
    course.setAnimations(
      address,
      withPreset(
        readAnimations(toCourseJson(doc).slides[0]?.base.objects[1]?.animations),
        'pointsOneByOne',
      ),
    );
    expect(
      toCourseJson(doc).slides[0]?.base.objects.find((o) => o.id === body)?.animations,
    ).toEqual([
      { kind: 'exit', effect: 'fade', direction: 'bottom', durationMs: 500 },
      {
        kind: 'entrance',
        effect: 'float',
        direction: 'bottom',
        durationMs: 500,
        byParagraph: { stepMs: 700 },
      },
    ]);
    expect(
      readAnimations([{ kind: 'motionPath' }, { kind: 'entrance', effect: 'spin' }, 'junk']),
    ).toEqual([]);
  });
});

describe('named layouts', () => {
  it('place the title and the rest in reading order, mirrored for Arabic, in one undo step', () => {
    const { doc, course, slideId, base, title, body, picture } = slideWithBoxes();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    expect(applyLayout(course, slideId, 'titlePointsIllustration')).toEqual({
      title,
      points: body,
      illustration: picture,
    });
    const geometry = (id: string) => readGeometry(course.object(slideId, base, id));
    expect(geometry(body).base).toMatchObject({ x: 80, y: 180, width: 680, height: 460 });
    // Arabic: the points on the right, the illustration on the left.
    expect(geometry(body).ar).toMatchObject({ x: 520 });
    expect(geometry(picture).ar).toMatchObject({ x: 80 });
    undo.undo();
    expect(geometry(body).base).toMatchObject({ x: 10, y: 10 });
  });

  it('move the content when the layout changes, slot by slot, and forget it with none', () => {
    const { course, slideId, base, title, body, picture } = slideWithBoxes();
    applyLayout(course, slideId, 'titlePointsIllustration');
    expect(applyLayout(course, slideId, 'titleIllustrationPoints')).toEqual({
      title,
      points: body,
      illustration: picture,
    });
    expect(readGeometry(course.object(slideId, base, picture)).base).toMatchObject({ x: 80 });
    // Different slot names: objects of the same kind carry over in order.
    expect(applyLayout(course, slideId, 'titleTwoColumns')).toEqual({ title, first: body });
    applyLayout(course, slideId, null);
    expect(course.slide(slideId).get('layout')).toBeUndefined();
    expect(LAYOUTS.every((layout) => layout.slots.length > 0)).toBe(true);
  });
});
