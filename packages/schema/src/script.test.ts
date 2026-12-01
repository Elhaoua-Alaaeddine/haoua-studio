import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { sequentialIds } from './ids';
import { migrateDoc, readSchemaVersion } from './migrations';
import { getRoots } from './roots';
import { nextSegmentCode } from './script';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

describe('script segments', () => {
  it('keeps each slide’s script in order, with codes from the slide’s position', () => {
    const { course } = newTestCourse();
    const first = course.addSlide();
    const second = course.addSlide();
    const a = course.addSegment(second, { text: { en: para('Hello'), ar: para('مرحبا') } });
    const b = course.addSegment(second, { kind: 'point' });
    const c = course.addSegment(first, {});
    const d = course.addSegment(second, {}, 0);

    expect(course.segmentIds(second)).toEqual([d, a, b]);
    expect(course.segmentIds(first)).toEqual([c]);
    expect(course.segments(second).map((s) => s.code)).toEqual(['S02_03', 'S02_01', 'S02_02']);
    expect(course.segments(first)[0]?.code).toBe('S01_01');
    const [, hello] = course.segments(second);
    expect(hello).toMatchObject({ kind: 'text', level: 0, paired: true });
    expect(hello?.text.ar).toEqual(para('مرحبا'));
  });

  it('never renumbers: a moved slide keeps its codes, and new ones follow them', () => {
    const { course } = newTestCourse();
    const first = course.addSlide();
    const second = course.addSlide();
    course.addSegment(second);
    course.moveSlide(second, 0);
    course.addSegment(second);
    course.addSegment(first);
    expect(course.segments(second).map((s) => s.code)).toEqual(['S02_01', 'S02_02']);
    // The first slide is now second, and S02 is another slide's: it takes a prefix of its own
    // (stage AD), so a recording named for one slide never lands on another.
    expect(course.segments(first)[0]?.code).toBe('S03_01');
  });

  // Stage AD (user, 1 Dec): once the recording list is exported, the studio names its files by
  // its codes, so they are fixed.
  it('fixes the codes a recording list named: no renaming, and pairing keeps them with their words', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const words = (en: string) => ({ en: para(en), ar: para(`${en} ع`) });
    course.addSegment(slide, { text: words('One.') });
    course.addSegment(slide, { text: words('Two.') });
    course.addSegment(slide, { text: words('Three.') });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.markListed(['S01_01', 'S01_02', 'S01_03']);
    // Haoua's record, not an edit: undo doesn't take it back.
    undo.undo();
    expect(course.segments(slide).every((segment) => segment.listed)).toBe(true);
    const [first] = course.segments(slide);
    expect(() => course.setSegmentCode(first?.id as string, 'Intro_01')).toThrow(
      /recording list sent to the studio/,
    );
    // Paired again with a new first part and the third part's words changed: the second keeps
    // S01_02, wherever it now is; the changed one and the new one get new codes.
    course.replaceSegments(slide, [
      { code: 'S01_01', text: words('Zero.') },
      { code: 'S01_02', text: words('One.') },
      { code: 'S01_03', text: words('Two.') },
      { text: words('Three, longer.') },
    ]);
    expect(
      course.segments(slide).map((segment) => [segment.code, segment.text.en, segment.listed]),
    ).toEqual([
      ['S01_04', para('Zero.'), false],
      ['S01_01', para('One.'), true],
      ['S01_02', para('Two.'), true],
      ['S01_05', para('Three, longer.'), false],
    ]);
    // S01_03's words are gone, and the studio may have its file: no other words take it.
    expect(course.retiredCodes()).toEqual(['S01_03']);
    expect(() => course.addSegment(slide, { code: 'S01_03' })).toThrow(/S01_03/);
  });

  it('refuses a code that is taken or unsafe in a file name', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide();
    const one = course.addSegment(slide);
    const two = course.addSegment(slide);
    expect(() => course.setSegmentCode(two, 'S01_01')).toThrow(/already uses the code S01_01/);
    expect(() => course.setSegmentCode(two, 'S01 02')).toThrow(/letters, digits/);
    course.setSegmentCode(two, 'Intro_02');
    course.setSegmentCode(one, 'S01_01');
    expect(course.segments(slide).map((s) => s.code)).toEqual(['S01_01', 'Intro_02']);
  });

  it('moves, edits and deletes segments, and deleting a slide deletes its script', () => {
    const { course } = newTestCourse();
    const slide = course.addSlide();
    const [a, b, c] = [
      course.addSegment(slide),
      course.addSegment(slide),
      course.addSegment(slide),
    ];
    course.moveSegment(a, 2);
    expect(course.segmentIds(slide)).toEqual([b, c, a]);
    course.setSegmentText(b, 'en', para('Edited'));
    course.setSegmentFields(b, { kind: 'point', level: 1, paired: false });
    expect(course.segments(slide)[0]).toMatchObject({
      kind: 'point',
      level: 1,
      paired: false,
      text: { en: para('Edited'), ar: [] },
    });
    course.removeSegment(c);
    expect(course.segmentIds(slide)).toEqual([b, a]);
    course.removeSlide(slide);
    expect(course.roots.segments.size).toBe(0);
    expect(course.roots.segmentOrder.length).toBe(0);
  });

  it('replaces a slide’s script in one step, keeping segments whose code stays', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    const whole = course.addSegment(slide, { paired: false, text: { en: para('One. Two.') } });
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const ids = course.replaceSegments(slide, [
      { code: 'S01_01', text: { en: para('One.'), ar: para('واحد.') } },
      { kind: 'point', text: { en: para('Two.'), ar: para('اثنان.') } },
    ]);
    expect(ids[0]).toBe(whole);
    expect(course.segments(slide).map((s) => [s.code, s.kind, s.paired])).toEqual([
      ['S01_01', 'text', true],
      ['S01_02', 'point', true],
    ]);
    undo.undo();
    expect(course.segments(slide).map((s) => [s.code, s.paired])).toEqual([['S01_01', false]]);
  });

  it('converges when two devices edit the same slide’s script before syncing', () => {
    const { doc, course } = newTestCourse();
    const slide = course.addSlide();
    course.addSegment(slide, { text: { en: para('Shared') } });
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const there = new CourseDoc(other, { newId: sequentialIds('b') });
    course.addSegment(slide, { code: 'Here' });
    there.addSegment(slide, { code: 'There' });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    expect(course.segments(slide).map((s) => s.code)).toEqual(
      there.segments(slide).map((s) => s.code),
    );
    expect(course.segmentIds(slide)).toHaveLength(3);
  });

  it('schema 3 marks courses that may have scripts; older courses migrate without changes', () => {
    const { doc } = newTestCourse();
    getRoots(doc).meta.set('schemaVersion', 2);
    expect(migrateDoc(doc).applied).toEqual([
      'Slides can have a script',
      'Courses can have company details and a client profile',
      'Layers have timelines, cue points and animations',
      'Icons and illustrations',
      'Slides can have voiceovers and captions',
      'Courses can have a background behind every slide',
      'Objects have motion paths and more effects; slides have transitions',
      'Slides can have scrolling panels',
      'Triggers can test object states, and need any or all of their conditions',
      'Courses can have music, a seekbar setting and an expiry date',
      'Multiple response, graded slides, several result slides and quiz review',
      'Slides can resume or reset when revisited, hide buttons and stay out of the menu',
      'Slides can hold videos with captions, and objects can have an emphasis',
      'Courses can be set to one language, and sound that went in unconverted is marked',
      'Slides can be marked as scenarios, whose choices Detailed reporting sends',
      'Objects can be grouped, and shown, hidden and animated as one; tables; question banks',
    ]);
    expect(readSchemaVersion(doc)).toBe(18);
  });

  it('numbers codes from the highest under the prefix, skipping any in use', () => {
    expect(nextSegmentCode('S04', [])).toBe('S04_01');
    expect(nextSegmentCode('S04', ['S04_01', 'S04_07', 'S05_09'])).toBe('S04_08');
    expect(nextSegmentCode('Intro', ['Intro_99'])).toBe('Intro_100');
  });
});
