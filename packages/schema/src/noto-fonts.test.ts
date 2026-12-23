import { describe, expect, it } from 'vitest';
import { defaultFontFor, NOTO_FONTS, notoFontsFor, scriptOf } from './noto-fonts';

// Stage AP (ADR 0054): the font an added language starts with, by its script.

describe('the Noto font a language starts with', () => {
  it('is Noto Nastaliq Urdu for Urdu, with Noto Sans Arabic its plain choice', () => {
    expect(defaultFontFor('ur')).toBe('Noto Nastaliq Urdu');
    expect(notoFontsFor('ur').map((font) => [font.family, font.style])).toEqual([
      ['Noto Nastaliq Urdu', 'nastaliq'],
      ['Noto Sans Arabic', 'plain'],
    ]);
  });

  it('follows the script for the others', () => {
    expect(
      ['hi', 'mr', 'ne', 'bn', 'ml', 'ta', 'te', 'kn', 'gu', 'pa', 'si', 'th', 'my', 'am'].map(
        defaultFontFor,
      ),
    ).toEqual([
      'Noto Sans Devanagari',
      'Noto Sans Devanagari',
      'Noto Sans Devanagari',
      'Noto Sans Bengali',
      'Noto Sans Malayalam',
      'Noto Sans Tamil',
      'Noto Sans Telugu',
      'Noto Sans Kannada',
      'Noto Sans Gujarati',
      'Noto Sans Gurmukhi',
      'Noto Sans Sinhala',
      'Noto Sans Thai',
      'Noto Sans Myanmar',
      'Noto Sans Ethiopic',
    ]);
    expect(['he', 'fa', 'ps', 'ckb', 'ru', 'kk', 'el', 'vi'].map(defaultFontFor)).toEqual([
      'Noto Sans Hebrew',
      'Noto Sans Arabic',
      'Noto Sans Arabic',
      'Noto Sans Arabic',
      'Noto Sans',
      'Noto Sans',
      'Noto Sans',
      'Noto Sans',
    ]);
  });

  it('is the course font for Latin, and a file of the author’s for Chinese, Japanese and Korean', () => {
    for (const tag of ['fr', 'fil', 'id', 'sw', 'tr', 'uz', 'zh-Hans', 'ja', 'ko', 'xx-Zzzz']) {
      expect(defaultFontFor(tag), tag).toBeUndefined();
    }
    expect(scriptOf('zh-Hans')).toBe('Hans');
  });

  it('lists every Noto font for a language whose script the browser doesn’t know', () => {
    expect(notoFontsFor('qaa')).toHaveLength(NOTO_FONTS.length);
  });
});
