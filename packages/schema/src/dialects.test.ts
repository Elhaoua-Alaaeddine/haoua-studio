import { forLanguages, ownValue, plainText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { placeAudio, planAudioImport } from './audio-import';
import { applyDialectScript, planDialectScript, withoutDialectColumns } from './dialect-script';
import { toCourseJson } from './export';
import { applyOutline } from './outline/build';
import { exportOutline } from './outline/export';
import { planOutline } from './outline/plan';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport } from './script-import/plan';
import type { WordBlock, WordDocument, WordParagraph } from './script-import/word';
import { newTestCourse } from './test-utils';
import { dialectCaptionIssues, dialectIssues } from './variants';

// Dialects (ADR 0053): scripts, audio, outlines and the check. Synthetic words only.

const p = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text }] });
const bold = (text: string): WordParagraph => ({ type: 'paragraph', runs: [{ text, bold: true }] });

/** A script table: English | Arabic | Emirati, the dialect's column headed by its name. */
function threeColumns(): WordDocument {
  const rows: WordBlock[][][] = [
    [[p('English')], [p('Arabic')], [p('Emirati')]],
    [[p('Slide 1: Passwords')], [p('الشريحة 1: كلمات المرور')], [p('الشريحة 1: كلمات السر')]],
    [
      [p('Long\nUse a long password.'), p('Private\nNever share it.')],
      [bold('طويلة'), p('استخدم كلمة مرور طويلة.'), bold('خاصة'), p('لا تشاركها أبداً.')],
      [bold('طويلة'), p('استعمل كلمة سر طويلة.'), bold('خاصة'), p('لا تعطيها لحد.')],
    ],
  ];
  return { blocks: [{ type: 'table', rows }] };
}

function course() {
  const made = newTestCourse();
  made.course.addVariant({ parent: 'ar', tag: 'ar-AE', name: 'Emirati', fileWord: 'EMI' });
  return { ...made, variant: made.course.variants()[0] ?? (null as never) };
}

describe('a dialect’s script', () => {
  it('reads English and Arabic as always, and the dialect’s column into the same parts', () => {
    const { course: doc, variant } = course();
    const source = threeColumns();
    const split = withoutDialectColumns(source, doc.variants());
    expect(split.dialects.map((each) => each.id)).toEqual(['ar-ae']);
    const [slideId] = applyScriptPlan(doc, planScriptImport(split.document));
    const segments = doc.segments(slideId as string);
    expect(plainText(segments[0]?.text.ar ?? [])).toContain('كلمة مرور');
    const plan = planDialectScript(doc, source, variant);
    expect(plan.unmatched).toEqual([]);
    expect(plan.column).toBe(2);
    expect(plan.slides[0]?.parts).toHaveLength(segments.length);
    // A box made from a part takes the dialect's words too; codes don't change.
    const codes = segments.map((segment) => segment.code);
    const first = segments[0];
    if (!first) throw new Error('no parts');
    const layerId = doc.baseLayerId(slideId as string);
    const box = doc.addObject(slideId as string, layerId, {
      type: 'text',
      name: `Text ${first.code}`,
      rect: { x: 0, y: 0, width: 400, height: 100, rotation: 0 },
      content: { en: first.text.en, ar: first.text.ar },
    });
    expect(applyDialectScript(doc, plan, variant.id)).toEqual({ parts: 2, boxes: 1 });
    const after = doc.segments(slideId as string);
    expect(after.map((segment) => segment.code)).toEqual(codes);
    expect(plainText(ownValue(after[0]?.text, variant.id) ?? [])).toContain('كلمة سر');
    const object = doc.object(slideId as string, layerId, box);
    const content = object.get('content') as { get(key: string): unknown };
    expect(content.get(variant.id)).toBeTruthy();
  });

  it('matches a separate script by slide number, and lists what doesn’t match', () => {
    const { course: doc, variant } = course();
    const split = withoutDialectColumns(threeColumns(), doc.variants());
    applyScriptPlan(doc, planScriptImport(split.document));
    // The dialect's own script: English and the dialect, a slide the course doesn't have.
    const own: WordDocument = {
      blocks: [
        {
          type: 'table',
          rows: [
            [[p('Slide 1: Passwords')], [p('الشريحة 1: كلمات السر')]],
            [
              [p('Long\nUse a long password.'), p('Private\nNever share it.')],
              [bold('طويلة'), p('استعمل كلمة سر طويلة.'), bold('خاصة'), p('لا تعطيها لحد.')],
            ],
            [[p('Slide 7: Wi-Fi')], [p('الشريحة 7: الواي فاي')]],
            [[p('Use a VPN.')], [p('استعمل الشبكة الخاصة.')]],
          ],
        },
      ],
    };
    const plan = planDialectScript(doc, own, variant);
    expect(plan.slides).toHaveLength(1);
    expect(plan.unmatched).toEqual(['Slide 7: no slide in the course has this number.']);
  });
});

describe('a dialect’s audio', () => {
  it('is matched by its file word, and timed by its own words', () => {
    const { course: doc, variant } = course();
    const split = withoutDialectColumns(threeColumns(), doc.variants());
    const [slideId] = applyScriptPlan(doc, planScriptImport(split.document));
    const rows = planAudioImport(doc, [
      { path: 'C:\\A\\Slide 1 - EMI.wav', name: 'Slide 1 - EMI.wav', size: 1, modified: 1 },
      { path: 'C:\\A\\Slide 1 - ARB.wav', name: 'Slide 1 - ARB.wav', size: 1, modified: 1 },
    ]);
    expect(rows.map((row) => [row.name, row.slideId === slideId, row.language, row.label])).toEqual(
      [
        ['Slide 1 - ARB.wav', true, 'ar', ''],
        ['Slide 1 - EMI.wav', true, variant.id, ''],
      ],
    );
    // The author's own word for Arabic counts too.
    doc.setFileWord('ar', 'ARA');
    expect(
      planAudioImport(doc, [{ path: 'x', name: 'Slide 1 - ARA.wav', size: 1, modified: 1 }])[0]
        ?.language,
    ).toBe('ar');
    placeAudio(
      doc,
      rows.map((row) => ({ row, asset: `${row.name}.m4a`, name: row.name, durationMs: 6000 })),
    );
    expect(
      doc
        .clips(slideId as string)
        .map((clip) => clip.language)
        .sort(),
    ).toEqual(['ar', variant.id]);
  });
});

describe('the check before publishing', () => {
  it('lists slides with their language’s recording and none in the dialect, and parent captions', () => {
    const { course: doc, doc: ydoc, variant } = course();
    const split = withoutDialectColumns(threeColumns(), doc.variants());
    const [slideId] = applyScriptPlan(doc, planScriptImport(split.document));
    const row = (language: string) => ({
      path: `C:\\A\\${language}.wav`,
      name: `${language}.wav`,
      size: 1,
      modified: 1,
      slideId: slideId as string,
      layerId: null,
      language,
      label: '',
      order: 1,
      how: 'name' as const,
      forScenarioVideo: false,
    });
    placeAudio(doc, [{ row: row('ar'), asset: 'ar.m4a', name: 'ar', durationMs: 5000 }]);
    const json = toCourseJson(ydoc);
    expect(dialectIssues(json, [variant.id]).map((issue) => issue.code)).toEqual([
      'dialectRecordingMissing',
    ]);
    expect(dialectIssues(json, ['ar'])).toEqual([]);
    placeAudio(doc, [{ row: row(variant.id), asset: 'emi.m4a', name: 'emi', durationMs: 5000 }]);
    expect(dialectIssues(toCourseJson(ydoc), [variant.id])).toEqual([]);
    // Its recording shows the Arabic words as captions, until it has its own.
    expect(dialectCaptionIssues(doc, [variant.id]).map((issue) => issue.code)).toEqual([
      'dialectCaptionsFromParent',
    ]);
    applyDialectScript(doc, planDialectScript(doc, threeColumns(), variant), variant.id);
    expect(dialectCaptionIssues(doc, [variant.id])).toEqual([]);
    // Published with the dialect, the package has its recording in Arabic's place.
    const out = forLanguages(toCourseJson(ydoc), ['en', variant.id]);
    expect(out.slides[0]?.base.audio?.map((clip) => clip.asset)).toEqual(['emi.m4a']);
  });
});

describe('outlines with a dialect', () => {
  it('list the dialects, export a dialect’s script and words, and build its own words', async () => {
    const { course: doc, doc: ydoc, variant } = course();
    const split = withoutDialectColumns(threeColumns(), doc.variants());
    const [slideId] = applyScriptPlan(doc, planScriptImport(split.document));
    applyDialectScript(doc, planDialectScript(doc, threeColumns(), variant), variant.id);
    const exported = exportOutline(doc, toCourseJson(ydoc));
    expect(exported.dialects).toEqual([{ code: 'ar-ae', language: 'ar', name: 'Emirati' }]);
    const slide = exported.slides.find((each) => each.id === slideId);
    expect(slide?.script?.[0]).toHaveProperty('ar-ae');
    const segments = doc.segments(slideId as string);
    Object.assign(slide ?? {}, {
      layout: 'titleAndBody',
      points: segments.map((segment) => ({
        en: plainText(segment.text.en).split('\n')[0],
        ar: plainText(segment.text.ar).split('\n')[0],
        // Its own words for the first point only, as the dialect's script has them.
        ...(segment === segments[0] ? { 'ar-ae': 'طويلة' } : {}),
        source: segment.code,
      })),
    });
    const context = { course: doc, icons: new Set<string>(), illustrations: new Set<string>() };
    const plan = planOutline(JSON.parse(JSON.stringify(exported)), context);
    expect(plan.problems).toEqual([]);
    const assets = { glyph: () => null, illustration: () => null };
    applyOutline(doc, plan, assets as never);
    const json = toCourseJson(ydoc);
    const box = json.slides
      .find((each) => each.id === slideId)
      ?.base.objects.find(
        (object) => 'content' in object && plainText(object.content.en).includes('Long'),
      );
    expect(box && 'content' in box ? ownValue(box.content, variant.id) : undefined).toBeTruthy();
    // Words that aren't in its script are listed for the author to approve.
    const second = JSON.parse(JSON.stringify(exported));
    second.slides.find((each: { id?: string }) => each.id === slideId).points[0]['ar-ae'] =
      'كلام من عندي';
    const again = planOutline(second, context);
    expect(again.changes.some((change) => change.text.includes('(ar-ae)'))).toBe(true);
  });
});
