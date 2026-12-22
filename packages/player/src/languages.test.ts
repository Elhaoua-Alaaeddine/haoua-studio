import type { Course, Slide } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// A one-language course (decision 59, ADR 0034): the learner is always in its language, the bar
// has no language switch, and a package with one language skips the language choice slide (user,
// 22 Dec 2026; before, the slide stayed with only its own language's button).

const mounted: Player[] = [];
afterEach(() => {
  for (const player of mounted.splice(0)) player.destroy();
});

/** A language choice slide: two buttons, each switching language and going on. */
function course(languages?: 'en' | 'ar'): Course {
  const value = testCourse([
    textObject('english', 'English', 'English'),
    textObject('arabic', 'العربية', 'العربية'),
  ]);
  const first = value.slides[0] as Slide;
  first.base.triggers = (['en', 'ar'] as const).map((language) => ({
    id: `pick${language}`,
    enabled: true,
    event: {
      type: 'click',
      target: { kind: 'object', objectId: language === 'en' ? 'english' : 'arabic' },
    },
    conditions: [],
    actions: [
      { type: 'changeLanguage', language },
      { type: 'jumpToSlide', target: { kind: 'next' } },
    ],
  }));
  if (languages) value.settings.languages = languages;
  return value;
}

function mount(value: Course, language?: 'en' | 'ar') {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, value, language ? { language } : {});
  mounted.push(player);
  return { root, player };
}

describe('a one-language course', () => {
  it('a bilingual course keeps both buttons and the switch', () => {
    const { root, player } = mount(course(), 'ar');
    expect(player.snapshot.language).toBe('ar');
    expect(root.querySelector('[data-object-id="arabic"]')).not.toBeNull();
    expect((root.querySelector('.haoua-language') as HTMLElement).hidden).toBe(false);
  });

  it('plays in its language, whatever the learner asked for, with no way to the other', () => {
    const { root, player } = mount(course('en'), 'ar');
    expect(player.snapshot.language).toBe('en');
    expect((root.querySelector('.haoua-language') as HTMLElement).hidden).toBe(true);
    // The language choice slide is skipped: the course starts on the slide after it.
    expect(player.course.slides.map((slide) => slide.id)).toEqual(['slide0000002']);
    expect(root.querySelector('[data-object-id="english"]')).toBeNull();
    player.setLanguage('ar');
    expect(player.snapshot.language).toBe('en');
  });

  it('an Arabic-only course starts in Arabic, after the language choice slide', () => {
    const { player } = mount(course('ar'));
    expect(player.snapshot.language).toBe('ar');
    expect(player.course.slides.map((slide) => slide.id)).toEqual(['slide0000002']);
  });

  it('a one-language course without a language choice slide keeps every slide', () => {
    const value = testCourse([textObject('words', 'Hello', 'مرحبا')]);
    value.settings.languages = 'en';
    const { player } = mount(value);
    expect(player.course.slides).toHaveLength(2);
  });
});
