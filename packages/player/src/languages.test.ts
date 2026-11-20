import type { Course, Slide } from '@haoua/course-format';
import { afterEach, describe, expect, it } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// A one-language course (decision 59, ADR 0034): the learner is always in its language, the bar
// has no language switch, and a button that switches to the other language isn't there.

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
    expect(root.querySelector('[data-object-id="arabic"]')).toBeNull();
    expect(root.querySelector('[data-object-id="english"]')).not.toBeNull();
    player.setLanguage('ar');
    expect(player.snapshot.language).toBe('en');
  });

  it('an Arabic-only course starts in Arabic', () => {
    const { root, player } = mount(course('ar'));
    expect(player.snapshot.language).toBe('ar');
    expect(root.querySelector('[data-object-id="english"]')).toBeNull();
  });
});
