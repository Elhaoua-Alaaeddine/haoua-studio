import type { RichText } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CourseDoc } from './course-doc';
import { toCourseJson } from './export';
import { findInCourse, replaceInRich, replaceMatches, scriptsOf, stretches } from './find';
import { buildSampleCourse } from './sample';
import { createUndoManager } from './undo';

// Find and replace (Phase 5, ADR 0041).

function sample() {
  const doc = new Y.Doc();
  buildSampleCourse(doc);
  const course = new CourseDoc(doc);
  return { doc, course, json: () => toCourseJson(doc, { resolveDetails: false }) };
}

const both = { languages: ['en', 'ar'] as const };

describe('finding', () => {
  it('finds in titles, slide text, alt text and choices, in both languages', () => {
    const { json } = sample();
    const matches = findInCourse(json(), 'phishing', both);
    const fields = new Set(matches.map((m) => m.field));
    expect(fields.has('courseTitle')).toBe(true);
    expect(fields.has('text')).toBe(true);
    expect(matches.every((m) => m.language === 'en')).toBe(true);
    const arabic = findInCourse(json(), 'التصيد', both);
    expect(arabic.length).toBeGreaterThan(0);
    expect(arabic.every((m) => m.language === 'ar')).toBe(true);
    // Each match is the original text, diacritics and all.
    for (const match of arabic) {
      expect(match.context.slice(match.start, match.end).replace(/\p{M}/gu, '')).toBe('التصيد');
    }
  });

  it('keeps to one slide, and to one language, when asked', () => {
    const { json } = sample();
    const course = json();
    const slideId = course.slides[1]?.id ?? '';
    const matches = findInCourse(course, 'e', { languages: ['en'], slideId });
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((m) => m.slideId === slideId && m.language === 'en')).toBe(true);
  });

  it('finds the script, but never to replace it', () => {
    const { course, json } = sample();
    const current = json();
    const slide = current.slides.find((s) => course.segments(s.id).length > 0);
    const word = slide
      ? (stretches(course.segments(slide.id)[0]?.text.en ?? [])[0] ?? '').split(' ')[0]
      : '';
    if (!slide || !word) return;
    const matches = findInCourse(current, word, both, scriptsOf(course, current));
    const script = matches.filter((m) => m.field === 'script');
    expect(script.length).toBeGreaterThan(0);
    expect(script.every((m) => !m.replaceable)).toBe(true);
  });
});

describe('replacing', () => {
  const rich: RichText = [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Report ' },
        { type: 'text', text: 'phishing', marks: { bold: true } },
        { type: 'text', text: ' to ' },
        { type: 'variable', variableId: 'it' },
        { type: 'text', text: ' phishing again' },
      ],
    },
  ];

  it('gives the new words the formatting of the first character they replace, and keeps variables', () => {
    expect(stretches(rich)).toEqual(['Report phishing to ', ' phishing again']);
    expect(replaceInRich(rich, 0, 7, 15, 'scam emails')).toEqual([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Report ' },
          { type: 'text', text: 'scam emails', marks: { bold: true } },
          { type: 'text', text: ' to ' },
          { type: 'variable', variableId: 'it' },
          { type: 'text', text: ' phishing again' },
        ],
      },
    ]);
    // Across two runs: the first replaced character's formatting, here none.
    expect(replaceInRich(rich, 0, 5, 9, 'X')[0]).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'ReporX' },
        { type: 'text', text: 'ishing', marks: { bold: true } },
        { type: 'text', text: ' to ' },
        { type: 'variable', variableId: 'it' },
        { type: 'text', text: ' phishing again' },
      ],
    });
  });

  it('replaces all in one undo step, and leaves the script as it was', () => {
    const { doc, course, json } = sample();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    const before = json();
    const scripts = scriptsOf(course, before);
    const matches = findInCourse(before, 'email', both, scripts);
    expect(matches.length).toBeGreaterThan(1);
    const replaced = replaceMatches(course, before, matches, 'message');
    expect(replaced).toBe(matches.filter((m) => m.replaceable).length);
    const after = findInCourse(json(), 'email', both, scriptsOf(course, json()));
    expect(after.every((m) => m.field === 'script')).toBe(true);
    undo.undo();
    expect(findInCourse(json(), 'email', both, scriptsOf(course, json()))).toHaveLength(
      matches.length,
    );
  });
});
