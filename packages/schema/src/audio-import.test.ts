import { describe, expect, it } from 'vitest';
import {
  type AudioFile,
  oneLanguageSlides,
  placeAudio,
  planAudioImport,
  readAudioName,
  rememberAudio,
  replaceClipAudio,
  spreadParts,
} from './audio-import';
import { toCourseJson } from './export';
import { addLanguage } from './language-buttons';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordDocument, WordParagraph } from './script-import/word';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Stage AF (ADR 0046): importing the audio we already have, named loosely by slide and
// language. Synthetic names and scripts only.

const p = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text }] });

function course() {
  const { doc, course } = newTestCourse();
  const rows: WordBlock[][][] = [];
  const slides: Array<[string, string, string[], string[]]> = [
    ['Slide 1: Welcome', 'الشريحة 1: مرحباً', ['Welcome to the course.'], ['مرحباً بك في الدورة.']],
    [
      'Slide 2: Passwords',
      'الشريحة 2: كلمات المرور',
      ['Use a long password.', 'Never share it.', 'Change it if in doubt.'],
      ['استخدم كلمة مرور طويلة.', 'لا تشاركها أبداً.', 'غيّرها عند الشك.'],
    ],
    [
      'Slide 3: Interactive Scenario',
      'الشريحة 3 : سيناريو تفاعلي',
      ['Sam finds a USB stick.'],
      ['يجد سامي ذاكرة USB.'],
    ],
    ['Q1', 'س 1', ['Safe?', 'A. Yes', 'B. No', 'Correct answer: B'], ['آمن؟', 'أ- نعم', 'ب- لا']],
  ];
  for (const [en, ar, left, right] of slides) {
    rows.push([[p(en)], [p(ar)]], [left.map(p), right.map(p)]);
  }
  const document: WordDocument = { blocks: [{ type: 'table', rows }] };
  const ids = applyScriptPlan(course, planScriptImport(document));
  return { doc, course, ids };
}

const file = (name: string, size = 1000, modified = 1): AudioFile => ({
  path: `C:\\Audio\\${name}`,
  name,
  size,
  modified,
});

describe('reading a file’s name', () => {
  it('finds the slide, the language and a label, whatever the spacing, hyphens or capitals', () => {
    expect(readAudioName('slide 7 eng.wav')).toEqual({
      slide: { kind: 'slide', number: 7 },
      language: 'en',
      label: '',
      order: null,
      version: null,
    });
    expect(readAudioName('Slide12-ARB-Host.mp3')).toMatchObject({
      slide: { kind: 'slide', number: 12 },
      language: 'ar',
      label: 'host',
    });
    expect(readAudioName('SLIDE3 -  English - voice 2.m4a')).toMatchObject({
      slide: { kind: 'slide', number: 3 },
      language: 'en',
      label: 'voice 2',
      order: 2,
    });
    expect(readAudioName('Intro Slide_AR.wav')).toMatchObject({
      slide: { kind: 'intro' },
      language: 'ar',
    });
    expect(readAudioName('intro - en.wav')).toMatchObject({
      slide: { kind: 'intro' },
      language: 'en',
    });
    expect(readAudioName('Question 3 Arabic.wav')).toMatchObject({
      slide: { kind: 'question', number: 3 },
      language: 'ar',
    });
    expect(readAudioName('q4 - eng.wav')).toMatchObject({ slide: { kind: 'question', number: 4 } });
    expect(readAudioName('الشريحة ٥ - عربي - الراوي.wav')).toMatchObject({
      slide: { kind: 'slide', number: 5 },
      language: 'ar',
      label: 'الراوي',
    });
    // Nothing to go on, or both languages: left for the author.
    expect(readAudioName('notes.wav')).toMatchObject({
      slide: null,
      language: null,
      label: 'notes',
    });
    expect(readAudioName('slide 2 eng ar.wav').language).toBeNull();
  });

  it('reads "Slide Intro" as the intro, like "Intro Slide", also written together', () => {
    for (const name of ['Slide Intro - ENG.wav', 'Slide_Intro_ARB.wav', 'SlideIntro-ENG.wav']) {
      expect(readAudioName(name)).toMatchObject({ slide: { kind: 'intro' }, label: '' });
    }
    expect(readAudioName('Slide Intro - ENG - part 2.wav')).toMatchObject({
      slide: { kind: 'intro' },
      label: 'part 2',
      order: 2,
    });
  });
});

describe('the review table', () => {
  it('matches files to the script’s own slide numbers, orders them, flags and marks', () => {
    const { course: doc, ids } = course();
    const rows = planAudioImport(doc, [
      file('Slide 2 - ENG - voice 2.wav'),
      file('Slide 2 - ENG - voice 1.wav'),
      file('slide2-arb.wav'),
      file('Slide 1 - ENG.wav'),
      file('slide 3 eng.wav'),
      file('Q1 - eng.wav'),
      file('notes.wav'),
    ]);
    const row = (name: string) => rows.find((each) => each.name === name);
    expect(row('Slide 2 - ENG - voice 1.wav')).toMatchObject({
      slideId: ids[1],
      language: 'en',
      order: 1,
      how: 'name',
    });
    expect(row('Slide 2 - ENG - voice 2.wav')).toMatchObject({ order: 2 });
    expect(row('slide2-arb.wav')).toMatchObject({ slideId: ids[1], language: 'ar', order: 1 });
    expect(row('Q1 - eng.wav')).toMatchObject({ slideId: ids[3] });
    // The scenario video's file is the video team's: not offered at all (Session 3).
    expect(row('slide 3 eng.wav')).toBeUndefined();
    expect(row('notes.wav')).toMatchObject({ slideId: null, how: 'none' });
    // Slides 1 and the question have English only.
    expect(
      oneLanguageSlides(doc, rows)
        .map((flag) => flag.slideId)
        .sort(),
    ).toEqual([ids[0], ids[3]].sort());
  });

  it('remembers what the author corrected, for the next import with the same naming', () => {
    const { course: doc, ids } = course();
    const planned = planAudioImport(doc, [file('Opening - ENG.wav'), file('Opening - ARB.wav')]);
    expect(planned.every((row) => row.slideId === null)).toBe(true);
    const reviewed = planned.map((row) =>
      row.language === 'en' ? { ...row, slideId: ids[0] as string } : row,
    );
    rememberAudio(doc, planned, reviewed);
    const again = planAudioImport(doc, [file('Opening - ENG.wav'), file('Opening - ARB.wav')]);
    // The Arabic file follows the English one's slide: remembered without the language.
    expect(again.map((row) => [row.slideId, row.how])).toEqual([
      [ids[0], 'remembered'],
      [ids[0], 'remembered'],
    ]);
  });
});

describe('the intro, files removed, and the scenario video', () => {
  it('finds the intro slide by a heading or title that says Intro anywhere in it', () => {
    const { course: doc, ids } = course();
    doc.setSlideTitle(ids[0] as string, 'en', 'Slide 1 - Introduction');
    const rows = planAudioImport(doc, [
      file('Slide Intro - ENG.wav'),
      file('Intro Slide - ARB.wav'),
    ]);
    expect(rows.map((row) => [row.slideId, row.language, row.how])).toEqual([
      [ids[0], 'ar', 'name'],
      [ids[0], 'en', 'name'],
    ]);
  });

  it('remembers a file removed from the import, and one brought back', () => {
    const { course: doc } = course();
    const files = [file('Slide 1 - ENG.wav'), file('Slide 1 - ENG - old take.wav')];
    const planned = planAudioImport(doc, files);
    const reviewed = planned.map((row) =>
      row.name.includes('old take') ? { ...row, removed: true } : row,
    );
    rememberAudio(doc, planned, reviewed);
    const again = planAudioImport(doc, files);
    expect(again.map((row) => [row.name, !!row.removed])).toEqual([
      ['Slide 1 - ENG - old take.wav', true],
      ['Slide 1 - ENG.wav', false],
    ]);
    // A removed file isn't counted for its slide's order, and isn't placed.
    expect(again.find((row) => row.name === 'Slide 1 - ENG.wav')?.order).toBe(1);
    const placed = placeAudio(
      doc,
      again.map((row) => ({ row, asset: `${row.name}.m4a`, name: row.name, durationMs: 1000 })),
    );
    expect(placed.added).toHaveLength(1);
    // Brought back: offered again next time.
    rememberAudio(
      doc,
      again,
      again.map((row) => ({ ...row, removed: false })),
    );
    expect(planAudioImport(doc, files).some((row) => row.removed)).toBe(false);
  });

  it('offers a scenario video’s files only when the studio records its voices', () => {
    const { course: doc, ids } = course();
    const scenario = ids[2] as string;
    expect(planAudioImport(doc, [file('Slide 3 - ENG.wav')])).toEqual([]);
    doc.setScenarioVoices(scenario, true);
    expect(planAudioImport(doc, [file('Slide 3 - ENG.wav')])).toMatchObject([
      { slideId: scenario, forScenarioVideo: false },
    ]);
  });
});

describe('placing', () => {
  it('plays a slide’s files one after another and spreads its parts across them by length', () => {
    const { doc, course: c, ids } = course();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const rows = planAudioImport(c, [
      file('Slide 2 - ENG - voice 1.wav'),
      file('Slide 2 - ENG - voice 2.wav'),
    ]);
    const asset = (name: string, durationMs: number) => {
      const row = rows.find((each) => each.name === name);
      if (!row) throw new Error(name);
      return { row, asset: `key-${durationMs}`, name: name.replace('.wav', '.m4a'), durationMs };
    };
    placeAudio(c, [
      asset('Slide 2 - ENG - voice 2.wav', 4000),
      asset('Slide 2 - ENG - voice 1.wav', 6000),
    ]);
    const clips = c.clips(ids[1] as string);
    expect(clips.map((clip) => [clip.name, clip.startMs, clip.durationMs, clip.label])).toEqual([
      ['Slide 2 - ENG - voice 1.m4a', 0, 6000, 'voice 1'],
      ['Slide 2 - ENG - voice 2.m4a', 6000, 4000, 'voice 2'],
    ]);
    // Three parts across 10 s: every part is in one of the two, in script order.
    const codes = clips.flatMap((clip) => clip.codes);
    expect(codes).toEqual(c.segments(ids[1] as string).map((segment) => segment.code));
    // Captions come with them, in each recording.
    const json = toCourseJson(doc).slides.find((slide) => slide.id === ids[1]);
    expect(json?.base.audio?.every((clip) => clip.captions.length > 0)).toBe(true);
    // Nothing on the scenario video slide.
    expect(c.clips(ids[2] as string)).toEqual([]);
    undo.undo();
    expect(c.clips(ids[1] as string)).toEqual([]);
  });

  it('spreads parts by the length of their text in each language', () => {
    const parts = [
      { code: 'A', short: 'One two three four.', layerId: null },
      { code: 'B', short: 'Five.', layerId: null },
    ].map(({ code, short, layerId }) => ({
      id: code,
      slideId: 's',
      code,
      kind: 'text' as const,
      level: 0,
      paired: true,
      listed: false,
      layerId,
      text: {
        en: [{ type: 'paragraph' as const, content: [{ type: 'text' as const, text: short }] }],
        ar: [],
      },
    }));
    expect(spreadParts(parts, 'en', [5000, 5000])).toEqual([
      { codes: ['A'], marks: null },
      { codes: ['B'], marks: null },
    ]);
    // No Arabic text: nothing to spread in Arabic.
    expect(spreadParts(parts, 'ar', [5000])).toEqual([{ codes: [], marks: null }]);
  });

  it('replaces a recording keeping the timing, moving those after it, and says so', () => {
    const { course: c, ids } = course();
    const rows = planAudioImport(c, [
      file('Slide 2 - ENG - voice 1.wav'),
      file('Slide 2 - ENG - voice 2.wav'),
    ]);
    placeAudio(
      c,
      rows.map((row, index) => ({ row, asset: `k${index}`, name: row.name, durationMs: 5000 })),
    );
    const [first, second] = c.clips(ids[1] as string);
    const replaced = replaceClipAudio(c, first?.id as string, {
      asset: 'k9',
      name: 'new.m4a',
      durationMs: 7000,
    });
    expect(replaced).toMatchObject({ deltaMs: 2000, moved: [second?.name] });
    expect(
      c.clips(ids[1] as string).map((clip) => [clip.name, clip.startMs, clip.durationMs]),
    ).toEqual([
      ['new.m4a', 0, 7000],
      [second?.name, 7000, 5000],
    ]);
  });

  it('importing again replaces only the files that changed', () => {
    const { course: c, ids } = course();
    const first = planAudioImport(c, [
      file('slide 1 eng.wav', 100, 1),
      file('slide 1 arb.wav', 100, 1),
    ]);
    placeAudio(
      c,
      first.map((row, i) => ({ row, asset: `a${i}`, name: row.name, durationMs: 3000 })),
    );
    const again = planAudioImport(c, [
      file('slide 1 eng.wav', 100, 1),
      file('slide 1 arb.wav', 120, 2),
    ]);
    expect(again.map((row) => [row.name, row.existing?.changed])).toEqual([
      ['slide 1 arb.wav', true],
      ['slide 1 eng.wav', false],
    ]);
    const changed = again.filter((row) => row.existing?.changed);
    placeAudio(
      c,
      changed.map((row) => ({ row, asset: 'b', name: row.name, durationMs: 3500 })),
    );
    const clips = c.clips(ids[0] as string);
    expect(clips).toHaveLength(2);
    expect(clips.find((clip) => clip.language === 'ar')?.asset).toBe('b');
  });
});

describe('versions in file names (Session 3 on 0.8.6)', () => {
  it('reads a version apart from the label and the part number', () => {
    expect(readAudioName('Slide 5 - ARB - v2.wav')).toMatchObject({
      slide: { kind: 'slide', number: 5 },
      language: 'ar',
      label: '',
      order: null,
      version: { words: 'v2', rank: 2 },
    });
    expect(readAudioName('Slide 5 - ENG - voice 2 - version 3.wav')).toMatchObject({
      label: 'voice 2',
      order: 2,
      version: { rank: 3 },
    });
    expect(readAudioName('Slide 5 ENG final.wav').version?.words).toBe('final');
    expect(readAudioName('Slide 5 ENG updated.wav').version?.words).toBe('updated');
    expect(readAudioName('الشريحة 5 عربي جديد.wav').version?.words).toBe('جديد');
  });

  it('keeps the highest version and removes the others, saying which replaced them', () => {
    const { course: doc } = course();
    const names = [
      'Slide 2 - ARB.wav',
      'Slide 2 - ARB - v2.wav',
      'Slide 2 - ARB - v3.wav',
      'Slide 2 - ENG - v2.wav',
      'Slide 2 - ENG - final.wav',
      // A different label is a different file, whatever its version.
      'Slide 2 - ENG - part 2.wav',
    ];
    const rows = planAudioImport(
      doc,
      names.map((name) => file(name)),
    );
    const state = Object.fromEntries(
      rows.map((row) => [row.name, row.removed ? `older than ${row.replacedBy}` : 'kept']),
    );
    expect(state).toEqual({
      'Slide 2 - ARB.wav': 'older than Slide 2 - ARB - v3.wav',
      'Slide 2 - ARB - v2.wav': 'older than Slide 2 - ARB - v3.wav',
      'Slide 2 - ARB - v3.wav': 'kept',
      'Slide 2 - ENG - v2.wav': 'older than Slide 2 - ENG - final.wav',
      'Slide 2 - ENG - final.wav': 'kept',
      'Slide 2 - ENG - part 2.wav': 'kept',
    });
    // The version isn't a part number: each kept file is first in its order.
    expect(rows.find((row) => row.name === 'Slide 2 - ARB - v3.wav')?.order).toBe(1);
    // "new" against "updated": the file changed last.
    const tie = planAudioImport(doc, [
      file('Slide 1 - ENG - new.wav', 1000, 5),
      file('Slide 1 - ENG - updated.wav', 1000, 9),
    ]);
    expect(tie.find((row) => !row.removed)?.name).toBe('Slide 1 - ENG - updated.wav');
  });

  it('remembers an older version brought back, and a newer one replaces its recording', () => {
    const { course: doc, ids } = course();
    // First the older file alone, placed.
    const first = planAudioImport(doc, [file('Slide 1 - ENG.wav')]);
    placeAudio(
      doc,
      first.map((row) => ({ row, asset: 'old', name: row.name, durationMs: 2000 })),
    );
    const files = [file('Slide 1 - ENG.wav'), file('Slide 1 - ENG - v2.wav')];
    const planned = planAudioImport(doc, files);
    const newer = planned.find((row) => row.name === 'Slide 1 - ENG - v2.wav');
    expect(newer?.existing).toMatchObject({ changed: true });
    placeAudio(
      doc,
      planned.map((row) => ({ row, asset: 'new', name: row.name, durationMs: 2500 })),
    );
    const clips = doc.clips(ids[0] as string);
    expect(clips.map((clip) => [clip.asset, clip.durationMs])).toEqual([['new', 2500]]);
    // The author brings the older one back: it stays, next time too.
    rememberAudio(
      doc,
      planned,
      planned.map((row) => ({ ...row, removed: false })),
    );
    expect(planAudioImport(doc, files).some((row) => row.removed)).toBe(false);
  });
});

describe('a reveal’s own recording', () => {
  it('goes to the layer the author sends it to, with that layer’s parts, and is remembered', () => {
    const { course: c, ids } = course();
    const slideId = ids[1] as string;
    const layer = c.addLayer(slideId, 'Why it matters');
    // The reveal's own part of the script, heard on its layer.
    const part = c.addSegment(slideId, {
      text: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: 'One leak costs more.' }] }],
        ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'تسريب واحد يكلّف أكثر.' }] }],
      },
    });
    c.setSegmentLayer(part, layer);
    const second = c.segments(slideId).find((segment) => segment.id === part);
    const files = [file('Slide 2 - ENG.wav'), file('Slide 2 - ENG - reveal.wav')];
    const planned = planAudioImport(c, files);
    expect(planned.every((row) => row.layerId === null)).toBe(true);
    const reviewed = planned.map((row) =>
      row.name.includes('reveal') ? { ...row, layerId: layer } : row,
    );
    placeAudio(
      c,
      reviewed.map((row, index) => ({ row, asset: `r${index}`, name: row.name, durationMs: 4000 })),
    );
    const onLayer = c.clips(slideId).filter((clip) => clip.layerId === layer);
    expect(onLayer.map((clip) => [clip.name, clip.startMs, clip.codes])).toEqual([
      ['Slide 2 - ENG - reveal.wav', 0, [second?.code]],
    ]);
    // The slide's own recording has the slide's parts, not the layer's.
    const onSlide = c.clips(slideId).filter((clip) => clip.layerId === c.baseLayerId(slideId));
    expect(onSlide[0]?.codes).not.toContain(second?.code);
    // Remembered: the next import with the same naming sends it there, the Arabic file too.
    rememberAudio(c, planned, reviewed);
    const again = planAudioImport(c, [file('Slide 2 - ARB - reveal.wav')]);
    expect(again[0]).toMatchObject({ slideId, layerId: layer, how: 'remembered' });
  });
});

describe('added languages’ audio (ADR 0053)', () => {
  it('is matched by its file word or its code, and counts as its own language', () => {
    const { course: doc, ids } = course();
    addLanguage(doc, {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
    });
    const code = doc.segments(ids[1] as string)[0]?.code ?? '';
    const rows = planAudioImport(doc, [
      file('Slide 1 - URD.wav'),
      file(`${code}_ur.mp3`),
      file('Slide 1 - ENG.wav'),
    ]);
    const row = (name: string) => rows.find((each) => each.name === name);
    expect(row('Slide 1 - URD.wav')).toMatchObject({ slideId: ids[0], language: 'ur' });
    expect(row(`${code}_ur.mp3`)).toMatchObject({ slideId: ids[1], language: 'ur', how: 'code' });
    // Slide 1 has English and Urdu: two languages. Slide 2 has Urdu only.
    expect(oneLanguageSlides(doc, rows)).toEqual([{ slideId: ids[1], language: 'ur' }]);
  });
});
