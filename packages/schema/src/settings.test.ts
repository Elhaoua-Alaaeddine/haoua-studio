import { describe, expect, it } from 'vitest';
import { toCourseJson } from './export';
import { newTestCourse } from './test-utils';
import { createUndoManager } from './undo';

describe('course settings', () => {
  it('change only the fields given, within each group', () => {
    const { doc, course } = newTestCourse();
    course.updateSettings({ textDirection: { en: 'rtl' }, numerals: 'arab' });
    course.updateSettings({ quiz: { passMarkPercent: 70 }, defaultLanguage: 'ar' });
    const { settings } = toCourseJson(doc);
    expect(settings.textDirection).toEqual({ en: 'rtl', ar: 'rtl' });
    expect(settings.numerals).toBe('arab');
    expect(settings.quiz).toEqual({ passMarkPercent: 70, allowRetry: true });
    expect(settings.defaultLanguage).toBe('ar');
  });

  it('set the title and player labels per language, and can be undone', () => {
    const { doc, course } = newTestCourse();
    const undo = createUndoManager(doc, { captureTimeoutMs: 0 });
    course.setCourseTitle('ar', 'أساسيات');
    course.setPlayerLabel('ar', 'next', 'استمر');
    expect(toCourseJson(doc).title.ar).toBe('أساسيات');
    expect(toCourseJson(doc).settings.labels.ar).toEqual({ next: 'استمر' });
    course.setPlayerLabel('ar', 'next', '  ');
    expect(toCourseJson(doc).settings.labels.ar).toEqual({});
    undo.undo();
    undo.undo();
    undo.undo();
    expect(toCourseJson(doc).title.ar).toBe('أساسيات التصيّد');
  });

  it('set a slide title per language', () => {
    const { doc, course } = newTestCourse();
    const slideId = course.addSlide({ title: { en: 'Intro' } });
    course.setSlideTitle(slideId, 'ar', 'مقدمة');
    expect(toCourseJson(doc).slides[0]?.title).toEqual({ en: 'Intro', ar: 'مقدمة' });
  });
});
