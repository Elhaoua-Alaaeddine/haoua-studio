import { describe, expect, it } from 'vitest';
import { type AudioRow, placeAudio } from './audio-import';
import { toCourseJson } from './export';
import {
  cutAt,
  joinWithNext,
  moveClipToLayer,
  nextPart,
  type Pause,
  proposedCuts,
  recordingParts,
  replaceCutRecording,
  snapMarks,
  splitClip,
} from './pauses';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Session 3 on 0.8.6 (ADR 0052): pauses, and cutting a recording. Synthetic scripts and pause
// lists; the real FFmpeg finds pauses in synthetic recordings in crates/media's tests.

const paragraph = (text: string) => [
  { type: 'paragraph' as const, content: [{ type: 'text' as const, text }] },
];

/** A slide with three parts of the script, and a click-to-reveal layer. */
function course() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide({ title: { en: 'Passwords', ar: 'كلمات المرور' } });
  for (const [en, ar] of [
    ['Use a long password.', 'استخدم كلمة مرور طويلة.'],
    ['Never share it with anyone at all.', 'لا تشاركها أبداً مع أي شخص.'],
    ['Change it.', 'غيّرها.'],
  ] as const) {
    course.addSegment(slideId, { text: { en: paragraph(en), ar: paragraph(ar) } });
  }
  const layerId = course.addLayer(slideId, 'Why');
  return { doc, course, slideId, layerId };
}

/** One English recording of the whole slide, 9 s long, placed as Import audio… does. */
function placed(c: ReturnType<typeof course>, pauses?: Pause[]) {
  const row: AudioRow = {
    path: 'C:\\A\\Slide 1 - ENG.wav',
    name: 'Slide 1 - ENG.wav',
    size: 1,
    modified: 1,
    slideId: c.slideId,
    layerId: null,
    language: 'en',
    label: '',
    order: 1,
    how: 'name',
    forScenarioVideo: false,
  };
  placeAudio(c.course, [
    { row, asset: 'slide1.m4a', name: row.name, durationMs: 9000, ...(pauses ? { pauses } : {}) },
  ]);
  const [clip] = c.course.clips(c.slideId);
  if (!clip) throw new Error('not placed');
  return clip;
}

describe('snapping marks to pauses', () => {
  it('moves each mark to the middle of the nearest pause within 1.5 s, in order, each pause once', () => {
    const pauses: Pause[] = [
      [0, 200],
      [2900, 3300],
      [3400, 3600],
      [7000, 7400],
      [8800, 9000],
    ];
    // The first mark finds 3100; the second has nothing within 1.5 s and stays.
    expect(snapMarks([3300, 5200], pauses, 9000)).toEqual({ marks: [3100, 5200], snapped: 1 });
    // Silence at the very start or end isn't a pause between parts.
    expect(snapMarks([400, 8900], pauses, 9000).snapped).toBe(0);
    // Two marks near one pause: only one takes it.
    expect(snapMarks([3000, 3200], pauses, 9000)).toEqual({ marks: [3100, 3500], snapped: 2 });
  });

  it('snaps the import’s marks, in each language, and counts them', () => {
    const c = course();
    // By length the parts start near 2.3 s and 7.3 s; the voice pauses at 2.6 s and 6.9 s.
    const clip = placed(c, [
      [2400, 2800],
      [6700, 7100],
    ]);
    expect(clip.marks).toEqual([2600, 6900]);
    const without = course();
    expect(placed(without).marks).not.toEqual([2600, 6900]);
  });
});

describe('cutting a recording', () => {
  it('offers the pauses where the script’s parts start, and snaps a cut at the playhead', () => {
    const c = course();
    const pauses: Pause[] = [
      [2400, 2800],
      [5000, 5100],
      [6700, 7100],
    ];
    const clip = placed(c, pauses);
    const segments = c.course.segments(c.slideId);
    expect(proposedCuts(clip, segments, pauses)).toEqual([2600, 6900]);
    expect(cutAt(clip, 2900, pauses)).toBe(2600);
    expect(cutAt(clip, 4000, pauses)).toBe(4000);
  });

  it('splits into parts of the same file, moves one to a layer, and joins them back, one undo each', () => {
    const c = course();
    const clip = placed(c, [
      [2400, 2800],
      [6700, 7100],
    ]);
    const undo = createUndoManager(c.doc, { captureTimeoutMs: 0 });
    const ids = splitClip(c.course, clip.id, [2600, 6900]);
    expect(ids).toHaveLength(3);
    const parts = recordingParts(c.course, c.course.clip(clip.id));
    expect(
      parts.map((part) => [part.fromMs, part.durationMs, part.startMs, part.codes.length]),
    ).toEqual([
      [0, 2600, 0, 1],
      [2600, 4300, 2600, 1],
      [6900, 2100, 6900, 1],
    ]);
    expect(parts.every((part) => part.asset === 'slide1.m4a')).toBe(true);
    // course.json plays each part from its own point.
    const json = toCourseJson(c.doc);
    const audio = json.slides.find((slide) => slide.id === c.slideId)?.base.audio ?? [];
    expect(audio.map((each) => each.fromMs)).toEqual([0, 2600, 6900]);

    // The second part to the reveal: with its script part, at the start of its timeline.
    const second = parts[1]?.id as string;
    moveClipToLayer(c.course, second, c.layerId);
    expect(c.course.clip(second)).toMatchObject({ layerId: c.layerId, startMs: 0 });
    const heard = c.course.segments(c.slideId).find((s) => s.code === parts[1]?.codes[0]);
    expect(heard?.layerId).toBe(c.layerId);
    // Not joined across layers.
    expect(nextPart(c.course, c.course.clip(clip.id))).toBeNull();
    undo.undo();
    expect(c.course.clip(second).layerId).not.toBe(c.layerId);

    expect(joinWithNext(c.course, clip.id)).toBe(true);
    expect(joinWithNext(c.course, clip.id)).toBe(true);
    const whole = c.course.clip(clip.id);
    expect(whole).toMatchObject({ durationMs: 9000, marks: [2600, 6900] });
    expect(whole.fromMs).toBeUndefined();
    expect(whole.part).toBeUndefined();
    expect(c.course.clips(c.slideId)).toHaveLength(1);
    undo.undo();
    expect(c.course.clips(c.slideId)).toHaveLength(2);
  });

  it('replacing a cut recording keeps the cuts at pauses and lists the parts to check', () => {
    const c = course();
    const clip = placed(c, [
      [2400, 2800],
      [6700, 7100],
    ]);
    splitClip(c.course, clip.id, [2600, 6900]);
    const [, second, third] = recordingParts(c.course, c.course.clip(clip.id));
    // A gap the author added before the third part.
    c.course.updateClip(third?.id as string, { startMs: 7500 });
    // A take 10% longer: the first cut finds a pause near 2.86 s, the second none near 7.59 s.
    const replaced = replaceCutRecording(
      c.course,
      second?.id as string,
      { asset: 'take2.m4a', name: 'Slide 1 - ENG take 2.wav', durationMs: 9900 },
      [[2800, 3000]],
    );
    expect(replaced).toEqual({ parts: 3, toCheck: [3], deltaMs: 900 });
    const parts = recordingParts(c.course, c.course.clip(clip.id));
    expect(parts.map((part) => [part.asset, part.fromMs, part.durationMs])).toEqual([
      ['take2.m4a', 0, 2900],
      ['take2.m4a', 2900, 4690],
      ['take2.m4a', 7590, 2310],
    ]);
    // The third part keeps its gap: it moved by how much longer the parts before it became.
    expect(parts[2]?.startMs).toBe(7500 + 300 + 390);
  });
});
