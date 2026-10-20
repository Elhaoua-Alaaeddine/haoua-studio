import { describe, expect, it } from 'vitest';
import { hostPageLanguage } from './host-language';

/** A pretend window: its page language and its parent, which may refuse access. */
function page(lang: string, parent?: Window | 'other-origin'): Window {
  const self = {
    document: { documentElement: { lang } },
  } as unknown as Window & { parent: Window };
  Object.defineProperty(self, 'parent', {
    get: () => {
      if (parent === 'other-origin') throw new DOMException('Blocked a frame', 'SecurityError');
      return parent ?? self;
    },
  });
  return self;
}

describe('hostPageLanguage', () => {
  it("takes the top-most readable page's language, never the course's own", () => {
    const lms = page('ar');
    const player = page('', lms);
    const course = page('en', player);
    expect(hostPageLanguage(course)).toBe('ar');
  });

  it('keeps the highest page that sets a language', () => {
    const top = page('');
    const lms = page('ar-AE', top);
    expect(hostPageLanguage(page('en', lms))).toBe('ar-AE');
  });

  it('stops quietly at another origin', () => {
    const frame = page('en-US', 'other-origin');
    expect(hostPageLanguage(page('en', frame))).toBe('en-US');
    expect(hostPageLanguage(page('en', 'other-origin'))).toBeNull();
  });

  it('finds nothing when the course is the top page', () => {
    expect(hostPageLanguage(page('en'))).toBeNull();
  });
});
