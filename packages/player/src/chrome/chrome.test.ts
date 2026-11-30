import type { Course } from '@haoua/course-format';
import { describe, expect, it } from 'vitest';
import { Player } from '../player';
import { testCourse } from '../test-course';

function mount(course: Course = testCourse(), language: 'en' | 'ar' = 'en') {
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course, { language, assetUrl: (key) => `files/${key}` });
  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector) as T;
  return { root, player, $ };
}

function withNextTrigger(course: Course): Course {
  const first = course.slides[0];
  if (first) {
    first.base.triggers.push({
      id: 'next',
      enabled: true,
      event: { type: 'click', target: { kind: 'player', button: 'next' } },
      conditions: [],
      actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
    });
  }
  return course;
}

describe('player chrome', () => {
  it('labels everything in the current language and mirrors for Arabic', () => {
    const { player, $ } = mount();
    expect($('.haoua-bar').getAttribute('aria-label')).toBe('Course controls');
    expect($('.haoua-next').textContent).toBe('Next');
    expect($('.haoua-language').textContent).toBe('العربية');
    expect($('.haoua-language').lang).toBe('ar');
    $('.haoua-language').click();
    expect(player.currentLanguage).toBe('ar');
    expect($('.haoua-bar').dir).toBe('rtl');
    expect($('.haoua-next').textContent).toBe('التالي');
    expect($('.haoua-previous').textContent).toBe('السابق');
    expect($('.haoua-language').textContent).toBe('English');
    player.destroy();
  });

  it('uses the course’s own labels where it has them', () => {
    const course = testCourse();
    course.settings.labels.ar = { next: 'متابعة' };
    const { player, $ } = mount(course, 'ar');
    expect($('.haoua-next').textContent).toBe('متابعة');
    expect($('.haoua-previous').textContent).toBe('السابق');
    player.destroy();
  });

  it('enables Next only when a trigger handles it, and shows Submit only when one does', () => {
    const plain = mount();
    expect(plain.$<HTMLButtonElement>('.haoua-next').disabled).toBe(true);
    expect(plain.$('.haoua-submit').hidden).toBe(true);
    plain.player.destroy();

    const { player, $ } = mount(withNextTrigger(testCourse()));
    const next = $<HTMLButtonElement>('.haoua-next');
    expect(next.disabled).toBe(false);
    expect($<HTMLButtonElement>('.haoua-previous').disabled).toBe(true);
    next.click();
    expect(player.currentSlideIndex).toBe(1);
    expect($<HTMLButtonElement>('.haoua-previous').disabled).toBe(false);
    player.destroy();
  });

  it('reports progress, in Arabic-Indic digits when the course uses them', () => {
    const course = testCourse();
    course.settings.numerals = 'arab';
    const { player, $ } = mount(course, 'ar');
    const progress = $('.haoua-progress');
    expect(progress.getAttribute('aria-valuenow')).toBe('1');
    expect(progress.getAttribute('aria-valuemax')).toBe('2');
    expect(progress.getAttribute('aria-valuetext')).toBe('الشريحة ١ من ٢');
    expect($('.haoua-counter').textContent).toBe('١ / ٢');
    expect($('.haoua-progress-fill').style.inlineSize).toBe('50%');
    player.destroy();
  });

  it('lists slides in the menu, marks the current one and jumps on click', () => {
    const { player, $, root } = mount();
    $('.haoua-menu-button').click();
    const items = [...root.querySelectorAll<HTMLButtonElement>('.haoua-menu-item')];
    // The slides, then the accessibility statement (ADR 0042).
    expect(items.map((item) => item.textContent)).toEqual(['1One', '2Two', 'Accessibility']);
    expect(items[0]?.getAttribute('aria-current')).toBe('page');
    expect($('.haoua-menu-title').textContent).toBe('Test');
    items[1]?.click();
    expect(player.currentSlideIndex).toBe(1);
    player.destroy();
  });

  it('keeps unvisited slides closed when navigation is restricted', () => {
    const course = testCourse();
    course.settings.player.restrictedNavigation = true;
    const { player, root } = mount(course);
    const items = [...root.querySelectorAll<HTMLButtonElement>('.haoua-menu-item')];
    expect(items.map((item) => item.disabled)).toEqual([false, true, false]);
    player.destroy();
  });

  it('shows the course logo for the language', () => {
    const course = testCourse();
    course.settings.logo = { base: 'logo.png', ar: 'logo-ar.png' };
    const { player, $ } = mount(course, 'ar');
    expect($<HTMLImageElement>('.haoua-menu-logo').getAttribute('src')).toBe('files/logo-ar.png');
    expect($('.haoua-menu-logo').hidden).toBe(false);
    player.destroy();
  });

  it('hides the menu button and progress when the course turns them off', () => {
    const course = testCourse();
    course.settings.player.showMenu = false;
    course.settings.player.showProgress = false;
    const { player, $ } = mount(course);
    expect($('.haoua-menu-button').hidden).toBe(true);
    expect($('.haoua-progress').hidden).toBe(true);
    player.destroy();
  });
});
