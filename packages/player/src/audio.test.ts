import type { AudioClip, Course, CourseObject } from '@haoua/course-format';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { testCourse, textObject } from './test-course';

// Voiceovers and captions in the player (stage N). The browser's audio is replaced by a
// stand-in that records what was asked of it: these tests never make or play any sound.

class FakeAudio {
  static made: FakeAudio[] = [];
  static refuse = false;
  readonly dataset: Record<string, string> = {};
  paused = true;
  constructor(readonly src: string) {
    FakeAudio.made.push(this);
  }
  play(): Promise<void> {
    if (FakeAudio.refuse) {
      return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
    }
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
}

function setActivation(active: boolean | undefined) {
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    value: active === undefined ? undefined : { hasBeenActive: active },
  });
}

beforeEach(() => {
  FakeAudio.made = [];
  FakeAudio.refuse = false;
  vi.stubGlobal('Audio', FakeAudio);
  setActivation(true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setActivation(undefined);
});

const clip = (language: 'en' | 'ar', durationMs: number, second: number): AudioClip => ({
  id: `clip${language}`,
  name: `S01_01-02_${language}.mp3`,
  language,
  asset: `${language}.mp3`,
  startMs: 1000,
  durationMs,
  segments: [
    { code: 'S01_01', atMs: 0 },
    { code: 'S01_02', atMs: second },
  ],
  captions: [
    { atMs: 0, endMs: second, lines: [`${language} one`] },
    { atMs: second, endMs: durationMs, lines: [`${language} two`] },
  ],
});

function voicedCourse(objects: CourseObject[] = []): Course {
  const course = testCourse(objects);
  const slide = course.slides[0];
  if (!slide) throw new Error('no slide');
  slide.base.audio = [clip('en', 4000, 2000), clip('ar', 7000, 4000)];
  return course;
}

const captions = (root: HTMLElement) => root.querySelector<HTMLElement>('.haoua-captions');

describe('voiceovers', () => {
  it('play each language’s clip at its time on the timeline', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const player = new Player(root, voicedCourse(), { assetUrl: (key) => `media/${key}` });
    vi.advanceTimersByTime(999);
    expect(FakeAudio.made).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(FakeAudio.made.map((sound) => [sound.src, sound.paused])).toEqual([
      ['media/en.mp3', false],
    ]);
    // A new slide stops it.
    player.goToSlide(1);
    expect(FakeAudio.made[0]?.paused).toBe(true);
    player.destroy();
  });

  it('wait behind the Start overlay until the learner clicks, then play from the start', () => {
    vi.useFakeTimers();
    setActivation(false);
    const root = document.createElement('div');
    const player = new Player(root, voicedCourse(), { language: 'ar' });
    const start = root.querySelector<HTMLButtonElement>('.haoua-start-button');
    expect(start?.textContent).toBe('ابدأ');
    expect(start?.lang).toBe('ar');
    expect(player.waitingToStart).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(FakeAudio.made).toEqual([]);
    start?.click();
    expect(root.querySelector('.haoua-start')).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(FakeAudio.made.map((sound) => sound.src)).toEqual(['assets/ar.mp3']);
    player.destroy();
  });

  it('show the Start overlay when the browser refuses to play after all', async () => {
    vi.useFakeTimers();
    FakeAudio.refuse = true;
    const root = document.createElement('div');
    const player = new Player(root, voicedCourse());
    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => expect(player.waitingToStart).toBe(true));
    expect(root.querySelector('.haoua-start-button')).not.toBeNull();
    player.destroy();
  });

  it('leave courses without sound alone', () => {
    setActivation(false);
    const root = document.createElement('div');
    const player = new Player(root, testCourse([textObject('t', 'Hi', 'مرحبا')]));
    expect(player.waitingToStart).toBe(false);
    expect(root.querySelector<HTMLElement>('.haoua-cc')?.hidden).toBe(true);
    player.destroy();
  });

  it('carry on from the segment being heard when the learner switches language', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const player = new Player(root, voicedCourse());
    // 1 s of silence, then the English clip; its second segment starts at 3 s.
    vi.advanceTimersByTime(3200);
    player.setLanguage('ar');
    vi.advanceTimersByTime(1);
    const arabic = FakeAudio.made.at(-1);
    // The Arabic second segment is 4 s into its clip.
    expect(arabic?.src).toBe('assets/ar.mp3#t=4.000');
    expect(FakeAudio.made[0]?.paused).toBe(true);
    player.destroy();
  });
});

describe('captions', () => {
  it('show under the slide, in the language heard, while CC is on', () => {
    vi.useFakeTimers();
    const root = document.createElement('div');
    const player = new Player(root, voicedCourse());
    const cc = root.querySelector<HTMLButtonElement>('.haoua-cc');
    expect(cc?.hidden).toBe(false);
    expect(cc?.getAttribute('aria-label')).toBe('Captions');
    expect(cc?.getAttribute('aria-pressed')).toBe('false');
    vi.advanceTimersByTime(1500);
    expect(captions(root)?.hidden).toBe(true);
    cc?.click();
    expect(cc?.getAttribute('aria-pressed')).toBe('true');
    expect(captions(root)?.hidden).toBe(false);
    expect(captions(root)?.textContent).toBe('en one');
    vi.advanceTimersByTime(2000);
    expect(captions(root)?.textContent).toBe('en two');
    vi.advanceTimersByTime(2000);
    expect(captions(root)?.hidden).toBe(true);
    // In Arabic, from the segment being heard: its caption, right to left.
    player.setLanguage('ar');
    vi.advanceTimersByTime(1);
    expect(captions(root)?.textContent).toBe('ar two');
    expect(captions(root)?.lang).toBe('ar');
    expect(captions(root)?.dir).toBe('rtl');
    player.destroy();
  });
});

describe('timing tied to the voiceover', () => {
  it('starts an object with its segment, in each language', () => {
    vi.useFakeTimers();
    const box = {
      ...textObject('point', 'Check the sender.', 'تحقّق من المرسل.'),
      timeline: { startMs: 0, endMs: null },
      startsWith: { segment: 'S01_02', offsetMs: 0 },
    } as CourseObject;
    const hidden = (root: HTMLElement) =>
      root.querySelector<HTMLElement>('[data-object-id="point"]')?.hidden;

    const english = document.createElement('div');
    const en = new Player(english, voicedCourse([box]));
    vi.advanceTimersByTime(2999);
    expect(hidden(english)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(hidden(english)).toBe(false);
    en.destroy();

    const arabic = document.createElement('div');
    const ar = new Player(arabic, voicedCourse([box]), { language: 'ar' });
    vi.advanceTimersByTime(3000);
    expect(hidden(arabic)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(hidden(arabic)).toBe(false);
    ar.destroy();
  });
});
