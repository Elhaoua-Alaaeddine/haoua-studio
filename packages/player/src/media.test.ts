import type { Course } from '@haoua/course-format';
import { MockAdapter } from '@haoua/lms';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { courseExpired, Player } from './player';
import { decodePlayed, decodeResume, encodePlayed, encodeResume } from './runtime/resume';
import { testCourse, textObject } from './test-course';

// Music, volume, the seekbar and the expiry date (stage U, ADR 0025).

class FakeAudio extends EventTarget {
  static made: FakeAudio[] = [];
  readonly dataset: Record<string, string> = {};
  paused = true;
  volume = 1;
  loop = false;
  preload = '';
  plays = 0;
  constructor(readonly src: string) {
    super();
    FakeAudio.made.push(this);
  }
  play(): Promise<void> {
    this.paused = false;
    this.plays++;
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
}

const music = () => FakeAudio.made.find((audio) => 'music' in audio.dataset);

beforeEach(() => {
  FakeAudio.made = [];
  vi.stubGlobal('Audio', FakeAudio);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function withMusic(change?: (course: Course) => void): Course {
  const course = testCourse([textObject('t1', 'Hello', 'مرحبا')]);
  course.settings.music = { asset: 'music.mp3', volume: 0.5, duck: true };
  change?.(course);
  return course;
}

describe('the course’s music', () => {
  it('starts with the first click, loops, and carries on across slides', async () => {
    const root = document.createElement('div');
    const player = new Player(root, withMusic());
    const track = music();
    expect(track?.loop).toBe(true);
    expect(track?.paused).toBe(true);
    root.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    expect(track?.paused).toBe(false);
    expect(track?.volume).toBeCloseTo(0.5);
    player.goToSlide(1);
    player.goToSlide(0);
    // The same track, played once: never restarted.
    expect(FakeAudio.made.filter((audio) => 'music' in audio.dataset)).toHaveLength(1);
    expect(track?.plays).toBe(1);
    player.destroy();
  });

  it('goes down while a voiceover plays, and back up after', async () => {
    const root = document.createElement('div');
    const player = new Player(root, withMusic());
    root.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    const voice = new FakeAudio('voice.mp3');
    // A voiceover, as the player plays one.
    (player as unknown as { narrating: Set<FakeAudio> }).narrating.add(voice);
    (player as unknown as { applyVolumes(): void }).applyVolumes();
    expect(music()?.volume).toBeCloseTo(0.15);
    (player as unknown as { narrating: Set<FakeAudio> }).narrating.clear();
    player.setVolume(0.5);
    expect(music()?.volume).toBeCloseTo(0.25);
    player.destroy();
  });

  it('muting holds for the rest of the course and comes back on resume', async () => {
    const course = withMusic();
    const root = document.createElement('div');
    const player = new Player(root, course);
    root.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    player.toggleMusic();
    expect(music()?.paused).toBe(true);
    expect(player.musicMuted).toBe(true);
    const saved = decodeResume(course, encodeResume(course, player.snapshot));
    expect(saved?.musicMuted).toBe(true);
    player.destroy();
  });

  it('has a mute button only when the course has music', () => {
    const root = document.createElement('div');
    const player = new Player(root, withMusic());
    expect(root.querySelector<HTMLElement>('.haoua-music')?.hidden).toBe(false);
    player.destroy();
    const plain = document.createElement('div');
    const other = new Player(plain, testCourse([textObject('t1', 'Hello', 'مرحبا')]));
    expect(plain.querySelector<HTMLElement>('.haoua-music')?.hidden).toBe(true);
    other.destroy();
  });
});

describe('the seekbar', () => {
  it('moves only once the slide has played through, unless it is free', () => {
    vi.useFakeTimers();
    const course = testCourse([
      { ...textObject('early', 'Early', 'مبكر'), timeline: { startMs: 0, endMs: null } },
      { ...textObject('late', 'Late', 'متأخر'), timeline: { startMs: 3000, endMs: null } },
    ]);
    const root = document.createElement('div');
    const player = new Player(root, course);
    vi.advanceTimersByTime(1000);
    expect(player.slidePosition).toMatchObject({ atMs: 1000, durationMs: 5000, canSeek: false });
    player.seek(4000);
    expect(player.slidePosition.atMs).toBe(1000);
    vi.advanceTimersByTime(4000);
    expect(player.slidePosition.canSeek).toBe(true);
    player.seek(500);
    vi.advanceTimersByTime(1);
    const late = root.querySelector<HTMLElement>('[data-object-id="late"]');
    expect(late?.hidden).toBe(true);
    player.seek(3500);
    expect(late?.hidden).toBe(false);
    player.destroy();
  });

  it('is free from the start when the course says so', () => {
    vi.useFakeTimers();
    const course = testCourse([textObject('t1', 'Hello', 'مرحبا')]);
    course.settings.player.seekbar = 'free';
    const root = document.createElement('div');
    const player = new Player(root, course);
    vi.advanceTimersByTime(1);
    expect(player.slidePosition.canSeek).toBe(true);
    const seekbar = root.querySelector<HTMLInputElement>('.haoua-seekbar');
    expect(seekbar?.getAttribute('aria-label')).toBe('Position in the slide');
    player.setLanguage('ar');
    expect(root.querySelector<HTMLInputElement>('.haoua-seekbar')?.dir).toBe('rtl');
    player.destroy();
  });
});

describe('played slides', () => {
  it('come back on resume, as a short bitset over the visited ones', () => {
    vi.useFakeTimers();
    const course = testCourse([textObject('t1', 'Hello', 'مرحبا')]);
    const root = document.createElement('div');
    const player = new Player(root, course);
    vi.advanceTimersByTime(5001);
    expect(player.slidePosition.canSeek).toBe(true);
    const saved = encodeResume(course, player.snapshot);
    const back = decodeResume(course, saved);
    expect(back?.played).toEqual([course.slides[0]?.id]);
    player.destroy();
    // A resumed course: the seekbar moves at once on a slide finished before.
    const again = new Player(document.createElement('div'), course, {
      lms: new MockAdapter({ resume: saved }),
      // Straight back in, without the bar's resume question.
      chrome: false,
    });
    vi.advanceTimersByTime(1);
    expect(again.slidePosition.canSeek).toBe(true);
    again.destroy();
  });

  it('pack four slides to a hexadecimal digit', () => {
    const visited = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(encodePlayed(visited, ['a', 'd', 'e'])).toBe('91');
    expect(encodePlayed(visited, [])).toBe('');
    expect(decodePlayed(visited, '91')).toEqual(['a', 'd', 'e']);
    expect(decodePlayed(visited, 'zz')).toEqual([]);
  });
});

describe('the expiry date', () => {
  it('is checked against the learner’s own clock: the last day still works', () => {
    const course = testCourse([]);
    course.settings.expiresOn = '2026-12-31';
    expect(courseExpired(course, new Date(2026, 11, 31, 23, 59))).toBe(false);
    expect(courseExpired(course, new Date(2027, 0, 1, 0, 1))).toBe(true);
    delete course.settings.expiresOn;
    expect(courseExpired(course, new Date(2099, 0, 1))).toBe(false);
  });

  it('after it, says so in both languages and never talks to the LMS', () => {
    const course = testCourse([textObject('t1', 'Hello', 'مرحبا')]);
    course.settings.expiresOn = '2026-01-31';
    const lms = new MockAdapter({ resume: 'whatever was saved' });
    const root = document.createElement('div');
    const player = new Player(root, course, {
      lms,
      language: 'ar',
      now: () => new Date(2026, 1, 1),
    });
    const message = root.querySelector('.haoua-expired');
    expect(message?.getAttribute('role')).toBe('alert');
    const lines = [...(message?.querySelectorAll('p') ?? [])];
    expect(lines.map((line) => [line.lang, line.dir])).toEqual([
      ['ar', 'rtl'],
      ['en', 'ltr'],
    ]);
    expect(lines[1]?.textContent).toBe(
      'This course is no longer available. Contact your administrator.',
    );
    expect(root.querySelector('.haoua-stage')).toBeNull();
    expect(lms.calls).toEqual([]);
    player.destroy();
    expect(lms.calls).toEqual([]);
  });
});
