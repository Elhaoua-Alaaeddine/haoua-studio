import { describe, expect, it } from 'vitest';
import en from './en.json';
import { format, t } from './index';

describe('t', () => {
  it('returns the English string for a key', () => {
    expect(t('app.name')).toBe('Haoua Studio');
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
