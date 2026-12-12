import type {
  IconGlyph,
  IconObject,
  IllustrationObject,
  VectorDrawing,
} from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { fixedColourIssues } from './brand-check';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { getRoots } from './roots';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';
import { defaultMotion, readDrawing, readMotion } from './vectors';

const glyph = (name: string): IconGlyph => ({
  name,
  weight: 'regular',
  drawing: { viewBox: [0, 0, 256, 256], nodes: [{ tag: 'path', attrs: { d: 'M0 0 L256 256' } }] },
});

const drawing: VectorDrawing = {
  viewBox: [0, 0, 800, 600],
  nodes: [
    {
      tag: 'g',
      part: 'bulb',
      attrs: {},
      children: [
        { tag: 'circle', attrs: { cx: '400', cy: '270', r: '110', fill: 'role:primary' } },
      ],
    },
  ],
};

function courseWithDrawings() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const rect = { x: 10, y: 10, width: 96, height: 96 };
  const icon = course.addObject(slideId, layerId, {
    type: 'icon',
    name: 'Lightbulb',
    rect,
    glyph: glyph('lightbulb'),
    decorative: true,
  });
  const picture = course.addObject(slideId, layerId, {
    type: 'illustration',
    name: 'Idea',
    rect: { ...rect, width: 400, height: 300 },
    illustration: { id: 'placeholder-idea', placeholder: true, drawing },
    parts: [{ name: 'bulb', pivot: [400, 480], motion: null }],
    decorative: true,
  });
  const at = (objectId: string) => ({ slideId, layerId, objectId });
  return { doc, course, slideId, layerId, icon: at(icon), picture: at(picture) };
}

function exported<T>(doc: Parameters<typeof toCourseJson>[0], id: string): T {
  const object = toCourseJson(doc).slides[0]?.base.objects.find((o) => o.id === id);
  if (!object) throw new Error('missing');
  return object as T;
}

describe('icons', () => {
  it('take the primary colour role, which the export resolves', () => {
    const { doc, course, icon } = courseWithDrawings();
    expect(course.storedColour(icon)).toBe('role:primary');
    const json = exported<IconObject>(doc, icon.objectId);
    expect(json.colour).toBe(course.palette().primary);
    expect(json.glyph.name).toBe('lightbulb');
    expect(json.motion).toBeNull();
  });

  it('change icon, colour and motion, one undo step each', () => {
    const { doc, course, icon } = courseWithDrawings();
    const undo = createUndoManager(doc);
    course.setObjectFields(icon, { colour: 'role:accent-20' });
    undo.stopCapturing();
    course.setObjectFields(icon, { motion: defaultMotion('swap'), swapTo: glyph('lock-open') });
    const json = exported<IconObject>(doc, icon.objectId);
    expect(json.motion).toEqual({ preset: 'swap', durationMs: 600, delayMs: 0, loop: false });
    expect(json.swapTo?.name).toBe('lock-open');
    undo.undo();
    expect(exported<IconObject>(doc, icon.objectId).motion).toBeNull();
    expect(course.storedColour(icon)).toBe('role:accent-20');
  });

  it('refuse fields other objects have', () => {
    const { course, picture } = courseWithDrawings();
    expect(() => course.setObjectFields(picture, { colour: '#000000' })).toThrow(/no colour/);
  });

  it('with a fixed colour, are flagged once a client profile is applied', () => {
    const { doc, course, icon } = courseWithDrawings();
    course.setObjectFields(icon, { colour: '#123456' });
    getRoots(doc).settings.set('client', { id: 'p', name: 'Client', version: 1 });
    expect(fixedColourIssues(doc).map((issue) => issue.detail)).toContain('#123456');
  });
});

describe('illustrations', () => {
  it('export their drawing in the course colours, and their parts', () => {
    const { doc, course, picture } = courseWithDrawings();
    const json = exported<IllustrationObject>(doc, picture.objectId);
    expect(JSON.stringify(json)).not.toContain('role:');
    expect(JSON.stringify(json)).toContain(course.palette().primary);
    expect(json.parts).toEqual([{ name: 'bulb', pivot: [400, 480], motion: null }]);
    expect(json.illustration.placeholder).toBe(true);
  });

  it('never show the dashed frame our first placeholders were drawn with (Session 3)', () => {
    const { doc, course, layerId, slideId } = courseWithDrawings();
    const frame = {
      tag: 'rect' as const,
      attrs: {
        x: '8',
        y: '8',
        width: '784',
        height: '584',
        fill: 'none',
        'stroke-dasharray': '16 12',
      },
    };
    const add = (placeholder: boolean) =>
      course.addObject(slideId, layerId, {
        type: 'illustration',
        name: 'Framed',
        rect: { x: 0, y: 0, width: 400, height: 300 },
        illustration: {
          id: 'framed',
          placeholder,
          drawing: { ...drawing, nodes: [frame, ...drawing.nodes] },
        },
        parts: [],
        decorative: true,
      });
    const nodes = (id: string) => exported<IllustrationObject>(doc, id).illustration.drawing.nodes;
    expect(nodes(add(true)).map((node) => node.tag)).toEqual(['g']);
    // A finished drawing keeps a dashed shape of its own.
    expect(nodes(add(false)).map((node) => node.tag)).toEqual(['rect', 'g']);
  });

  it('set each part’s motion', () => {
    const { doc, course, picture } = courseWithDrawings();
    course.setPartMotion(picture, 'bulb', defaultMotion('pulse'));
    expect(exported<IllustrationObject>(doc, picture.objectId).parts[0]?.motion?.preset).toBe(
      'pulse',
    );
    expect(() => course.setPartMotion(picture, 'nose', null)).toThrow(/no part/);
  });

  it('as placeholders, make the pre-publish check warn; never block', () => {
    const { doc, picture } = courseWithDrawings();
    const issues = checkCourse(toCourseJson(doc)).filter(
      (issue) => issue.code === 'placeholderIllustration',
    );
    expect(issues).toEqual([{ severity: 'warning', code: 'placeholderIllustration', ...picture }]);
  });

  it('need alt text unless decorative, like pictures', () => {
    const { doc, course, icon, picture } = courseWithDrawings();
    course.setObjectFields(icon, { decorative: false });
    course.setObjectFields(picture, { decorative: false });
    const missing = checkCourse(toCourseJson(doc)).filter((i) => i.code === 'missingAltText');
    expect(missing.map((issue) => issue.objectId)).toEqual([icon.objectId, picture.objectId]);
  });

  it('survive duplicating the slide', () => {
    const { doc, course, slideId } = courseWithDrawings();
    course.duplicateSlide(slideId);
    const [first, second] = toCourseJson(doc).slides;
    const types = (slide: typeof first) => slide?.base.objects.map((o) => o.type);
    expect(types(second)).toEqual(types(first));
    expect(JSON.stringify(second?.base.objects[1])).toContain('placeholder-idea');
  });
});

describe('stored drawings', () => {
  it('keep only the allowed shapes and attributes', () => {
    const read = readDrawing({
      viewBox: [0, 0, 10, 10],
      nodes: [
        { tag: 'script', attrs: {} },
        { tag: 'image', attrs: { href: 'http://example.com/x.png' } },
        {
          tag: 'path',
          attrs: { d: 'M0 0', onclick: 'alert(1)', fill: 'url(#x)', stroke: '#FFFFFF' },
        },
        { tag: 'g', attrs: {}, part: 'arm', children: [{ tag: 'foreignObject', attrs: {} }] },
      ],
    });
    expect(read).toEqual({
      viewBox: [0, 0, 10, 10],
      nodes: [
        { tag: 'path', attrs: { d: 'M0 0', stroke: '#FFFFFF' } },
        { tag: 'g', attrs: {}, part: 'arm', children: [] },
      ],
    });
  });

  it('are refused without a usable viewBox', () => {
    expect(readDrawing({ viewBox: [0, 0, 0, 10], nodes: [] })).toBeNull();
    expect(readDrawing({ viewBox: 'nope', nodes: [] })).toBeNull();
    expect(readDrawing(null)).toBeNull();
  });

  it('keep sensible motions: draw-on and swap never repeat', () => {
    expect(readMotion({ preset: 'drawOn', durationMs: 900, delayMs: 100, loop: true })).toEqual({
      preset: 'drawOn',
      durationMs: 900,
      delayMs: 100,
      loop: false,
    });
    expect(readMotion({ preset: 'sway', durationMs: -5 })).toEqual(defaultMotion('sway'));
    expect(readMotion({ preset: 'explode' })).toBeNull();
  });

  it('leave an icon with a damaged glyph out of the export rather than break the course', () => {
    const { doc, course, icon } = courseWithDrawings();
    course.objectAt(icon).set('glyph', { name: 'x', drawing: 'broken' });
    expect(toCourseJson(doc).slides[0]?.base.objects.map((o) => o.type)).toEqual(['illustration']);
  });
});
