import type { RichText } from '@haoua/course-format';
import * as Y from 'yjs';
import { type AudioRow, placeAudio } from './audio-import';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { addLanguage } from './language-buttons';
import { splitClip } from './pauses';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordParagraph } from './script-import/word';
import { newTestCourse } from './test-utils';

// Dialects (ADR 0053): a course as 0.8.7 made them, for tests that it stays as it was.

const p = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });

/** A course as 0.8.7 makes them: a script, recordings in both languages, one of them cut. */
export function courseBeforeDialects() {
  const { doc, course } = newTestCourse();
  const rows: WordBlock[][][] = [
    [[p('Slide 1: Passwords')], [p('الشريحة 1: كلمات المرور')]],
    [
      [p('Long\nUse a long password.'), p('Private\nNever share it.')],
      [bold('طويلة'), p('استخدم كلمة مرور طويلة.'), bold('خاصة'), p('لا تشاركها أبداً.')],
    ],
    [[p('Q1')], [p('س 1')]],
    [
      [p('Is it safe to share it?'), p('A. Yes'), p('B. No'), p('Correct answer: B')],
      [p('هل من الآمن مشاركتها؟'), p('أ- نعم'), p('ب- لا')],
    ],
  ];
  const [slideId] = applyScriptPlan(
    course,
    planScriptImport({ blocks: [{ type: 'table', rows }] }),
  );
  const row = (language: 'en' | 'ar'): AudioRow => ({
    path: `C:\\A\\Slide 1 - ${language}.wav`,
    name: `Slide 1 - ${language}.wav`,
    size: 1,
    modified: 1,
    slideId: slideId as string,
    layerId: null,
    language,
    label: '',
    order: 1,
    how: 'name',
    forScenarioVideo: false,
  });
  placeAudio(course, [
    { row: row('en'), asset: 'en.m4a', name: 'Slide 1 - en.m4a', durationMs: 6000 },
    {
      row: row('ar'),
      asset: 'ar.m4a',
      name: 'Slide 1 - ar.m4a',
      durationMs: 7000,
      pauses: [[3300, 3700]],
    },
  ]);
  const arabic = course.clips(slideId as string).find((clip) => clip.language === 'ar');
  if (arabic) splitClip(course, arabic.id, [3500]);
  return { doc, course };
}

const para = (text: string): RichText => [{ type: 'paragraph', content: [{ type: 'text', text }] }];

/**
 * Before 0.8.8: a course with an Emirati dialect, its own names, words and recording, for the
 * check that the last release (`pnpm test:older`) opens and saves it without losing them. The
 * recordings are the project's own files, imported beforehand.
 */
export function courseWithDialect(arabicAsset: string, emiratiAsset: string) {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc);
  course.initialize({
    title: { en: 'Clean desk', ar: 'مكتب نظيف' },
    courseId: 'olderCourse1',
    createdAt: '2026-12-18T00:00:00.000Z',
  });
  course.addVariant({ parent: 'ar', tag: 'ar-AE', name: 'Emirati', fileWord: 'EMI' });
  course.setLanguageName('ar-ae', 'اللهجة الإماراتية');
  course.setFileWord('ar', 'ARB');
  course.setPublishLanguages(['en', 'ar-ae']);
  course.setCourseTitle('ar-ae', 'مكتبك نظيف');
  const slideId = course.addSlide({ title: { en: 'Lock it', ar: 'اقفلها' } });
  course.setSlideTitle(slideId, 'ar-ae', 'سكّرها');
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Text 1',
    rect: { x: 100, y: 100, width: 600, height: 120, rotation: 0 },
    content: { en: para('Lock your screen.'), ar: para('اقفل شاشتك.') },
  });
  course.setRichText({ slideId, layerId, objectId }, 'ar-ae', para('سكّر شاشتك.'));
  for (const [language, asset, name] of [
    ['ar', arabicAsset, 'Slide 1 ARB.m4a'],
    ['ar-ae', emiratiAsset, 'Slide 1 EMI.m4a'],
  ] as const) {
    course.addClip({
      slideId,
      layerId,
      language,
      asset,
      name,
      startMs: 0,
      durationMs: 2000,
      codes: [],
      marks: null,
    });
  }
  return { update: Y.encodeStateAsUpdate(doc), course: toCourseJson(doc), slideId };
}

/**
 * Added languages (ADR 0053): a course as 0.8.9 makes them, for the last release to open: Urdu
 * with its own words, recording, font file and text size, Simplified Chinese (a code with a
 * hyphen, as a dialect's has), a dialect of Urdu, and the languages chosen to publish.
 */
export function courseWithAddedLanguage(arabicAsset: string, urduAsset: string, fontAsset: string) {
  const doc = new Y.Doc();
  const course = new CourseDoc(doc);
  course.initialize({
    title: { en: 'Clean desk', ar: 'مكتب نظيف' },
    courseId: 'olderCourse2',
    createdAt: '2026-12-23T00:00:00.000Z',
  });
  const base = { digits: 'latn', labels: 'en' as const };
  addLanguage(course, {
    ...base,
    tag: 'ur',
    name: 'Urdu',
    direction: 'rtl',
    digits: 'arabext',
    fileWord: 'URD',
    learnerName: 'اردو',
  });
  addLanguage(course, {
    ...base,
    tag: 'zh-Hans',
    name: 'Chinese (Simplified)',
    direction: 'ltr',
    fileWord: 'CHI',
    learnerName: '简体中文',
  });
  course.addVariant({ parent: 'ur', tag: 'ur-IN', name: 'Indian Urdu', fileWord: 'URI' });
  course.setFontFile('ur', fontAsset);
  course.setPublishLanguages(['en', 'ar', 'ur', 'zh-hans']);
  course.setCourseTitle('ur', 'صاف میز');
  course.setCourseTitle('zh-hans', '整洁的办公桌');
  const slideId = course.addSlide({ title: { en: 'Lock it', ar: 'اقفلها' } });
  course.setSlideTitle(slideId, 'ur', 'لاک کریں');
  course.setSlideTitle(slideId, 'zh-hans', '锁定');
  const layerId = course.baseLayerId(slideId);
  const objectId = course.addObject(slideId, layerId, {
    type: 'text',
    name: 'Text 1',
    rect: { x: 100, y: 100, width: 600, height: 120, rotation: 0 },
    content: { en: para('Lock your screen.'), ar: para('اقفل شاشتك.') },
  });
  const address = { slideId, layerId, objectId };
  course.setRichText(address, 'ur', para('اپنی اسکرین لاک کریں۔'));
  course.setRichText(address, 'zh-hans', para('锁定你的屏幕。'));
  course.setTextSizeIn(address, 'ur', 30);
  for (const [language, asset, name] of [
    ['ar', arabicAsset, 'Slide 1 ARB.m4a'],
    ['ur', urduAsset, 'Slide 1 URD.m4a'],
  ] as const) {
    course.addClip({
      slideId,
      layerId,
      language,
      asset,
      name,
      startMs: 0,
      durationMs: 2000,
      codes: [],
      marks: null,
    });
  }
  return { update: Y.encodeStateAsUpdate(doc), course: toCourseJson(doc), slideId };
}

/**
 * A project's snapshots and updates, as the `read_project` command sends them: its course.json,
 * or what its snapshots alone hold.
 */
export function courseFromProject(reply: Uint8Array, { snapshotsOnly = false } = {}) {
  const view = new DataView(reply.buffer, reply.byteOffset, reply.byteLength);
  let offset = 0;
  const u32 = () => {
    const value = view.getUint32(offset, true);
    offset += 4;
    return value;
  };
  const doc = new Y.Doc();
  const counts: number[] = [];
  for (let list = 0; list < 2; list++) {
    const count = u32();
    counts.push(count);
    for (let left = count; left > 0; left--) {
      const length = u32();
      if (list === 0 || !snapshotsOnly) Y.applyUpdate(doc, reply.slice(offset, offset + length));
      offset += length;
    }
  }
  return { course: toCourseJson(doc), snapshots: counts[0] ?? 0, updates: counts[1] ?? 0 };
}
