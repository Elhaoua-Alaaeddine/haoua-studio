import { describe, expect, it } from 'vitest';
import { normalizeDigits, parseNumber } from './digits';

describe('normalizeDigits', () => {
  it('turns Arabic-Indic and Persian digits into Western ones', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(normalizeDigits('خلال ٢٤ ساعة')).toBe('خلال 24 ساعة');
  });

  it('maps the Arabic separators and drops direction marks', () => {
    expect(normalizeDigits('٣٫٥')).toBe('3.5');
    expect(normalizeDigits('١٬٠٠٠')).toBe('1,000');
    expect(normalizeDigits('\u200F٨٠\u200E')).toBe('80');
  });

  it('leaves everything else alone', () => {
    expect(normalizeDigits('Q01_A, 80%')).toBe('Q01_A, 80%');
    expect(normalizeDigits('')).toBe('');
  });
});

describe('parseNumber', () => {
  it('reads a number in any of the three digit sets', () => {
    expect(parseNumber('42')).toBe(42);
    expect(parseNumber('٤٢')).toBe(42);
    expect(parseNumber('۴۲')).toBe(42);
    expect(parseNumber(' ٤٢ ')).toBe(42);
  });

  it('reads decimals with a point, the Arabic separator or a lone comma', () => {
    expect(parseNumber('3.5')).toBe(3.5);
    expect(parseNumber('٣٫٥')).toBe(3.5);
    expect(parseNumber('2,5')).toBe(2.5);
    expect(parseNumber('.5')).toBe(0.5);
  });

  it('reads thousands groups and signs', () => {
    expect(parseNumber('1,000')).toBe(1000);
    expect(parseNumber('١٬٢٣٤٫٥')).toBe(1234.5);
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('1 000')).toBe(1000);
    expect(parseNumber('-7')).toBe(-7);
    expect(parseNumber('−٧')).toBe(-7);
    expect(parseNumber('+3')).toBe(3);
  });

  it('refuses anything that is not one number', () => {
    for (const text of ['', 'abc', '12abc', '1.2.3', '--1', '١٢ ساعة', '%', '1e5']) {
      expect(parseNumber(text), text).toBeNull();
    }
  });
});
