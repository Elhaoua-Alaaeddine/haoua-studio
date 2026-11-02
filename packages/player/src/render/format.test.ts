import { describe, expect, it } from 'vitest';
import { formatVariable, numberLocale } from './format';

describe('numberLocale', () => {
  it('always names the numbering system explicitly', () => {
    expect(numberLocale('ar', 'latn')).toBe('ar-u-nu-latn');
    expect(numberLocale('ar', 'arab')).toBe('ar-u-nu-arab');
  });

  it('keeps Western digits for English whatever the course setting', () => {
    expect(numberLocale('en', 'arab')).toBe('en-u-nu-latn');
  });
});

describe('formatVariable', () => {
  it('formats percentages with the sign as part of the value', () => {
    expect(formatVariable(80, 'number', 'percent', 'en', 'latn')).toBe('80%');
    const western = formatVariable(80, 'number', 'percent', 'ar', 'latn');
    expect(western.replace(/[\u200E\u200F\u061C]/g, '')).toBe('80%');
    const arabic = formatVariable(80, 'number', 'percent', 'ar', 'arab');
    expect(arabic.replace(/[\u200E\u200F\u061C]/g, '')).toBe('٨٠٪');
  });

  it('formats plain numbers with the course numerals in Arabic', () => {
    expect(formatVariable(1250, 'number', undefined, 'en', 'arab')).toBe('1,250');
    expect(formatVariable(7, 'number', 'number', 'ar', 'arab')).toBe('٧');
  });

  it('shows booleans as words in the current language', () => {
    expect(formatVariable(true, 'boolean', undefined, 'en', 'latn')).toBe('True');
    expect(formatVariable(false, 'boolean', undefined, 'ar', 'latn')).toBe('خطأ');
  });

  it('shows text as it is and missing variables as nothing', () => {
    expect(formatVariable('it-support@examp1e-mail.com', 'text', undefined, 'ar', 'arab')).toBe(
      'it-support@examp1e-mail.com',
    );
    expect(formatVariable(undefined, undefined, undefined, 'en', 'latn')).toBe('');
  });
});
