import { describe, expect, it, vi } from 'vitest';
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

  it('names a dialect playing in a language’s place by its own tag (ADR 0053)', () => {
    const root = document.createElement('div');
    const course = testCourse([textObject('title', 'Hello', 'مرحبا')]);
    course.settings.languageTags = { ar: 'ar-AE' };
    const player = new Player(root, course, { language: 'ar' });
    expect([root.lang, root.dir]).toEqual(['ar-AE', 'rtl']);
    player.setLanguage('en');
    expect(root.lang).toBe('en');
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

  it('takes the course’s accent colour, and a light shade of it, for its own controls', () => {
    const root = document.createElement('div');
    const course = testCourse();
    course.settings.player.accent = '#0F766E';
    const player = new Player(root, course);
    expect(root.style.getPropertyValue('--haoua-accent')).toBe('#0F766E');
    expect(root.style.getPropertyValue('--haoua-accent-soft')).toMatch(/^#[0-9A-F]{6}$/i);
    player.destroy();
    expect(root.style.getPropertyValue('--haoua-accent')).toBe('');
  });

  it('cleans up after itself', () => {
    const { root, player } = mount();
    player.destroy();
    expect(root.children.length).toBe(0);
    expect(root.classList.contains('haoua-player')).toBe(false);
  });
});

describe('Player with triggers', () => {
  function interactive(onOpen: (url: string) => void = () => {}) {
    const course = testCourse(
      [
        textObject('why', 'Why it matters', 'لماذا'),
        { ...textObject('note', 'Hidden note', 'ملاحظة'), hiddenAtStart: true },
      ],
      [textObject('tip', 'Tip', 'تلميح')],
    );
    const base = course.slides[0]?.base;
    if (!base) throw new Error('fixture');
    base.triggers = [
      {
        id: 'show',
        enabled: true,
        event: { type: 'click', target: { kind: 'object', objectId: 'why' } },
        conditions: [],
        actions: [
          { type: 'showLayer', layerId: 'layer0000001' },
          { type: 'showObject', objectId: 'note' },
          { type: 'openUrl', url: { en: 'https://example.com', ar: '' } },
        ],
      },
      {
        id: 'end',
        enabled: true,
        event: { type: 'timelineEnd' },
        conditions: [],
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      },
    ];
    const root = document.createElement('div');
    document.body.append(root);
    return { root, player: new Player(root, course, { openUrl: onOpen }) };
  }

  it('runs click triggers on objects and shows the results', () => {
    const opened: string[] = [];
    const { root, player } = interactive((url) => opened.push(url));
    const why = root.querySelector<HTMLElement>('[data-object-id="why"]');
    expect(why?.getAttribute('role')).toBe('button');
    expect(root.querySelector<HTMLElement>('[data-layer-id="layer0000001"]')?.hidden).toBe(true);
    why?.click();
    expect(root.querySelector<HTMLElement>('[data-layer-id="layer0000001"]')?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('[data-object-id="note"]')?.hidden).toBe(false);
    expect(opened).toEqual(['https://example.com']);
    player.destroy();
  });

  it('lets the keyboard press clickable objects', () => {
    const { root, player } = interactive();
    const why = root.querySelector<HTMLElement>('[data-object-id="why"]');
    why?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(player.snapshot.visibleLayers).toEqual(['layer0000001']);
    player.destroy();
  });

  it('fires the timeline end after the slide duration', () => {
    vi.useFakeTimers();
    const { player } = interactive();
    vi.advanceTimersByTime(4999);
    expect(player.currentSlideIndex).toBe(0);
    vi.advanceTimersByTime(1);
    expect(player.currentSlideIndex).toBe(1);
    player.destroy();
    vi.useRealTimers();
  });

  it('goes back with Previous by default and tells the chrome what it can press', () => {
    const { player } = interactive();
    expect(player.canPress('previous')).toBe(false);
    player.goToSlide(1);
    expect(player.canPress('previous')).toBe(true);
    expect(player.canPress('next')).toBe(false);
    player.press('previous');
    expect(player.currentSlideIndex).toBe(0);
    player.destroy();
  });
});
