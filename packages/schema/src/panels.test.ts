import { DEFAULT_PALETTE } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addPolicySlide, INSTRUCTIONS } from './templates';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Scrolling panels and the scrolling policy template (stage S, ADR 0023).

const rect = { x: 100, y: 100, width: 600, height: 300 };

describe('scrolling panels', () => {
  it('hold objects that name them, in slide coordinates, in the course colours', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const base = course.baseLayerId(slideId);
    const panel = course.addObject(slideId, base, { type: 'panel', name: 'Panel', rect });
    const text = course.addObject(slideId, base, {
      type: 'text',
      name: 'Long text',
      rect: { x: 120, y: 120, width: 560, height: 900 },
      panelId: panel,
    });
    const loose = course.addObject(slideId, base, { type: 'text', name: 'Loose', rect });
    const objects = () => toCourseJson(doc).slides.find((s) => s.id === slideId)?.base.objects;
    const json = objects();
    const drawn = json?.find((o) => o.id === panel);
    expect(drawn?.type).toBe('panel');
    expect(drawn && 'style' in drawn && drawn.style.stroke).toBe(DEFAULT_PALETTE.secondary);
    expect(json?.find((o) => o.id === text)?.panelId).toBe(panel);
    expect(json?.find((o) => o.id === text)?.geometry.base.y).toBe(120);

    course.setPanel({ slideId, layerId: base, objectId: loose }, panel);
    expect(objects()?.find((o) => o.id === loose)?.panelId).toBe(panel);
    course.setPanel({ slideId, layerId: base, objectId: loose }, null);
    expect(objects()?.find((o) => o.id === loose)?.panelId).toBeUndefined();
    expect(() => course.setPanel({ slideId, layerId: base, objectId: panel }, panel)).toThrow();
    expect(() => course.setPanel({ slideId, layerId: base, objectId: loose }, text)).toThrow();

    // Moving the panel moves what is in it; deleting it deletes that too, in one undo step.
    course.editGeometry({ slideId, layerId: base, objectId: panel }, 'en', { x: 150, y: 90 });
    expect(objects()?.find((o) => o.id === text)?.geometry.base).toMatchObject({ x: 170, y: 110 });
    expect(objects()?.find((o) => o.id === loose)?.geometry.base).toMatchObject({ x: 100, y: 100 });
    const undo = createUndoManager(doc);
    course.removeObject({ slideId, layerId: base, objectId: panel });
    expect(objects()?.map((o) => o.id)).toEqual([loose]);
    undo.undo();
    expect(objects()?.find((o) => o.id === text)?.panelId).toBe(panel);
  });

  it('what names a panel that isn’t on its layer is simply on the slide', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const base = course.baseLayerId(slideId);
    const text = course.addObject(slideId, base, {
      type: 'text',
      name: 'Text',
      rect,
      panelId: 'nopanel00001',
    });
    const json = toCourseJson(doc).slides.find((s) => s.id === slideId);
    expect(json?.base.objects.find((o) => o.id === text)?.panelId).toBeUndefined();
  });

  it('a trigger waiting for the end of a deleted panel is broken', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide();
    const base = course.baseLayerId(slideId);
    const panel = course.addObject(slideId, base, { type: 'panel', name: 'Panel', rect });
    course.addTrigger(slideId, base, {
      event: { type: 'panelEnd', objectId: panel },
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    expect(checkCourse(toCourseJson(doc)).some((i) => i.code === 'brokenTrigger')).toBe(false);
    course.removeObject({ slideId, layerId: base, objectId: panel });
    expect(checkCourse(toCourseJson(doc)).some((i) => i.code === 'brokenTrigger')).toBe(true);
  });
});

describe('the scrolling policy template', () => {
  it('waits for the end of the policy before its button and Next work', () => {
    const { doc, course } = newTestCourse();
    const first = addPolicySlide(course, null);
    const second = addPolicySlide(course, first);
    const json = toCourseJson(doc);
    const slide = json.slides.find((s) => s.id === first);
    const panel = slide?.base.objects.find((o) => o.type === 'panel');
    const text = slide?.base.objects.find((o) => o.name === 'Policy text');
    const button = slide?.base.objects.find((o) => o.type === 'button');
    expect(text?.panelId).toBe(panel?.id);
    expect(slide?.title).toEqual({ en: 'Acceptable use policy', ar: 'سياسة الاستخدام المقبول' });
    const events = slide?.base.triggers.map((t) => t.event.type);
    expect(events).toEqual(['click', 'timelineStart', 'panelEnd', 'click']);
    expect(slide?.base.triggers[2]?.actions).toEqual([
      { type: 'changeState', objectId: button?.id, state: 'normal' },
    ]);
    // Next waits for the policy to be accepted.
    const accepted = json.variables.find((v) => v.name === 'Policy accepted');
    expect(slide?.base.triggers[0]?.conditions).toEqual([
      { variableId: accepted?.id, operator: 'equals', value: true },
    ]);
    // A second policy slide has its own variable.
    expect(json.variables.map((v) => v.name)).toEqual(['Policy accepted', 'Policy accepted 2']);
    expect(json.slides.map((s) => s.id)).toEqual([first, second]);
    // The text to replace blocks publishing until it is replaced.
    expect(INSTRUCTIONS.policy.en).toMatch(/^Paste the policy here/);
    expect(
      checkCourse(json).some((i) => i.code === 'templateText' && i.objectId === text?.id),
    ).toBe(true);
  });
});
