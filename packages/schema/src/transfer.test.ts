import type { RichText, Slide } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import {
  copyLayers,
  copyObjects,
  copySlides,
  pasteLayers,
  pasteObjects,
  pasteSlides,
} from './clipboard';
import type { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addQuestionSlide } from './templates';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Copy and paste between projects (stage W, ADR 0027): two courses, one copied from, one
// pasted into.

const words = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];
const slideOf = (doc: Y.Doc, id: string) =>
  toCourseJson(doc).slides.find((slide) => slide.id === id) as Slide;

/** The source: a slide with a picture, a box showing a variable and a detail, a button that opens a layer and adds to the variable, and a recording on the layer. */
function source() {
  const { doc, course } = newTestCourse('a');
  const slideId = course.addSlide({ title: { en: 'Tips', ar: 'نصائح' } });
  const base = course.baseLayerId(slideId);
  const layerId = course.addLayer(slideId, 'More');
  const score = course.addVariable({ name: 'Points', type: 'number', defaultValue: 0 });
  const company = course.addDetail('ClientName', { en: 'Acme', ar: 'أكمي' });
  course.registerAsset({
    key: 'abc123.png',
    sha256: 'abc123',
    ext: 'png',
    mime: 'image/png',
    bytes: 10,
    name: 'logo.png',
    width: 10,
    height: 10,
  });
  const picture = course.addObject(slideId, base, {
    type: 'image',
    name: 'Logo',
    rect: { x: 0, y: 0, width: 100, height: 100 },
    media: { base: 'abc123.png' },
  });
  const box = course.addObject(slideId, base, {
    type: 'text',
    name: 'Points box',
    rect: { x: 0, y: 120, width: 400, height: 60 },
    style: { fill: 'role:primary' },
    content: {
      en: [
        {
          type: 'paragraph',
          content: [
            { type: 'variable', variableId: score },
            { type: 'text', text: ' at ' },
            { type: 'variable', variableId: company },
          ],
        },
      ],
    },
  });
  const button = course.addObject(slideId, base, {
    type: 'button',
    name: 'More button',
    rect: { x: 0, y: 200, width: 200, height: 50 },
    content: { en: words('More'), ar: words('المزيد') },
  });
  course.addTrigger(slideId, base, {
    event: { type: 'click', target: { kind: 'object', objectId: button } },
    actions: [
      { type: 'showLayer', layerId },
      { type: 'setVariable', variableId: score, operation: { kind: 'add', amount: 1 } },
    ],
  });
  course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Layer text',
    rect: { x: 0, y: 300, width: 400, height: 60 },
    content: { en: words('Say more') },
  });
  const segment = course.addSegment(slideId, { text: { en: words('Hello'), ar: words('مرحبا') } });
  const code = course.segments(slideId)[0]?.code ?? '';
  course.registerAsset({
    key: 'def456.mp3',
    sha256: 'def456',
    ext: 'mp3',
    mime: 'audio/mpeg',
    bytes: 20,
    name: 'S01_01_en.mp3',
    durationMs: 2000,
  });
  course.addClip({
    slideId,
    layerId,
    language: 'en',
    asset: 'def456.mp3',
    name: 'S01_01_en.mp3',
    startMs: 0,
    durationMs: 2000,
    codes: [code],
    marks: null,
  });
  course.setSegmentLayer(segment, layerId);
  return { doc, course, slideId, base, layerId, score, company, picture, box, button, code };
}

function target(): { doc: Y.Doc; course: CourseDoc; slideId: string } {
  const { doc, course } = newTestCourse('b');
  const slideId = course.addSlide({ title: { en: 'Here', ar: 'هنا' } });
  return { doc, course, slideId };
}

describe('pasting objects into another course', () => {
  it('brings their triggers, merges the variable by name and drops a layer that isn’t there', () => {
    const from = source();
    const to = target();
    const points = to.course.addVariable({ name: 'points', type: 'number', defaultValue: 5 });
    const clip = copyObjects(from.course, from.slideId, from.base, [from.box, from.button]);
    expect(clip.variables.map((v) => v.name)).toEqual(['Points']);
    expect(clip.details.map((d) => d.name)).toEqual(['ClientName']);

    const base = to.course.baseLayerId(to.slideId);
    const { ids, report } = pasteObjects(to.course, clip, to.slideId, base, 0);
    const slide = slideOf(to.doc, to.slideId);
    const [box, button] = ids.map((id) => slide.base.objects.find((o) => o.id === id));
    // The variable in the text is the course's own "points"; the detail was added.
    expect(to.course.details().map((d) => d.name)).toEqual(['ClientName']);
    expect(box?.type === 'text' && box.content.en).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'variable', variableId: points },
          { type: 'text', text: ' at ' },
          // A company detail is written out in course.json: the one added, from the source.
          { type: 'text', text: 'Acme' },
        ],
      },
    ]);
    // Colour roles stay roles: the course's own colours.
    expect(
      to.course.storedStyle({ slideId: to.slideId, layerId: base, objectId: box?.id ?? '' })?.fill,
    ).toBe('role:primary');
    // The button's trigger came along; showing a layer this slide hasn't was taken off.
    const trigger = slide.base.triggers.find(
      (t) =>
        t.event.type === 'click' &&
        t.event.target.kind === 'object' &&
        t.event.target.objectId === button?.id,
    );
    expect(trigger?.actions).toEqual([
      { type: 'setVariable', variableId: points, operation: { kind: 'add', amount: 1 } },
    ]);
    expect(report.dropped.map((d) => [d.part, d.index, d.trigger.actions[d.index]?.type])).toEqual([
      ['action', 0, 'showLayer'],
    ]);
    expect(report.variablesMatched).toEqual(['Points']);
    expect(report.detailsAdded).toEqual(['ClientName']);
  });

  it('lists the pictures to bring, by asset record', () => {
    const from = source();
    const clip = copyObjects(from.course, from.slideId, from.base, [from.picture]);
    expect(clip.assets.map((asset) => asset.key)).toEqual(['abc123.png']);
  });

  it('uses the course’s company detail of the same name', () => {
    const from = source();
    const to = target();
    const own = to.course.addDetail('ClientName', { en: 'Globex' });
    const { report } = pasteObjects(
      to.course,
      copyObjects(from.course, from.slideId, from.base, [from.box]),
      to.slideId,
      to.course.baseLayerId(to.slideId),
      0,
    );
    expect(report.detailsMatched).toEqual(['ClientName']);
    expect(own).toBeTruthy();
    expect(JSON.stringify(slideOf(to.doc, to.slideId).base.objects)).toContain('Globex');
  });
});

describe('pasting slides into another course', () => {
  it('brings the script and recordings, renaming a code the course already uses', () => {
    const from = source();
    const to = target();
    // The target's own first slide already uses the source's code.
    to.course.addSegment(to.slideId, { code: from.code, text: { en: words('Mine') } });
    const clip = copySlides(from.course, [from.slideId]);
    const [pasted] = pasteSlides(to.course, clip, to.slideId).ids;
    const script = to.course.segments(pasted ?? '');
    expect(script.map((s) => s.code)).toEqual(['S02_01']);
    const [recording] = to.course.clips(pasted ?? '');
    expect(recording?.codes).toEqual(['S02_01']);
    expect(recording?.asset).toBe('def456.mp3');
    const slide = slideOf(to.doc, pasted ?? '');
    expect(recording?.layerId).toBe(slide.layers[0]?.id);
    // The layer and its button came together, so its trigger still opens it.
    expect(slide.base.triggers[1]?.actions[0]).toEqual({
      type: 'showLayer',
      layerId: slide.layers[0]?.id,
    });
    expect(clip.assets.map((a) => a.key).sort()).toEqual(['abc123.png', 'def456.mp3']);
  });

  it('keeps a free reporting ID, and gives a taken one the next free number', () => {
    const { doc: fromDoc, course: from } = newTestCourse('a');
    const q1 = addQuestionSlide(from, null, 'multipleChoice');
    const q2 = addQuestionSlide(from, q1, 'trueFalse');
    const to = target();
    addQuestionSlide(to.course, to.slideId, 'multipleChoice');
    const { ids, report } = pasteSlides(to.course, copySlides(from, [q1, q2]), null);
    const reporting = ids.map((id) => slideOf(to.doc, id).question?.reportingId);
    // Q01 is taken, and Q02 comes with the paste: the next free number is 3.
    expect(reporting).toEqual(['Q03', 'Q02']);
    expect(report.renumbered).toEqual([{ from: 'Q01', to: 'Q03' }]);
    expect(slideOf(fromDoc, q2).question?.reportingId).toBe('Q02');
  });

  it('drops a jump to a slide the course doesn’t have', () => {
    const { course: from } = newTestCourse('a');
    const first = from.addSlide();
    const second = from.addSlide();
    from.addTrigger(first, from.baseLayerId(first), {
      event: { type: 'timelineEnd' },
      actions: [{ type: 'jumpToSlide', target: { kind: 'slide', slideId: second } }],
    });
    const to = target();
    const { ids, report } = pasteSlides(to.course, copySlides(from, [first]), null);
    expect(report.dropped.map((d) => d.part)).toEqual(['action']);
    // Its only action gone, the trigger went too; Next's default trigger stays.
    expect(slideOf(to.doc, ids[0] ?? '').base.triggers.map((t) => t.event.type)).toEqual(['click']);
  });

  it('is one undo step', () => {
    const from = source();
    const to = target();
    const undo = createUndoManager(to.doc, { captureTimeoutMs: 0 });
    const before = toCourseJson(to.doc);
    const scriptBefore = to.course.segmentCodes();
    pasteSlides(to.course, copySlides(from.course, [from.slideId]), null);
    undo.undo();
    expect(toCourseJson(to.doc)).toEqual(before);
    expect(to.course.segmentCodes()).toEqual(scriptBefore);
    expect(to.course.variableIds()).toEqual([]);
  });
});

describe('pasting layers', () => {
  it('brings a layer with its objects, recording and script onto another slide', () => {
    const from = source();
    const to = target();
    const clip = copyLayers(from.course, from.slideId, [from.layerId]);
    const [layerId] = pasteLayers(to.course, clip, to.slideId).ids;
    const slide = slideOf(to.doc, to.slideId);
    expect(slide.layers.map((l) => [l.id, l.name])).toEqual([[layerId, 'More']]);
    expect(slide.layers[0]?.objects.map((o) => o.name)).toEqual(['Layer text']);
    expect(to.course.clips(to.slideId).map((c) => c.layerId)).toEqual([layerId]);
    expect(to.course.segments(to.slideId).map((s) => s.code)).toEqual([from.code]);
  });
});
