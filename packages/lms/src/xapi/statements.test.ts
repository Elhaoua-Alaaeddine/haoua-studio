import { describe, expect, it } from 'vitest';
import { languageMap } from './statements';

describe('language maps', () => {
  it('key each language by its code, or a dialect’s tag where one plays in its place (ADR 0053)', () => {
    const title = { en: 'Passwords', ar: 'كلمات المرور' };
    expect(languageMap(title)).toEqual(title);
    expect(languageMap(title, '', { ar: 'ar-AE' })).toEqual({
      en: 'Passwords',
      'ar-AE': 'كلمات المرور',
    });
    expect(languageMap({ en: '', ar: '' }, 'course')).toEqual({ en: 'course' });
  });
});
