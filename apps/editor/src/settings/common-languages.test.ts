import { describe, expect, it } from 'vitest';
import {
  commonLanguages,
  directionOf,
  englishName,
  matchesSearch,
  ownName,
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
});
