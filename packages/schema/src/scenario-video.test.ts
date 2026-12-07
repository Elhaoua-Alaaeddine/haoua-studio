import { plainText, type RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { exportOutline } from './outline/export';
import { changedSlides, planOutline } from './outline/plan';
import { segmentsWithoutAudio } from './recording-import';
import { isScenarioVideoTitle, scriptCaptions } from './scenario-video';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordDocument, WordParagraph } from './script-import/word';
import { makeInteractiveScenario } from './templates';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Stage AE (ADR 0045): our scripts' "Interactive scenario" slide is a video of the scenario.
// Synthetic scripts only, shaped like ours.

const p = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text }] });

function script(slides: Array<[string, string, WordBlock[], WordBlock[]]>): WordDocument {
  const rows: WordBlock[][][] = [];
  for (const [en, ar, left, right] of slides) rows.push([[p(en)], [p(ar)]], [left, right]);
  return { blocks: [{ type: 'table', rows }] };
}

const SCENARIO: [string, string, WordBlock[], WordBlock[]] = [
  'Slide 3: Interactive Scenario',
  'الشريحة 3 : السيناريو التفاعلي',
  [
    p('Sam finds a USB stick in the car park.'),
    p('What should Sam do?'),
    p('A. Plug it in to find the owner'),
    p('B. Hand it to IT'),
    p('Option A'),
    p('The laptop is infected.'),
    p('Option B'),
    p('IT checks it safely.'),
  ],
  [
    p('يجد سامي ذاكرة USB في موقف السيارات.'),
    p('ماذا يجب أن يفعل سامي؟'),
    p('أ- توصيلها لمعرفة صاحبها'),
    p('ب- تسليمها لقسم التقنية'),
    p('الخيار أ'),
    p('يُصاب الحاسوب.'),
    p('الخيار ب'),
    p('يفحصها القسم بأمان.'),
  ],
];

function imported() {
  const { doc, course } = newTestCourse();
  const plan = planScriptImport(
    script([
      ['Slide 2: Lock it', 'الشريحة 2: اقفلها', [p('Lock your screen.')], [p('اقفل شاشتك.')]],
      SCENARIO,
    ]),
  );
  const ids = applyScriptPlan(course, plan);
  return { doc, course, plan, ids, video: ids[1] as string };
}

describe('the title of our scripts’ scenario slide', () => {
  it('is read in either language, with the variants our scripts use', () => {
    const yes = [
      { en: 'Interactive Scenario', ar: '' },
      { en: 'interactive scenario:', ar: '' },
      { en: '', ar: 'السيناريو التفاعلي' },
      { en: '', ar: 'سيناريو تفاعلي' },
      { en: '', ar: 'سيناريـو تفاعليّ' },
    ];
    for (const title of yes) expect(isScenarioVideoTitle(title)).toBe(true);
    expect(isScenarioVideoTitle({ en: 'Scenario', ar: 'سيناريو' })).toBe(false);
    expect(isScenarioVideoTitle({ en: 'An interactive scenario about USB sticks', ar: '' })).toBe(
      false,
    );
  });
});

describe('importing a scenario video', () => {
  it('is a video slide with an empty video place, no text, options or layers, and its script', () => {
    const { doc, course, plan, video } = imported();
    expect(plan.slides.map((slide) => slide.kind)).toEqual(['content', 'scenarioVideo']);
    expect(plan.issues).toContainEqual({ kind: 'scenarioVideo', slide: 2 });
    const json = toCourseJson(doc).slides.find((slide) => slide.id === video);
    expect(json?.scenarioVideo).toBe(true);
    expect(json?.scenario).toBeUndefined();
    expect(json?.layers).toEqual([]);
    expect(json?.base.objects.map((object) => object.type)).toEqual(['video']);
    const [place] = json?.base.objects ?? [];
    expect(place?.type === 'video' && place.media).toEqual({ base: null });
    // The script stays, its parts' kinds too, and its codes follow the script's number.
    const segments = course.segments(video);
    expect(segments.map((segment) => segment.kind)).toEqual([
      'text',
      'option',
      'option',
      'outcome',
      'outcome',
    ]);
    expect(segments[0]?.code).toBe('S03_01');
  });

  it('stays out of the recording list unless the studio records its voices', () => {
    const { course, ids, video } = imported();
    expect(course.inRecordingList(ids[0] as string)).toBe(true);
    expect(course.inRecordingList(video)).toBe(false);
    expect(segmentsWithoutAudio(course).some((missing) => missing.slideId === video)).toBe(false);
    course.setScenarioVoices(video, true);
    expect(course.inRecordingList(video)).toBe(true);
    expect(segmentsWithoutAudio(course).some((missing) => missing.slideId === video)).toBe(true);
  });

  it('is flagged before publishing until its video is in, once, not per language', () => {
    const { doc, course, video } = imported();
    const flagged = () =>
      checkCourse(toCourseJson(doc)).filter(
        (issue) =>
          issue.slideId === video &&
          (issue.code === 'scenarioVideoEmpty' || issue.code === 'videoMissing'),
      );
    expect(flagged().map((issue) => [issue.code, issue.severity])).toEqual([
      ['scenarioVideoEmpty', 'error'],
    ]);
    const base = course.baseLayerId(video);
    const [objectId] = course.objectIds(video, base);
    course.setMedia(
      { slideId: video, layerId: base, objectId: objectId as string },
      'base',
      'clip',
    );
    expect(flagged()).toEqual([]);
  });

  it('can become an interactive scenario after all, in one undo step', () => {
    const { doc, course, video } = imported();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    makeInteractiveScenario(course, video);
    const json = toCourseJson(doc).slides.find((slide) => slide.id === video);
    expect(json?.scenario).toBe(true);
    expect(json?.scenarioVideo).toBeUndefined();
    expect(json?.base.objects.some((object) => object.type === 'video')).toBe(false);
    const buttons = json?.base.objects.filter((object) => object.type === 'button') ?? [];
    expect(
      buttons.map((button) =>
        'content' in button ? plainText((button.content as { en: RichText }).en) : '',
      ),
    ).toEqual(['Plug it in to find the owner', 'Hand it to IT']);
    expect(json?.layers).toHaveLength(2);
    const outcomes = course.segments(video).filter((segment) => segment.kind === 'outcome');
    expect(outcomes.map((segment) => segment.layerId)).toEqual(course.layerIds(video));
    undo.undo();
    expect(course.isScenarioVideo(video)).toBe(true);
    expect(course.layerIds(video)).toEqual([]);
  });

  it('starts the video’s captions from its script, timed across the video by length', () => {
    const { course, video } = imported();
    const captions = scriptCaptions(course.segments(video), 'ar', 60_000);
    expect(captions[0]?.atMs).toBe(0);
    expect(captions.at(-1)?.endMs).toBe(60_000);
    expect(captions[0]?.lines.join(' ')).toContain('يجد سامي');
    expect(captions.every((caption, i) => i === 0 || caption.atMs === captions[i - 1]?.endMs)).toBe(
      true,
    );
    expect(scriptCaptions(course.segments(video), 'en', 0)).toEqual([]);
  });
});

describe('a scenario video in an outline', () => {
  it('is exported as a scenario video, read only, and an outline leaves it as it is', () => {
    const { doc, course, video } = imported();
    const exported = exportOutline(course, toCourseJson(doc));
    const slide = exported.slides.find((each) => each.id === video);
    expect(slide?.scenarioVideo).toBe(true);
    expect(slide?.scenario).toBeUndefined();
    const plan = planOutline(
      {
        ...exported,
        slides: [
          {
            id: video,
            layout: 'titleAndBody',
            points: [{ en: 'What should Sam do?', ar: 'ماذا يجب أن يفعل سامي؟' }],
          },
        ],
      },
      { course, icons: new Set(), illustrations: new Set() },
    );
    expect(plan.problems).toEqual([]);
    expect(changedSlides(plan)).toEqual([]);
  });
});
