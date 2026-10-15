import { describe, expect, it } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

function mount(language: 'en' | 'ar' = 'en') {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, testCourse([textObject('title', 'Hello', 'مرحبا')]), {
    language,
  });
  return { root, player };
}

describe('Player', () => {
  it('sets lang and dir on its root for the language', () => {
    const { root, player } = mount('ar');
    expect([root.lang, root.dir]).toEqual(['ar', 'rtl']);
    player.setLanguage('en');
    expect([root.lang, root.dir]).toEqual(['en', 'ltr']);
    player.destroy();
  });

  it('switches language without leaving the slide', () => {
    const { root, player } = mount('en');
    expect(root.querySelector('.haoua-stage')?.textContent).toBe('Hello');
    player.setLanguage('ar');
    expect(player.currentSlideIndex).toBe(0);
    expect(root.querySelector('.haoua-stage')?.textContent).toBe('مرحبا');
    player.destroy();
  });

  it('moves between slides and ignores slides that do not exist', () => {
    const { root, player } = mount();
    player.goToSlide(1);
    expect(root.querySelector('.haoua-slide')?.getAttribute('data-slide-id')).toBe('slide0000002');
    player.goToSlide(9);
    expect(player.currentSlideIndex).toBe(1);
    player.destroy();
  });

  it('starts on the requested slide', () => {
    const root = document.createElement('div');
    const player = new Player(root, testCourse(), { slideId: 'slide0000002' });
    expect(player.currentSlideIndex).toBe(1);
    player.destroy();
  });

  it('cleans up after itself', () => {
    const { root, player } = mount();
    player.destroy();
    expect(root.children.length).toBe(0);
    expect(root.classList.contains('haoua-player')).toBe(false);
  });
});
