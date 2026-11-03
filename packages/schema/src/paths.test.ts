import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addMotionPath, removeMotionPath } from './paths';
import { newTestCourse } from './test-utils';
import { ANIMATION_PRESETS, withPreset } from './timeline';
import { createUndoManager } from './undo';

// Motion paths, more effects and slide transitions (stage R, ADR 0022).

function withBox() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'shape',
    name: 'Ball',
    rect: { x: 100, y: 100, width: 80, height: 80 },
  });
  const address = { slideId, layerId, objectId };
  const slide = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
  return { doc, course, slideId, layerId, objectId, address, slide };
}

describe('motion paths', () => {
  it('are added with a trigger that moves the object when the timeline starts', () => {
    const { course, address, slide } = withBox();
    const pathId = addMotionPath(course, address, 'arc');
    const object = slide()?.base.objects[0];
    expect(object?.paths).toEqual([
      {
        id: pathId,
        name: 'Arc 1',
        shape: 'arc',
        dx: 300,
        dy: 0,
        bend: 100,
        durationMs: 2000,
        easing: 'inOut',
        mirror: true,
      },
    ]);
    expect(slide()?.base.triggers.at(-1)).toMatchObject({
      event: { type: 'timelineStart' },
      actions: [{ type: 'movePath', objectId: address.objectId, pathId }],
    });
    expect(addMotionPath(course, address, 'arc')).not.toBe(pathId);
    expect(slide()?.base.objects[0]?.paths?.[1]?.name).toBe('Arc 2');
  });

  it('change, and leave with their moves; undo brings both back', () => {
    const { doc, course, address, slide } = withBox();
    const pathId = addMotionPath(course, address, 'line');
    course.setMotionPath(address, pathId, { dx: -120, dy: 60, easing: 'none', mirror: false });
    expect(slide()?.base.objects[0]?.paths?.[0]).toMatchObject({
      dx: -120,
      dy: 60,
      bend: 0,
      easing: 'none',
      mirror: false,
    });
    const triggers = slide()?.base.triggers.length ?? 0;
    const undo = createUndoManager(doc);
    removeMotionPath(course, address, pathId);
    expect(slide()?.base.objects[0]?.paths).toBeUndefined();
    expect(slide()?.base.triggers).toHaveLength(triggers - 1);
    undo.undo();
    expect(slide()?.base.objects[0]?.paths).toHaveLength(1);
    expect(slide()?.base.triggers).toHaveLength(triggers);
  });

  it('a move along a deleted path is a broken trigger', () => {
    const { doc, course, address, slideId, layerId } = withBox();
    const pathId = addMotionPath(course, address, 'line', { start: null });
    course.addTrigger(slideId, layerId, {
      event: { type: 'timelineStart' },
      actions: [{ type: 'movePath', objectId: address.objectId, pathId }],
    });
    expect(checkCourse(toCourseJson(doc)).some((i) => i.code === 'brokenTrigger')).toBe(false);
    course.setMotionPaths(address, []);
    const broken = checkCourse(toCourseJson(doc)).find((i) => i.code === 'brokenTrigger');
    expect(broken?.detail).toBe('path');
  });

  it('tolerate what another version wrote', () => {
    const { course, address, slide } = withBox();
    course.setMotionPaths(address, [
      // biome-ignore lint/suspicious/noExplicitAny: a path as another version could store it
      { id: 'p1', shape: 'line', dx: 10 } as any,
      // biome-ignore lint/suspicious/noExplicitAny: an unknown shape is left out
      { id: 'p2', shape: 'spiral' } as any,
    ]);
    expect(slide()?.base.objects[0]?.paths).toEqual([
      {
        id: 'p1',
        name: '',
        shape: 'line',
        dx: 10,
        dy: 0,
        bend: 0,
        durationMs: 2000,
        easing: 'inOut',
        mirror: true,
      },
    ]);
  });
});

describe('more effects and transitions', () => {
  it('keeps zoom, grow, wipe, split, bounce and swivel, and their presets', () => {
    const { course, address, slide } = withBox();
    course.setAnimations(address, withPreset(withPreset([], 'wipeFromStart'), 'zoomOut'));
    expect(slide()?.base.objects[0]?.animations).toEqual([
      ANIMATION_PRESETS.wipeFromStart,
      ANIMATION_PRESETS.zoomOut,
    ]);
    for (const effect of ['zoom', 'grow', 'split', 'bounce', 'swivel'] as const) {
      course.setAnimations(address, [
        { kind: 'entrance', effect, direction: 'start', durationMs: 400 },
      ]);
      expect(slide()?.base.objects[0]?.animations[0]?.effect).toBe(effect);
    }
  });

  it('a slide fades in, or doesn’t', () => {
    const { course, slideId, slide } = withBox();
    expect(slide()?.transition).toBeUndefined();
    course.setSlideTransition(slideId, { effect: 'fade', durationMs: 800 });
    expect(slide()?.transition).toEqual({ effect: 'fade', durationMs: 800 });
    course.setSlideTransition(slideId, null);
    expect(slide()?.transition).toBeUndefined();
  });
});
