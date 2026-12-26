import { describe, expect, it } from 'vitest';
import {
  commonLanguages,
  directionOf,
  englishName,
  matchesSearch,
  ownName,
  regionalParent,
  suggestionFor,
} from './common-languages';

// Added languages (ADR 0053): the list of common languages, named by the browser.

describe('the common languages', () => {
  it('fill in a language from its code, every value editable later', () => {
    expect(suggestionFor('ur', 'URD')).toEqual({
      tag: 'ur',
      name: 'Urdu',
      learnerName: 'اردو',
      direction: 'rtl',
      digits: expect.any(String),
      fileWord: 'URD',
    });
    expect(suggestionFor('fr', 'FRA')).toMatchObject({
      name: 'French',
      learnerName: 'Français',
      direction: 'ltr',
      digits: 'latn',
    });
    // A code the browser doesn't know keeps the code as its name and an upper-case file word.
    expect(suggestionFor('xqz')).toMatchObject({ name: 'xqz', learnerName: '', fileWord: 'XQZ' });
  });

  it('know right-to-left scripts, even where the browser can’t say', () => {
    expect(['ur', 'fa', 'ps', 'ckb', 'he'].map(directionOf)).toEqual([
      'rtl',
      'rtl',
      'rtl',
      'rtl',
      'rtl',
    ]);
    expect(['hi', 'ml', 'zh-Hans', 'fil'].map(directionOf)).toEqual(['ltr', 'ltr', 'ltr', 'ltr']);
  });

  it('leave out the course’s languages, and are found by either name or the code', () => {
    const list = commonLanguages(['en', 'ar', 'ur']);
    expect(list.some((language) => language.tag === 'ur')).toBe(false);
    expect(list.map((language) => language.tag)).toEqual(
      expect.arrayContaining(['hi', 'bn', 'ml', 'ta', 'fil', 'fr', 'ru', 'zh-Hans']),
    );
    const hindi = suggestionFor('hi', 'HIN');
    expect(matchesSearch(hindi, 'hin')).toBe(true);
    expect(matchesSearch(hindi, 'हिन')).toBe(true);
    expect(matchesSearch(hindi, 'urdu')).toBe(false);
    expect(englishName('ml')).toBe('Malayalam');
    expect(ownName('ta')).toBe('தமிழ்');
  });

  // ADR 0062: a regional version of a course language is based on it.
  it('offer regional ones, English and Arabic’s only where the course has that language', () => {
    const tags = (taken: string[]) => commonLanguages(taken).map((language) => language.tag);
    expect(tags(['en', 'ar'])).toEqual(expect.arrayContaining(['ar-AE', 'en-GB', 'pt-BR']));
    expect(tags(['en'])).not.toContain('ar-AE');
    expect(tags(['en', 'ar', 'ar-ae'])).not.toContain('ar-AE');
    expect(suggestionFor('ar-AE', 'EMI')).toMatchObject({
      name: 'Arabic (United Arab Emirates)',
      direction: 'rtl',
      fileWord: 'EMI',
    });
    const emirati = suggestionFor('ar-AE', 'EMI');
    expect(matchesSearch(emirati, 'emirates')).toBe(true);
    expect(matchesSearch(emirati, 'arabic')).toBe(true);
  });

  it('know which course language a regional one is a version of', () => {
    expect(regionalParent('ar-AE', ['en', 'ar'])).toBe('ar');
    expect(regionalParent(' UR-in ', ['en', 'ar', 'ur'])).toBe('ur');
    expect(regionalParent('ur-IN', ['en', 'ar'])).toBeNull();
    expect(regionalParent('ar', ['en', 'ar'])).toBeNull();
    expect(regionalParent('ar-', ['en', 'ar'])).toBeNull();
    // Arakanese isn't Arabic.
    expect(regionalParent('arq', ['en', 'ar'])).toBeNull();
    expect(regionalParent('zh-Hant-HK', ['zh', 'zh-hant'])).toBe('zh-hant');
  });
});
