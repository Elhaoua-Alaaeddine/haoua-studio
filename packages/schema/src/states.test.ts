import { DEFAULT_PALETTE, roleColour } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { BACKGROUND_ID } from './background';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { automaticStates } from './states';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

const rect = { x: 0, y: 0, width: 200, height: 60 };

function withButtons() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const base = course.baseLayerId(slideId);
  const layerId = course.addLayer(slideId, 'More');
  const opener = course.addObject(slideId, base, { type: 'button', name: 'Open', rect });
  const plain = course.addObject(slideId, base, {
    type: 'button',
    name: 'Light',
    rect,
    style: { fill: '#F1F5F9' },
  });
  course.addTrigger(slideId, base, {
    event: { type: 'click', target: { kind: 'object', objectId: opener } },
    actions: [{ type: 'showLayer', layerId }],
  });
  const json = () => toCourseJson(doc).slides.find((s) => s.id === slideId);
  return { doc, course, slideId, base, layerId, opener, plain, json };
}

describe('button states', () => {
  it('are lighter for hover and pressed when the colour is dark, darker when it is light', () => {
    const dark = automaticStates('#1E40AF', false);
    const light = automaticStates('#F1F5F9', false);
    const brightness = (hex?: string | null) => Number.parseInt((hex ?? '').slice(1, 3), 16);
    expect(brightness(dark.hover?.fill)).toBeGreaterThan(0x1e);
    expect(brightness(dark.pressed?.fill)).toBeGreaterThan(brightness(dark.hover?.fill));
    expect(brightness(light.hover?.fill)).toBeLessThan(0xf1);
    expect(dark.disabled).toEqual({ opacity: 0.45 });
  });

  it('give a button that opens a layer its visited tick', () => {
    const { json, opener, plain } = withButtons();
    const objects = json()?.base.objects ?? [];
    expect(objects.find((o) => o.id === opener)?.states?.visited).toEqual({ tick: true });
    expect(objects.find((o) => o.id === plain)?.states?.visited).toBeUndefined();
  });

  it('can be changed in colour roles, turned off, or back to automatic', () => {
    const { course, json, slideId, base, opener } = withButtons();
    const address = { slideId, layerId: base, objectId: opener };
    course.setObjectState(address, 'hover', { fill: roleColour('accent') });
    course.setObjectState(address, 'visited', null);
    let states = json()?.base.objects.find((o) => o.id === opener)?.states;
    expect(states?.hover).toEqual({ fill: DEFAULT_PALETTE.accent });
    expect(states?.visited).toBeUndefined();
    expect(course.storedStates(address)).toEqual({ hover: { fill: 'role:accent' }, visited: null });
    course.setObjectState(address, 'visited', undefined);
    states = json()?.base.objects.find((o) => o.id === opener)?.states;
    expect(states?.visited).toEqual({ tick: true });
  });

  it('a change-state action on a deleted object is a broken trigger', () => {
    const { doc, course, slideId, base, plain } = withButtons();
    course.addTrigger(slideId, base, {
      event: { type: 'timelineStart' },
      actions: [{ type: 'changeState', objectId: plain, state: 'disabled' }],
    });
    course.removeObject({ slideId, layerId: base, objectId: plain });
    expect(checkCourse(toCourseJson(doc)).some((issue) => issue.code === 'brokenTrigger')).toBe(
      true,
    );
  });
});

describe('layer settings', () => {
  it('new layers hide the others; settings change', () => {
    const { course, json, slideId, layerId } = withButtons();
    expect(json()?.layers[0]?.hideOthers).toBe(true);
    course.setLayerSettings(slideId, layerId, { hideOthers: false, modal: true, pauseSlide: true });
    expect(json()?.layers[0]).toMatchObject({ modal: true, pauseSlide: true });
    expect(json()?.layers[0]?.hideOthers).toBeUndefined();
    expect(() =>
      course.setLayerSettings(slideId, course.baseLayerId(slideId), { modal: true }),
    ).toThrow();
  });
});

describe('the course background', () => {
  it('holds objects like a slide, resolves roles and logo slots, and can be hidden per slide', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const undo = createUndoManager(doc);
    const base = course.baseLayerId(BACKGROUND_ID);
    expect(base).toBe(BACKGROUND_ID);
    expect(toCourseJson(doc).background).toBeUndefined();
    const bar = course.addObject(BACKGROUND_ID, base, {
      type: 'shape',
      name: 'Brand bar',
      rect: { x: 0, y: 680, width: 1280, height: 40 },
      style: { fill: roleColour('primary') },
    });
    course.addObject(BACKGROUND_ID, base, {
      type: 'image',
      name: 'Client logo',
      rect: { x: 20, y: 20, width: 160, height: 60 },
      media: { base: null },
      logo: 'client',
    });
    const json = toCourseJson(doc);
    expect(json.background?.objects.map((o) => o.name)).toEqual(['Brand bar', 'Client logo']);
    const shape = json.background?.objects[0];
    expect(shape && 'style' in shape && shape.style.fill).toBe(DEFAULT_PALETTE.primary);
    course.setGeometry({ slideId: BACKGROUND_ID, layerId: base, objectId: bar }, { y: 670 });
    expect(toCourseJson(doc).background?.objects[0]?.geometry.base.y).toBe(670);

    course.setHideBackground(slideId, true);
    expect(toCourseJson(doc).slides.find((s) => s.id === slideId)?.hideBackground).toBe(true);
    expect(() => course.addLayer(BACKGROUND_ID, 'x')).toThrow(/no layers/);
    expect(() => course.removeSlide(BACKGROUND_ID)).toThrow();

    // Its objects are checked before publishing like a slide's, under its own ID.
    const issues = checkCourse(toCourseJson(doc));
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'missingAltText',
        slideId: BACKGROUND_ID,
        layerId: BACKGROUND_ID,
      }),
    );

    undo.undo();
    expect(toCourseJson(doc).background).toBeUndefined();
  });
});
