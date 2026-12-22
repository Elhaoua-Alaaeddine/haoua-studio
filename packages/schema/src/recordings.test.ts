import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { partSegments } from './clips';
import { toCourseJson } from './export';
import { addLanguage } from './language-buttons';
import {
  matchRecordings,
  placeRecordings,
  segmentsWithoutAudio,
  timeTextToRecordings,
} from './recording-import';
import {
  courseNaming,
  RECORDING_NAMING,
  readRecordingName,
  recordingCodes,
  recordingFileName,
  recordingListTable,
} from './recordings';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

const paragraph = (text: string): RichText => [
  { type: 'paragraph', content: [{ type: 'text', text }] },
];

function courseWithScript() {
  const { doc, course } = newTestCourse();
  const first = course.addSlide({ title: { en: 'Welcome' } });
  const slideId = course.addSlide({ title: { en: 'Phishing', ar: 'التصيّد' } });
  const texts = [
    ['Phishing emails pretend to be someone you trust.', 'رسائل التصيّد تنتحل صفة جهة تثق بها.'],
    ['Check the sender.', 'تحقّق من المرسل.'],
    ['Never share your password.', 'لا تشارك كلمة المرور أبدًا.'],
  ] as const;
  for (const [en, ar] of texts) {
    course.addSegment(slideId, { kind: 'point', text: { en: paragraph(en), ar: paragraph(ar) } });
  }
  return { doc, course, first, slideId, codes: course.segments(slideId).map((s) => s.code) };
}

describe('recording names', () => {
  it('read ours: one segment, a range and a whole slide, in either language', () => {
    expect(readRecordingName('S04_03_en.mp3')).toEqual({
      slide: 'S04',
      from: 3,
      to: 3,
      language: 'en',
    });
    expect(readRecordingName('S04_02-03_AR.MP3')).toEqual({
      slide: 'S04',
      from: 2,
      to: 3,
      language: 'ar',
    });
    expect(readRecordingName('s04_ar.m4a')).toEqual({
      slide: 'S04',
      from: null,
      to: null,
      language: 'ar',
    });
    expect(readRecordingName('S04_03_en.wav')?.from).toBe(3);
  });

  it('ignore anything else', () => {
    for (const name of ['S04_03_fr.mp3', 'S04_03_en.txt', 'notes.mp3', 'S04_03-02_en.mp3']) {
      expect(readRecordingName(name), name).toBeNull();
    }
  });

  it('take the studio’s own naming from the settings, without code', () => {
    const studio = {
      ...RECORDING_NAMING,
      languages: { en: ['en', 'English'], ar: ['ar', 'Arabic'] },
      patterns: [...RECORDING_NAMING.patterns, 'Slide {slideNumber} - Line {n} ({lang})'],
    };
    expect(readRecordingName('Slide 4 - Line 3 (Arabic).wav', studio)).toEqual({
      slide: 'S04',
      from: 3,
      to: 3,
      language: 'ar',
    });
    expect(readRecordingName('Slide 4 - Line 3 (Arabic).wav')).toBeNull();
  });

  it('name the files the recording list asks for', () => {
    expect(recordingFileName('S04_03', 'en')).toBe('S04_03_en.mp3');
    expect(recordingFileName('S04_03', 'ar')).toBe('S04_03_ar.mp3');
  });

  it('cover a range only when every segment in it exists', () => {
    const { course, slideId, codes } = courseWithScript();
    const segments = course.segments(slideId);
    const prefix = codes[0]?.split('_')[0] ?? '';
    expect(recordingCodes({ slide: prefix, from: 1, to: 2, language: 'en' }, segments)).toEqual(
      codes.slice(0, 2),
    );
    expect(
      recordingCodes({ slide: prefix, from: null, to: null, language: 'en' }, segments),
    ).toEqual(codes);
    expect(recordingCodes({ slide: prefix, from: 2, to: 9, language: 'en' }, segments)).toEqual([]);
  });
});

describe('the recording list', () => {
  it('has a row per segment with both texts and both file names', () => {
    const { course, slideId, codes } = courseWithScript();
    const table = recordingListTable(
      [{ number: 2, title: 'Phishing', segments: course.segments(slideId) }],
      {
        sheet: 'Recordings',
        code: 'Code',
        slide: 'Slide',
        text: { en: 'English', ar: 'Arabic' },
        file: { en: 'English file', ar: 'Arabic file' },
      },
    );
    expect(table.columns.map((column) => column.header)).toEqual([
      'Code',
      'Slide',
      'English',
      'Arabic',
      'English file',
      'Arabic file',
    ]);
    expect(table.columns[3]?.rightToLeft).toBe(true);
    expect(table.rows).toHaveLength(3);
    expect(table.rows[1]?.map((cell) => cell[0]?.text)).toEqual([
      codes[1],
      '2. Phishing',
      'Check the sender.',
      'تحقّق من المرسل.',
      `${codes[1]}_en.mp3`,
      `${codes[1]}_ar.mp3`,
    ]);
  });

  it('shows each slide’s heading in the script, so the studio finds the row (stage AD)', () => {
    const { course, slideId } = courseWithScript();
    const table = recordingListTable(
      [{ number: 2, title: 'Phishing', segments: course.segments(slideId), heading: 'Slide 7' }],
      {
        sheet: 'Recordings',
        code: 'Code',
        slide: 'Slide',
        heading: 'In the script',
        text: { en: 'English', ar: 'Arabic' },
        file: { en: 'English file', ar: 'Arabic file' },
      },
    );
    expect(table.columns.map((column) => column.header).slice(0, 3)).toEqual([
      'Code',
      'Slide',
      'In the script',
    ]);
    expect(table.rows[0]?.[2]?.[0]?.text).toBe('Slide 7');
  });

  it('asks for no recording of a segment that has no text in a language (stage AC)', () => {
    const { course, slideId } = courseWithScript();
    course.addSegment(slideId, { kind: 'text', text: { en: paragraph('Only English.'), ar: [] } });
    const table = recordingListTable(
      [{ number: 2, title: 'Phishing', segments: course.segments(slideId) }],
      {
        sheet: 'Recordings',
        code: 'Code',
        slide: 'Slide',
        text: { en: 'English', ar: 'Arabic' },
        file: { en: 'English file', ar: 'Arabic file' },
        noText: { en: 'No English text yet', ar: 'No Arabic text yet' },
      },
    );
    const last = table.rows.at(-1)?.map((cell) => cell[0]?.text);
    expect(last?.slice(4)).toEqual([expect.stringMatching(/_en\.mp3$/), 'No Arabic text yet']);
  });
});

describe('importing recordings', () => {
  function imported() {
    const setup = courseWithScript();
    const [one, two, three] = setup.codes;
    const files = [
      { path: `C:\\rec\\${one}_en.mp3`, name: `${one}_en.mp3` },
      {
        path: `C:\\rec\\${two?.replace(/_(\d+)$/, '_$1-03')}_en.mp3`,
        name: `${two?.split('_')[0]}_02-03_en.mp3`,
      },
      { path: 'C:\\rec\\S01_ar.mp3', name: `${setup.codes[0]?.split('_')[0]}_ar.mp3` },
      { path: 'C:\\rec\\intro music.mp3', name: 'intro music.mp3' },
      { path: 'C:\\rec\\S77_01_en.mp3', name: 'S77_01_en.mp3' },
      { path: `C:\\rec\\${three}_en.mp3`, name: `${three}_en.mp3` },
    ];
    return { ...setup, files, match: matchRecordings(setup.course, files) };
  }

  it('matches files to segments, and lists what didn’t match and why', () => {
    const { match, slideId, codes } = imported();
    expect(match.matched.map((m) => [m.name, m.language, m.codes])).toEqual([
      [`${codes[0]}_en.mp3`, 'en', [codes[0]]],
      [`${codes[1]?.split('_')[0]}_02-03_en.mp3`, 'en', [codes[1], codes[2]]],
      [`${codes[0]?.split('_')[0]}_ar.mp3`, 'ar', codes],
    ]);
    expect(match.matched.every((m) => m.slideId === slideId)).toBe(true);
    expect(match.unmatched.map((u) => [u.name, u.reason])).toEqual([
      ['intro music.mp3', 'name'],
      [`${codes[2]}_en.mp3`, 'twice'],
      ['S77_01_en.mp3', 'segments'],
    ]);
  });

  it('places clips one after another in script order, and times the text to them', () => {
    const { doc, course, match, slideId, codes } = imported();
    const durations: Record<string, number> = { en: 2000, ar: 9000 };
    placeRecordings(
      course,
      match.matched.map((m, i) => ({
        ...m,
        asset: `clip${i}.mp3`,
        durationMs: m.codes.length > 1 && m.language === 'en' ? 3000 : (durations[m.language] ?? 0),
      })),
    );
    const clips = course.clips(slideId);
    expect(clips.map((clip) => [clip.language, clip.startMs, clip.durationMs])).toEqual([
      ['en', 0, 2000],
      ['ar', 0, 9000],
      ['en', 2000, 3000],
    ]);
    expect(segmentsWithoutAudio(course).filter((gap) => gap.slideId === slideId)).toEqual([]);

    // A box built point by point from the script, with Put on slide.
    const layerId = course.baseLayerId(slideId);
    const box = course.addObject(slideId, layerId, {
      type: 'text',
      name: 'Points',
      rect: { x: 0, y: 0, width: 500, height: 200 },
      content: {
        en: [{ type: 'bulletList', items: course.segments(slideId).map((s) => s.text.en) }],
        ar: [{ type: 'bulletList', items: course.segments(slideId).map((s) => s.text.ar) }],
      },
    });
    expect(timeTextToRecordings(course, slideId)).toEqual([box]);
    course.registerAsset({
      key: 'clip0.mp3',
      sha256: 'x',
      ext: 'mp3',
      mime: 'audio/mpeg',
      bytes: 1,
      name: 'S02_01_en.mp3',
    });
    const json = toCourseJson(doc);
    const slide = json.slides.find((s) => s.id === slideId);
    const object = slide?.base.objects.find((o) => o.id === box);
    expect(object?.startsWith).toEqual({ segment: codes[0], offsetMs: 0 });
    expect(object?.animations[0]?.byParagraph?.segments).toEqual({ en: codes, ar: codes });
    expect(slide?.base.audio?.map((clip) => clip.segments.map((s) => s.code))).toEqual([
      [codes[0]],
      codes,
      [codes[1], codes[2]],
    ]);
    // Captions in each clip's language; the clips' files go into the package.
    expect(slide?.base.audio?.[1]?.captions[0]?.lines.join(' ')).toContain('رسائل التصيّد');
    expect(json.assets.map((asset) => asset.key)).toEqual(['clip0.mp3']);
  });

  it('matches a box made from a segment of several paragraphs, then a point added to it', () => {
    const { course, slideId } = courseWithScript();
    const heading: RichText = [
      ...paragraph('Strong passwords'),
      ...paragraph('Use twelve characters.'),
    ];
    const code = course.addSegment(slideId, { kind: 'text', text: { en: heading, ar: heading } });
    const point = course.segments(slideId)[1];
    const segments = course.segments(slideId);
    const first = segments.find((segment) => segment.id === code)?.code;
    expect(
      partSegments(
        [...heading, { type: 'bulletList', items: [point?.text.en ?? []] }],
        segments,
        'en',
      ),
    ).toEqual([first, first, point?.code]);
  });

  it('a later import of the same segments replaces their recording', () => {
    const { course, slideId, codes } = imported();
    const first = codes[0] ?? '';
    const place = (asset: string) =>
      placeRecordings(course, [
        {
          path: 'x',
          name: `${first}_en.mp3`,
          slideId,
          language: 'en',
          codes: [first],
          asset,
          durationMs: 1000,
        },
      ]);
    place('old.mp3');
    place('new.mp3');
    expect(course.clips(slideId).map((clip) => clip.asset)).toEqual(['new.mp3']);
  });

  it('undoes a recording taken off the slide', () => {
    const { doc, course, slideId, codes } = imported();
    const undo = createUndoManager(doc);
    placeRecordings(course, [
      {
        path: 'x',
        name: 'n',
        slideId,
        language: 'en',
        codes: [codes[0] ?? ''],
        asset: 'a',
        durationMs: 1,
      },
    ]);
    undo.stopCapturing();
    course.removeClip(course.clips(slideId)[0]?.id ?? '');
    expect(course.clips(slideId)).toHaveLength(0);
    undo.undo();
    expect(course.clips(slideId)).toHaveLength(1);
  });

  it('plays a layer’s segments on that layer’s timeline, from its start', () => {
    const { doc, course, slideId, codes } = imported();
    const [one, two, three] = codes as [string, string, string];
    const reveal = course.addLayer(slideId, 'Why it matters');
    const segment = (code: string) =>
      course.segments(slideId).find((s) => s.code === code)?.id ?? '';
    course.setSegmentLayer(segment(two), reveal);
    course.setSegmentLayer(segment(three), reveal);
    const recording = (codes: string[], durationMs: number) => ({
      path: 'x',
      name: `${codes.join('-')}.mp3`,
      slideId,
      language: 'en' as const,
      codes,
      asset: `${codes[0]}.mp3`,
      durationMs,
    });
    placeRecordings(course, [
      recording([one], 2000),
      recording([two], 1500),
      recording([three], 1000),
    ]);
    const clips = course.clips(slideId).map((clip) => [clip.codes[0], clip.layerId, clip.startMs]);
    const base = course.baseLayerId(slideId);
    expect(clips).toEqual([
      [one, base, 0],
      [two, reveal, 0],
      [three, reveal, 1500],
    ]);
    const json = toCourseJson(doc).slides.find((s) => s.id === slideId);
    expect(json?.layers[0]?.audio?.map((clip) => clip.segments[0]?.code)).toEqual([two, three]);

    // Back on the slide: its recording follows, after what the base layer already has.
    course.setSegmentLayer(segment(three), null);
    expect(course.clips(slideId).find((clip) => clip.codes[0] === three)).toMatchObject({
      layerId: base,
      startMs: 2000,
    });
    // Deleting the layer brings the rest back to the slide too.
    course.removeLayer(slideId, reveal);
    expect(course.segments(slideId).every((s) => s.layerId === null)).toBe(true);
    expect(course.clips(slideId).every((clip) => clip.layerId === base)).toBe(true);
  });

  it('keeps a recording on its segment when the segment’s code changes', () => {
    const { course, slideId, codes } = imported();
    const first = codes[0] ?? '';
    placeRecordings(course, [
      { path: 'x', name: 'n', slideId, language: 'en', codes: [first], asset: 'a', durationMs: 1 },
    ]);
    const id = course.segments(slideId)[0]?.id ?? '';
    course.setSegmentCode(id, 'S02_INTRO');
    expect(course.clips(slideId)[0]?.codes).toEqual(['S02_INTRO']);
  });

  it('removes a slide’s recordings with the slide', () => {
    const { course, slideId, codes } = imported();
    placeRecordings(course, [
      {
        path: 'x',
        name: 'n',
        slideId,
        language: 'en',
        codes: [codes[0] ?? ''],
        asset: 'a',
        durationMs: 1,
      },
    ]);
    course.removeSlide(slideId);
    expect(course.clips(slideId)).toEqual([]);
  });
});

describe('recordings in added languages (ADR 0053)', () => {
  const naming = courseNaming([
    { id: 'ur', fileWord: 'URD' },
    { id: 'zh-hans', fileWord: 'CHI' },
  ]);

  it('reads a name with an added language’s code or file word, and English and Arabic as before', () => {
    expect(readRecordingName('S04_03_ur.mp3', naming)?.language).toBe('ur');
    expect(readRecordingName('S04_02-03_URD.wav', naming)).toEqual({
      slide: 'S04',
      from: 2,
      to: 3,
      language: 'ur',
    });
    expect(readRecordingName('S04_03_zh-hans.mp3', naming)?.language).toBe('zh-hans');
    expect(readRecordingName('S04_03_en.mp3', naming)?.language).toBe('en');
    expect(readRecordingName('S04_03_AR.mp3', naming)?.language).toBe('ar');
    // Without the course's languages, an Urdu name isn't one Haoua knows.
    expect(readRecordingName('S04_03_ur.mp3')).toBeNull();
    expect(courseNaming([])).toBe(RECORDING_NAMING);
  });

  it('lists an added language’s words and file names after English’s and Arabic’s', () => {
    const { course, slideId, codes } = courseWithScript();
    const [first] = course.segments(slideId);
    if (!first) throw new Error('no segment');
    course.setSegmentText(first.id, 'ur', paragraph('بھیجنے والے کو چیک کریں۔'));
    const table = recordingListTable(
      [{ number: 2, title: 'Phishing', segments: course.segments(slideId) }],
      {
        sheet: 'Recordings',
        code: 'Code',
        slide: 'Slide',
        text: { en: 'English', ar: 'Arabic' },
        file: { en: 'English file', ar: 'Arabic file' },
        others: [
          { id: 'ur', text: 'Urdu', file: 'Urdu file', noText: 'No Urdu', rightToLeft: true },
        ],
      },
      naming,
    );
    expect(table.columns.map((column) => column.header)).toEqual([
      'Code',
      'Slide',
      'English',
      'Arabic',
      'Urdu',
      'English file',
      'Arabic file',
      'Urdu file',
    ]);
    expect(table.columns[4]?.rightToLeft).toBe(true);
    const texts = (row: number) => table.rows[row]?.map((cell) => cell[0]?.text);
    expect(texts(0)?.slice(4)).toEqual([
      'بھیجنے والے کو چیک کریں۔',
      `${codes[0]}_en.mp3`,
      `${codes[0]}_ar.mp3`,
      `${codes[0]}_ur.mp3`,
    ]);
    expect(texts(1)?.slice(4)).toEqual(['', `${codes[1]}_en.mp3`, `${codes[1]}_ar.mp3`, 'No Urdu']);
  });

  it('a course without added languages lists exactly as before', () => {
    const { course, slideId } = courseWithScript();
    const labels = {
      sheet: 'Recordings',
      code: 'Code',
      slide: 'Slide',
      text: { en: 'English', ar: 'Arabic' },
      file: { en: 'English file', ar: 'Arabic file' },
    };
    const slides = [{ number: 2, title: 'Phishing', segments: course.segments(slideId) }];
    expect(recordingListTable(slides, { ...labels, others: [] }, courseNaming([]))).toEqual(
      recordingListTable(slides, labels),
    );
  });

  it('counts an added language’s missing recordings where its words are', () => {
    const { course, slideId } = courseWithScript();
    addLanguage(course, {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
    });
    const [first] = course.segments(slideId);
    if (!first) throw new Error('no segment');
    course.setSegmentText(first.id, 'ur', paragraph('بھیجنے والے کو چیک کریں۔'));
    const missing = segmentsWithoutAudio(course).filter((gap) => gap.language === 'ur');
    expect(missing.map((gap) => gap.code)).toEqual([first.code]);
  });
});
