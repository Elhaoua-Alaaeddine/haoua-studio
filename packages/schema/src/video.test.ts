import { type Caption, forLanguages, languageView } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { addLanguage, removeLanguage } from './language-buttons';
import { scriptCaptions } from './scenario-video';
import { newTestCourse } from './test-utils';
import { dialectIssues } from './variants';
import { captionProblems, captionsToSrt, parseCaptionFile } from './video';

// Video (stage Y, ADR 0030).

const HASH = 'a'.repeat(64);
const asset = (name: string, ext: string, extra: object = {}) => ({
  key: `${HASH.slice(0, 63)}${name.length}.${ext}`,
  sha256: HASH,
  ext,
  mime: ext === 'mp4' ? 'video/mp4' : 'image/png',
  bytes: 1000,
  name,
  ...extra,
});

function courseWithVideo() {
  const { doc, course } = newTestCourse();
  const slideId = course.addSlide();
  const layerId = course.baseLayerId(slideId);
  const english = asset('intro.mp4', 'mp4', { durationMs: 12_000, width: 1280, height: 720 });
  const arabic = asset('intro-ar.mp4', 'mp4', { durationMs: 14_500 });
  const poster = asset('intro-poster.png', 'png');
  for (const file of [english, arabic, poster]) course.registerAsset(file);
  const objectId = course.addObject(slideId, layerId, {
    type: 'video',
    name: 'Intro',
    rect: { x: 100, y: 100, width: 640, height: 360 },
    media: { base: english.key },
    poster: { base: poster.key },
  });
  const address = { slideId, layerId, objectId };
  const video = () => {
    const found = toCourseJson(doc).slides[0]?.base.objects[0];
    if (found?.type !== 'video') throw new Error('no video');
    return found;
  };
  return { doc, course, address, video, english, arabic, poster };
}

describe('video objects', () => {
  it('start with the timeline, with sound, fitted inside their frame, without captions', () => {
    const { video, english, poster } = courseWithVideo();
    expect(video()).toMatchObject({
      type: 'video',
      name: 'Intro',
      media: { base: english.key },
      poster: { base: poster.key },
      fit: 'contain',
      start: 'timeline',
      muted: false,
      captions: { en: [], ar: [] },
    });
  });

  it('take a version, a poster and captions per language, and plain settings', () => {
    const { doc, course, address, video, english, arabic, poster } = courseWithVideo();
    course.setMedia(address, 'ar', arabic.key);
    course.setPoster(address, 'ar', poster.key);
    course.setObjectFields(address, { start: 'trigger', muted: true, fit: 'cover' });
    course.setVideoCaptions(address, 'ar', [{ atMs: 0, endMs: 1500, lines: ['مرحبا'] }]);
    expect(video()).toMatchObject({
      media: { base: english.key, ar: arabic.key },
      poster: { base: poster.key, ar: poster.key },
      fit: 'cover',
      start: 'trigger',
      muted: true,
      captions: { en: [], ar: [{ atMs: 0, endMs: 1500, lines: ['مرحبا'] }] },
    });
    // Both files and the poster are in the course's assets, with their lengths.
    expect(toCourseJson(doc).assets.map((file) => [file.name, file.durationMs])).toEqual([
      ['intro.mp4', 12_000],
      ['intro-ar.mp4', 14_500],
      ['intro-poster.png', undefined],
    ]);
    // Clearing them goes back to the shared file and no captions.
    course.setMedia(address, 'ar', null);
    course.setVideoCaptions(address, 'ar', null);
    expect(video().media).toEqual({ base: english.key });
    expect(video().captions.ar).toEqual([]);
  });

  it('refuse caption files on anything but a video', () => {
    const { course, address } = courseWithVideo();
    const text = course.addObject(address.slideId, address.layerId, {
      type: 'text',
      name: 'Title',
      rect: { x: 0, y: 0, width: 100, height: 40 },
    });
    expect(() => course.setVideoCaptions({ ...address, objectId: text }, 'en', [])).toThrow();
    expect(() =>
      course.setObjectFields({ ...address, objectId: text }, { start: 'trigger' }),
    ).toThrow();
  });
});

describe('the pre-publish check, for video', () => {
  const codes = (doc: Parameters<typeof toCourseJson>[0]) =>
    checkCourse(toCourseJson(doc))
      .filter((issue) => /video|aption|AltText|Trigger/.test(issue.code))
      .map((issue) => [issue.severity, issue.code, issue.language ?? null]);

  it('warns about sound without captions, per language, and about missing alt text', () => {
    const { doc, course, address } = courseWithVideo();
    expect(codes(doc)).toEqual([
      ['warning', 'missingAltText', null],
      ['warning', 'missingCaptions', 'en'],
      ['warning', 'missingCaptions', 'ar'],
    ]);
    course.setAltText(address, 'en', 'A colleague explains phishing');
    course.setVideoCaptions(address, 'en', [{ atMs: 0, endMs: 1000, lines: ['Hello'] }]);
    expect(codes(doc)).toEqual([['warning', 'missingCaptions', 'ar']]);
    // Without sound there is nothing to caption.
    course.setObjectFields(address, { muted: true });
    expect(codes(doc)).toEqual([]);
  });

  it('blocks publishing a video with no file in a language', () => {
    const { doc, course, address, arabic } = courseWithVideo();
    course.setObjectFields(address, { muted: true, decorative: true });
    course.setMedia(address, 'base', null);
    expect(codes(doc)).toEqual([
      ['error', 'videoMissing', 'en'],
      ['error', 'videoMissing', 'ar'],
    ]);
    course.setMedia(address, 'ar', arabic.key);
    expect(codes(doc)).toEqual([['error', 'videoMissing', 'en']]);
  });

  it('finds a play or stop action whose video is gone, or isn’t a video', () => {
    const { doc, course, address } = courseWithVideo();
    course.setObjectFields(address, { muted: true, decorative: true });
    const button = course.addObject(address.slideId, address.layerId, {
      type: 'button',
      name: 'Play',
      rect: { x: 0, y: 0, width: 100, height: 40 },
      content: { en: [{ type: 'paragraph', content: [{ type: 'text', text: 'Play' }] }] },
    });
    const click = { type: 'click' as const, target: { kind: 'object' as const, objectId: button } };
    course.addTrigger(address.slideId, address.layerId, {
      event: click,
      actions: [
        { type: 'playMedia', objectId: address.objectId },
        { type: 'stopMedia', objectId: address.objectId },
      ],
    });
    expect(codes(doc)).toEqual([]);
    // "When it finishes" on a video is fine; on a button it points nowhere.
    course.addTrigger(address.slideId, address.layerId, {
      event: { type: 'mediaEnd', objectId: address.objectId },
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    expect(codes(doc)).toEqual([]);
    course.addTrigger(address.slideId, address.layerId, {
      event: { type: 'mediaEnd', objectId: button },
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
    expect(codes(doc)).toEqual([['error', 'brokenTrigger', null]]);
    course.addTrigger(address.slideId, address.layerId, {
      event: click,
      actions: [{ type: 'playMedia', objectId: button }],
    });
    expect(codes(doc)).toEqual([
      ['error', 'brokenTrigger', null],
      ['error', 'brokenTrigger', null],
    ]);
  });
});

describe('caption files', () => {
  it('reads WebVTT: header, notes, cue names, settings and markup aside', () => {
    const { captions, skipped } = parseCaptionFile(
      [
        '\uFEFFWEBVTT - Phishing intro',
        '',
        'NOTE made by the studio',
        '',
        'STYLE',
        '::cue { color: yellow }',
        '',
        'intro',
        '00:01.000 --> 00:03.500 line:90% align:center',
        '<v Sara>Phishing emails pretend</v>',
        'to be <i>someone you trust</i>.',
        '',
        '01:02:03.250 --> 01:02:05.000',
        'Tom &amp; Sara &lt;report&gt; it',
        '',
      ].join('\r\n'),
    );
    expect(skipped).toBe(0);
    expect(captions).toEqual([
      { atMs: 1000, endMs: 3500, lines: ['Phishing emails pretend', 'to be someone you trust.'] },
      { atMs: 3_723_250, endMs: 3_725_000, lines: ['Tom & Sara <report> it'] },
    ]);
  });

  it('reads SubRip, Arabic included, in time order', () => {
    const { captions } = parseCaptionFile(
      [
        '2',
        '00:00:04,000 --> 00:00:06,200',
        'تحقّق من المرسل.',
        '',
        '1',
        '00:00:01,000 --> 00:00:03,500',
        '{\\an8}رسائل التصيّد تنتحل',
        'صفة جهة تثق بها.',
      ].join('\n'),
    );
    expect(captions).toEqual([
      { atMs: 1000, endMs: 3500, lines: ['رسائل التصيّد تنتحل', 'صفة جهة تثق بها.'] },
      { atMs: 4000, endMs: 6200, lines: ['تحقّق من المرسل.'] },
    ]);
  });

  it('leaves out cues it can’t read, and says how many', () => {
    const { captions, skipped } = parseCaptionFile(
      [
        'WEBVTT',
        '',
        '00:05.000 --> 00:02.000',
        'ends before it starts',
        '',
        'soon --> later',
        'no times',
        '',
        '00:06.000 --> 00:07.000',
        'kept',
        '',
        '00:08.000 --> 00:09.000',
        '',
      ].join('\n'),
    );
    expect(captions).toEqual([{ atMs: 6000, endMs: 7000, lines: ['kept'] }]);
    expect(skipped).toBe(2);
  });

  it('finds nothing in a file that isn’t captions', () => {
    expect(parseCaptionFile('Dear all,\n\nPlease find the video attached.')).toEqual({
      captions: [],
      skipped: 0,
    });
  });
});

describe('captions as SubRip, and their problems (8 Dec 2026)', () => {
  const captions = [
    { atMs: 1500, endMs: 3000, lines: ['تحقّق من المرسل.'] },
    { atMs: 0, endMs: 1500, lines: ['Check the sender', 'before you click.'] },
  ];

  it('writes numbered cues in time order that read back as they were', () => {
    const srt = captionsToSrt(captions);
    expect(srt.startsWith('\uFEFF1\r\n00:00:00,000 --> 00:00:01,500\r\nCheck the sender\r\n')).toBe(
      true,
    );
    expect(srt).toContain('2\r\n00:00:01,500 --> 00:00:03,000\r\nتحقّق من المرسل.\r\n');
    expect(parseCaptionFile(srt).captions).toEqual([captions[1], captions[0]]);
    expect(captionsToSrt([{ atMs: 3_723_004, endMs: 3_724_000, lines: ['x'] }])).toContain(
      '01:02:03,004 --> 01:02:04,000',
    );
  });

  it('stops an end before its start or a caption without words; shows overlaps and overruns', () => {
    expect(
      captionProblems(
        [
          { atMs: 0, endMs: 2000, lines: ['One'] },
          { atMs: 1500, endMs: 1500, lines: ['Two'] },
          { atMs: 3000, endMs: 6000, lines: [' '] },
        ],
        5000,
      ),
    ).toEqual([
      { kind: 'overlaps', index: 0, blocks: false },
      { kind: 'endBeforeStart', index: 1, blocks: true },
      { kind: 'noWords', index: 2, blocks: true },
      { kind: 'pastVideo', index: 2, blocks: false },
    ]);
  });
});

describe('videos and captions in every language (stage AP)', () => {
  const said = (text: string): Caption[] => [{ atMs: 0, endMs: 2000, lines: [text] }];
  function withUrdu() {
    const made = courseWithVideo();
    addLanguage(made.course, {
      tag: 'ur',
      name: 'Urdu',
      direction: 'rtl',
      digits: 'arabext',
      fileWord: 'URD',
      labels: 'en',
    });
    const urdu = asset('intro-ur.mp4', 'mp4', { durationMs: 13_000 });
    made.course.registerAsset(urdu);
    return { ...made, urdu };
  }
  const issues = (course: ReturnType<typeof toCourseJson>, offered: string[]) =>
    checkCourse(forLanguages(course, offered))
      .filter((issue) => issue.code === 'videoMissing' || issue.code === 'missingCaptions')
      .map((issue) => [issue.code, issue.language]);

  it('keep an added language’s own file and captions in the course file and its assets', () => {
    const { doc, course, address, video, urdu } = withUrdu();
    course.setMedia(address, 'ur', urdu.key);
    course.setVideoCaptions(address, 'ur', said('خوش آمدید'));
    expect(video().media).toMatchObject({ ur: urdu.key });
    expect((video().captions as Record<string, Caption[]>).ur).toEqual(said('خوش آمدید'));
    expect(toCourseJson(doc).assets.map((each) => each.key)).toContain(urdu.key);
    // Removing the language takes them away.
    removeLanguage(course, 'ur');
    expect(video().media).not.toHaveProperty('ur');
    expect(video().captions).not.toHaveProperty('ur');
  });

  it('play an added language’s own file and captions, else the shared file and none, never Arabic’s', () => {
    const { doc, course, address, urdu, arabic } = withUrdu();
    course.setMedia(address, 'ar', arabic.key);
    course.setVideoCaptions(address, 'ar', said('مرحبا'));
    const played = () => {
      const view = languageView(forLanguages(toCourseJson(doc), ['en', 'ar', 'ur']), 'ur');
      const object = view.slides[0]?.base.objects[0];
      if (object?.type !== 'video') throw new Error('no video');
      return object;
    };
    // The shared file, with no captions: Arabic's are Arabic's.
    expect(played().media.ar).toBeUndefined();
    expect(played().captions.ar).toEqual([]);
    course.setMedia(address, 'ur', urdu.key);
    course.setVideoCaptions(address, 'ur', said('خوش آمدید'));
    expect(played().media.ar).toBe(urdu.key);
    expect(played().captions.ar).toEqual(said('خوش آمدید'));
  });

  it('give a dialect its own captions in its language’s place, which were taken for empty', () => {
    const { doc, course, address } = courseWithVideo();
    const emirati = course.addVariant({
      parent: 'ar',
      tag: 'ar-AE',
      name: 'Emirati Arabic',
      fileWord: 'EMI',
    });
    course.setVideoCaptions(address, 'ar', said('مرحبا'));
    course.setVideoCaptions(address, emirati, said('هلا والله'));
    const packaged = forLanguages(toCourseJson(doc), ['en', emirati]);
    const object = packaged.slides[0]?.base.objects[0];
    if (object?.type !== 'video') throw new Error('no video');
    expect(object.captions.ar).toEqual(said('هلا والله'));
  });

  it('are checked in each language a package offers: an added language’s file and captions', () => {
    const { doc, course, address, urdu, english } = withUrdu();
    course.setVideoCaptions(address, 'en', said('Welcome'));
    course.setVideoCaptions(address, 'ar', said('مرحبا'));
    // The shared file plays in Urdu, but with no Urdu captions.
    expect(issues(toCourseJson(doc), ['en', 'ar', 'ur'])).toEqual([['missingCaptions', 'ur']]);
    // Only language versions, none for Urdu: nothing in Urdu to play.
    course.setMedia(address, 'base', null);
    course.setMedia(address, 'en', english.key);
    expect(issues(toCourseJson(doc), ['en', 'ur'])).toEqual([['videoMissing', 'ur']]);
    course.setMedia(address, 'ur', urdu.key);
    course.setVideoCaptions(address, 'ur', said('خوش آمدید'));
    expect(issues(toCourseJson(doc), ['en', 'ur'])).toEqual([]);
    // A package without Urdu is checked as before.
    expect(issues(toCourseJson(doc), ['en'])).toEqual([]);
  });

  it('note a dialect’s own video shown with its language’s captions', () => {
    const { doc, course, address, arabic } = courseWithVideo();
    const emirati = course.addVariant({
      parent: 'ar',
      tag: 'ar-AE',
      name: 'Emirati Arabic',
      fileWord: 'EMI',
    });
    course.setVideoCaptions(address, 'ar', said('مرحبا'));
    course.setMedia(address, emirati, arabic.key);
    const codes = () =>
      dialectIssues(toCourseJson(doc), ['en', emirati]).map((issue) => [issue.code, issue.detail]);
    expect(codes()).toEqual([['dialectVideoCaptionsFromParent', 'Emirati Arabic']]);
    course.setVideoCaptions(address, emirati, said('هلا والله'));
    expect(codes()).toEqual([]);
  });

  it('start from the script in a dialect, its language’s words where it has none', () => {
    const segments = [
      {
        code: 'S01_01',
        text: {
          en: [],
          ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'مرحبا' }] }],
          'ar-ae': [{ type: 'paragraph', content: [{ type: 'text', text: 'هلا' }] }],
        },
      },
      {
        code: 'S01_02',
        text: { en: [], ar: [{ type: 'paragraph', content: [{ type: 'text', text: 'وداعا' }] }] },
      },
    ] as unknown as Parameters<typeof scriptCaptions>[0];
    const lines = scriptCaptions(segments, 'ar-ae', 4000, 'ar').flatMap((caption) => caption.lines);
    expect(lines.join(' ')).toBe('هلا وداعا');
    // An added language has only its own words.
    expect(scriptCaptions(segments, 'ur', 4000)).toEqual([]);
  });
});
