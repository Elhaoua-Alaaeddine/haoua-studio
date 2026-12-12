import { describe, expect, it } from 'vitest';
import en from './en.json';
import { format, t, tCount } from './index';

describe('t', () => {
  it('returns the English string for a key', () => {
    expect(t('app.name')).toBe('Haoua Studio');
  });
});

describe('tCount', () => {
  it('says one in the singular (Session 3: "Ready to build 1 slides")', () => {
    expect(tCount('outline.ready', 1)).toBe('Ready to build 1 slide.');
    expect(tCount('outline.ready', 3)).toBe('Ready to build 3 slides.');
    expect(tCount('outline.build', 1)).toBe('Build 1 slide');
    expect(tCount('import.import', 1)).toBe('Import 1 slide');
  });
});

describe('format', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(format('Slide {n} of {total}', { n: 2, total: 5 })).toBe('Slide 2 of 5');
    expect(format('Hello {name}', {})).toBe('Hello {name}');
  });

  it('keeps Arabic values intact', () => {
    expect(format('Layer: {name}', { name: 'الملاحظات' })).toBe('Layer: الملاحظات');
  });
});

describe('en.json', () => {
  it('has no empty strings', () => {
    const empty = Object.entries(en).filter(([, value]) => value.trim() === '');
    expect(empty).toEqual([]);
  });
});
