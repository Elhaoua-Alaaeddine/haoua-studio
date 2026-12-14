import { plainText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { checkCourse } from './check';
import { toCourseJson } from './export';
import { applyScriptPlan } from './script-import/apply';
import { planScriptImport, scriptCoverTitles } from './script-import/plan';
import type { WordDocument, WordParagraph } from './script-import/word';
import {
  cleanNoBreakSpaces,
  noBreakSpacesInCourse,
  noBreakSpans,
  ordinarySpaces,
  withOrdinarySpaces,
} from './spaces';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

// Session 3 on 0.8.6 (ADR 0052). Synthetic words only.
const narrow = String.fromCodePoint(0x202f);
const noBreak = String.fromCodePoint(0xa0);
const p = (...texts: string[]): WordParagraph => ({
  type: 'paragraph',
  runs: texts.map((text) => ({ text })),
});

describe('no-break spaces between words', () => {
  it('finds those between two words, and leaves those at the ends or beside a space', () => {
    expect(noBreakSpans(`one${narrow}two${noBreak}three`)).toEqual([
      { start: 3, end: 4 },
      { start: 7, end: 8 },
    ]);
    expect(noBreakSpans(`${noBreak}one two${narrow}`)).toEqual([]);
    expect(noBreakSpans(`one ${noBreak}two`)).toEqual([]);
    expect(noBreakSpans(`24${noBreak}hours, ٢٤${narrow}ساعة`)).toEqual([]);
    expect(ordinarySpaces(`كلمة${narrow}${narrow}أخرى`)).toEqual({ text: 'كلمة  أخرى', count: 2 });
  });

  it('makes them ordinary in a Word script, across runs, and counts them', () => {
    const document: WordDocument = {
      blocks: [
        p(`Cover${noBreak}title`),
        {
          type: 'table',
          rows: [
            [[p(`Check`, `${noBreak}the sender.`)], [p(`تحقق${narrow}من`, `${narrow}المرسل.`)]],
          ],
        },
      ],
    };
    const { document: cleaned, count } = withOrdinarySpaces(document);
    expect(count).toBe(4);
    expect(JSON.stringify(cleaned)).not.toMatch(/[\u00A0\u202F]/);
    // Runs keep their boundaries.
    const table = cleaned.blocks[1];
    expect(table?.type === 'table' && table.rows[0]?.[1]?.[0]).toEqual(p('تحقق من', ' المرسل.'));
  });

  it('says how many the import changed, and nothing on the slides keeps them', () => {
    const document: WordDocument = {
      blocks: [
        p(`Phishing${noBreak}basics`),
        {
          type: 'table',
          rows: [
            [[p('Slide 1: Welcome')], [p('الشريحة 1: مرحبا')]],
            [[p(`Check${noBreak}the sender.`)], [p(`تحقّقْ${narrow}من${narrow}المُرسِل.`)]],
          ],
        },
      ],
    };
    const plan = planScriptImport(document);
    // The cover's too: the course title comes from it.
    expect(plan.spaces).toBe(4);
    expect(scriptCoverTitles(document).en).toBe('Phishing basics');
    const { course, doc } = newTestCourse();
    applyScriptPlan(course, plan, null);
    expect(noBreakSpacesInCourse(course, toCourseJson(doc))).toEqual([]);
  });

  it('cleans up a course imported before, script and slides, in one undo step, and warns until then', () => {
    const { course, doc } = newTestCourse();
    const slideId = course.addSlide({ title: { en: `Safe${noBreak}links`, ar: 'روابط آمنة' } });
    course.addSegment(slideId, {
      text: {
        en: [{ type: 'paragraph', content: [{ type: 'text', text: `Hover${noBreak}first.` }] }],
        ar: [{ type: 'paragraph', content: [{ type: 'text', text: `مرّر${narrow}أولاً.` }] }],
      },
    });
    const before = toCourseJson(doc);
    expect(noBreakSpacesInCourse(course, before)).toHaveLength(3);
    const warning = checkCourse(before).find((issue) => issue.code === 'noBreakSpaces');
    // The check counts what learners see, not the script.
    expect(warning).toMatchObject({ severity: 'warning', slideId, detail: `1|${slideId}` });

    const undo = createUndoManager(doc);
    expect(cleanNoBreakSpaces(course, before)).toBe(3);
    const after = toCourseJson(doc);
    expect(after.slides[0]?.title.en).toBe('Safe links');
    const [segment] = course.segments(slideId);
    expect(plainText(segment?.text.en ?? [])).toBe('Hover first.');
    expect(plainText(segment?.text.ar ?? [])).toBe('مرّر أولاً.');
    expect(checkCourse(after).some((issue) => issue.code === 'noBreakSpaces')).toBe(false);
    undo.undo();
    expect(noBreakSpacesInCourse(course, toCourseJson(doc))).toHaveLength(3);
  });
});
