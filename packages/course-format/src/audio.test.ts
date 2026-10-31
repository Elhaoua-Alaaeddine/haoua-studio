import { describe, expect, it } from 'vitest';
import { CAPTION_ROW_CHARS, captionLines, clipCaptions, shareByLength } from './audio';
import { resolveObjectTiming, resolveSlideTiming, segmentAt, segmentStartMs } from './timing';
import type { CourseObject, Layer, Slide } from './types';

describe('captions', () => {
  it('fill rows of about 42 characters, two to a caption, ending at a sentence', () => {
    const text =
      'Phishing emails pretend to come from someone you trust. They ask you to click a link, open a file or share a password quickly.';
    const captions = captionLines(text);
    for (const rows of captions) {
      expect(rows.length).toBeLessThanOrEqual(2);
      for (const row of rows) expect(row.length).toBeLessThanOrEqual(CAPTION_ROW_CHARS);
    }
    expect(captions[0]?.join(' ')).toBe('Phishing emails pretend to come from someone you trust.');
    expect(captions.flat().join(' ')).toBe(text);
  });

  it('end at an Arabic question mark too', () => {
    expect(captionLines('هل هذا البريد آمن؟ تحقّق من المرسل.')).toEqual([
      ['هل هذا البريد آمن؟'],
      ['تحقّق من المرسل.'],
    ]);
  });

  it('give a very long word a row of its own', () => {
    const long = 'x'.repeat(60);
    expect(captionLines(`a ${long} b`)).toEqual([['a', long], ['b']]);
  });

  it('share their segment’s time by length', () => {
    expect(shareByLength([1, 1, 2], 4000)).toEqual([0, 1000, 2000]);
    const captions = clipCaptions(
      [
        { code: 'S01_01', atMs: 0, text: 'One.' },
        { code: 'S01_02', atMs: 1000, text: 'Two. Three.' },
      ],
      3000,
    );
    expect(captions).toEqual([
      { atMs: 0, endMs: 1000, lines: ['One.'] },
      // "Two." is 4 characters to "Three."'s 6: 800 ms and 1200 ms.
      { atMs: 1000, endMs: 1800, lines: ['Two.'] },
      { atMs: 1800, endMs: 3000, lines: ['Three.'] },
    ]);
  });
});

function layer(objects: CourseObject[]): Layer {
  return {
    id: 'base',
    name: '',
    objects,
    triggers: [],
    audio: [
      {
        id: 'clipEn',
        name: 'S01_01-02_en.mp3',
        language: 'en',
        asset: 'a.mp3',
        startMs: 500,
        durationMs: 4000,
        segments: [
          { code: 'S01_01', atMs: 0 },
          { code: 'S01_02', atMs: 2000 },
        ],
        captions: [],
      },
      {
        id: 'clipAr',
        name: 'S01_01-02_ar.mp3',
        language: 'ar',
        asset: 'b.mp3',
        startMs: 500,
        durationMs: 7000,
        segments: [
          { code: 'S01_01', atMs: 0 },
          { code: 'S01_02', atMs: 3500 },
        ],
        captions: [],
      },
    ],
  };
}

const box = (extra: Partial<CourseObject> = {}): CourseObject =>
  ({
    id: 'box',
    name: 'Points',
    type: 'text',
    geometry: { base: { x: 0, y: 0, width: 10, height: 10, rotation: 0 } },
    altText: { en: '', ar: '' },
    decorative: false,
    tabOrder: null,
    timeline: { startMs: 100, endMs: 1100 },
    animations: [],
    hiddenAtStart: false,
    content: { en: [], ar: [] },
    textDirection: {},
    style: {} as never,
    ...extra,
  }) as CourseObject;

describe('timing tied to recordings', () => {
  it('finds when a segment is heard, in each language', () => {
    expect(segmentStartMs(layer([]), 'S01_02', 'en')).toBe(2500);
    expect(segmentStartMs(layer([]), 'S01_02', 'ar')).toBe(4000);
    expect(segmentStartMs(layer([]), 'S09_01', 'ar')).toBeNull();
    expect(segmentAt(layer([]), 3000, 'en')).toBe('S01_02');
    expect(segmentAt(layer([]), 3000, 'ar')).toBe('S01_01');
    expect(segmentAt(layer([]), 100, 'ar')).toBeNull();
  });

  it('starts an object with its segment, keeping its length; the Arabic follows the Arabic', () => {
    const object = box({ startsWith: { segment: 'S01_02', offsetMs: 250 } });
    expect(resolveObjectTiming(object, layer([object]), 'en').timeline).toEqual({
      startMs: 2750,
      endMs: 3750,
    });
    expect(resolveObjectTiming(object, layer([object]), 'ar').timeline).toEqual({
      startMs: 4250,
      endMs: 5250,
    });
  });

  it('keeps the timeline’s time where a language has no recording', () => {
    const object = box({ startsWith: { segment: 'S09_01', offsetMs: 0 } });
    expect(resolveObjectTiming(object, layer([object]), 'en').timeline).toEqual(object.timeline);
  });

  it('delays each point until its segment is heard', () => {
    const object = box({
      startsWith: { segment: 'S01_01', offsetMs: 0 },
      animations: [
        {
          kind: 'entrance',
          effect: 'float',
          direction: 'bottom',
          durationMs: 500,
          byParagraph: {
            stepMs: 700,
            bySegment: true,
            segments: { en: ['S01_01', null, 'S01_02'], ar: ['S01_01', null, 'S01_02'] },
          },
        },
      ],
    });
    const en = resolveObjectTiming(object, layer([object]), 'en').animations[0]?.byParagraph;
    const ar = resolveObjectTiming(object, layer([object]), 'ar').animations[0]?.byParagraph;
    expect(en?.delaysMs).toEqual([0, 700, 2000]);
    expect(ar?.delaysMs).toEqual([0, 700, 3500]);
  });

  it('lengthens a slide for its longest recording in each language', () => {
    const slide = {
      id: 's',
      kind: 'content',
      title: { en: '', ar: '' },
      durationMs: 5000,
      base: layer([]),
      layers: [],
    } as Slide;
    expect(resolveSlideTiming(slide, 'en').durationMs).toBe(5000);
    expect(resolveSlideTiming(slide, 'ar').durationMs).toBe(7500);
  });
});
