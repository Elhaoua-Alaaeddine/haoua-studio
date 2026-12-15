import { describe, expect, it } from 'vitest';
import { type AudioRow, placeAudio } from './audio-import';
import { toCourseJson } from './export';
import { splitClip } from './pauses';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordParagraph } from './script-import/word';
import { newTestCourse } from './test-utils';

// Dialects (ADR 0053, 15 Dec 2026): a course made before them opens and exports exactly as
// before. The golden file was written by 0.8.7's code, before dialects; it must not change.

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

describe('a course made before dialects', () => {
  it('exports exactly as 0.8.7 did', async () => {
    const { doc } = courseBeforeDialects();
    await expect(`${JSON.stringify(toCourseJson(doc), null, 2)}\n`).toMatchFileSnapshot(
      './__golden__/before-dialects.json',
    );
  });
});
