import { describe, expect, it } from 'vitest';
import { quizCourse } from '../quiz-course';
import { label, minutesInWords } from './labels';

// Minutes in words (ADR 0043): Arabic's number rules, as the native speaker set them on 1 Dec
// 2026, and English's singular, in the course's numerals.

describe('minutes in words', () => {
  const course = quizCourse();

  it('follows Arabic number rules', () => {
    const words = (n: number) => minutesInWords(course, 'ar', n);
    expect(words(1)).toBe('دقيقة واحدة');
    expect(words(2)).toBe('دقيقتان');
    expect(words(3)).toBe('3 دقائق');
    expect(words(5)).toBe('5 دقائق');
    expect(words(10)).toBe('10 دقائق');
    expect(words(11)).toBe('11 دقيقة');
    expect(words(20)).toBe('20 دقيقة');
    expect(words(120)).toBe('120 دقيقة');
  });

  it('uses the course’s digits for Arabic, and Western digits for English', () => {
    const arab = quizCourse();
    arab.settings.numerals = 'arab';
    expect(minutesInWords(arab, 'ar', 5)).toBe('٥ دقائق');
    expect(minutesInWords(arab, 'ar', 11)).toBe('١١ دقيقة');
    expect(minutesInWords(arab, 'ar', 2)).toBe('دقيقتان');
    expect(minutesInWords(arab, 'en', 5)).toBe('5 minutes');
  });

  it('says 1 minute in English', () => {
    expect(minutesInWords(course, 'en', 1)).toBe('1 minute');
    expect(minutesInWords(course, 'en', 2)).toBe('2 minutes');
    expect(minutesInWords(course, 'en', 11)).toBe('11 minutes');
  });

  it('fills the built-in labels with the words', () => {
    const values = (n: number) => ({
      quiz: 'Q',
      duration: minutesInWords(course, 'ar', n),
      minutes: String(n),
    });
    expect(label(course, 'ar', 'statementTimed', values(2))).toContain('حدّ زمني قدره دقيقتان.');
    expect(label(course, 'ar', 'moreTimeText', values(10))).toContain('ما يصل إلى 10 دقائق في');
  });

  it('still gives a label overridden before the words came its bare number', () => {
    const old = quizCourse();
    old.settings.labels.ar = { statementTimed: 'المدة {minutes} دقيقة' };
    expect(label(old, 'ar', 'statementTimed', { duration: 'دقيقتان', minutes: '2' })).toBe(
      'المدة 2 دقيقة',
    );
  });
});
