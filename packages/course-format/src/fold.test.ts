import { describe, expect, it } from 'vitest';
import { findAll, foldedEqual, foldText } from './fold';

// How find and replace and text-entry answers compare text (Phase 5, ADR 0041).

describe('folding text', () => {
  it('ignores case, Arabic diacritics and tatweel, and treats letter variants as one', () => {
    expect(foldedEqual('Phishing', 'PHISHING')).toBe(true);
    expect(foldedEqual('مُدرَسة', 'مدرسة')).toBe(true);
    expect(foldedEqual('مـدرسـة', 'مدرسة')).toBe(true);
    for (const alef of ['أ', 'إ', 'آ', 'ٱ']) expect(foldedEqual(`${alef}من`, 'امن')).toBe(true);
    expect(foldedEqual('مدرسة', 'مدرسه')).toBe(true);
    expect(foldedEqual('على', 'علي')).toBe(true);
  });

  it('reads Arabic-Indic and Persian digits as Western ones, and any run of spaces as one', () => {
    expect(foldedEqual('٢٠٢٦', '2026')).toBe(true);
    expect(foldedEqual('۱۲', '12')).toBe(true);
    expect(foldedEqual('  two   words ', 'two words')).toBe(true);
    expect(foldedEqual('two words', 'twowords')).toBe(false);
  });

  it('keeps case or Arabic exactly when asked', () => {
    expect(foldedEqual('Phishing', 'phishing', { matchCase: true })).toBe(false);
    expect(foldedEqual('مدرسة', 'مدرسه', { exactArabic: true })).toBe(false);
    expect(foldedEqual('مدرسة', 'مدرسة', { exactArabic: true })).toBe(true);
  });

  it('maps each compared character back to the original', () => {
    const folded = foldText('أَمن');
    expect(folded.text).toBe('امن');
    expect(folded.from).toEqual([0, 2, 3]);
  });
});

describe('finding', () => {
  it('finds every place, as spans of the original text', () => {
    const text = 'Report phishing. PHISHING emails are phishing.';
    expect(findAll('phishing', text).map((s) => text.slice(s.start, s.end))).toEqual([
      'phishing',
      'PHISHING',
      'phishing',
    ]);
  });

  it('finds Arabic with its diacritics in the original span', () => {
    const text = 'احذر رسائلَ التصيّد، فالتصيد شائع';
    const spans = findAll('التصيد', text);
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual(['التصيّد', 'التصيد']);
  });

  it('with whole words, leaves out matches inside a longer word', () => {
    const text = 'link, linked, links and link';
    expect(findAll('link', text, { wholeWord: true }).map((s) => s.start)).toEqual([0, 24]);
    expect(findAll('link', text)).toHaveLength(4);
  });
});
