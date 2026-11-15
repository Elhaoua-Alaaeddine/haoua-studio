import type { Course, CourseObject, VideoObject } from '@haoua/course-format';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Player } from './player';
import { objectCommon, testCourse, textObject } from './test-course';

// Video in the player (stage Y, ADR 0030). The test DOM's video element plays and pauses
// without decoding anything: these tests check what the player asks of it, and when.

const players: Player[] = [];
afterEach(() => {
  for (const player of players.splice(0)) player.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function video(id: string, change: Partial<VideoObject> = {}): VideoObject {
  return {
    ...objectCommon(id),
    type: 'video',
    media: { base: 'talk.mp4', ar: 'talk-ar.mp4' },
    poster: { base: 'talk.png' },
    fit: 'contain',
    start: 'timeline',
    muted: false,
    captions: {
      en: [
        { atMs: 0, endMs: 1500, lines: ['Phishing emails pretend'] },
        { atMs: 1500, endMs: 3000, lines: ['to be someone you trust.'] },
      ],
      ar: [{ atMs: 0, endMs: 3000, lines: ['رسائل التصيّد'] }],
    },
    altText: { en: 'A colleague explains phishing', ar: 'زميل يشرح التصيّد' },
    ...change,
  };
}

function button(id: string): CourseObject {
  const text = textObject(id, id, id) as Extract<CourseObject, { type: 'text' }>;
  return { ...text, type: 'button', style: { ...text.style, fill: '#1E40AF' } } as CourseObject;
}

const file = (key: string, durationMs: number) => ({
  key,
  sha256: key,
  ext: 'mp4',
  mime: 'video/mp4',
  bytes: 1000,
  name: key,
  durationMs,
});

/**
 * A 10 s slide. "talk" plays with the timeline from 1 s and is 4 s long (6 s in Arabic);
 * "extra" waits for the "play" button and stops with "stop"; "aside" is on the layer.
 */
function course(change: (course: Course) => void = () => {}): Course {
  const result = testCourse(
    [
      video('talk', { timeline: { startMs: 1000, endMs: null } }),
      video('extra', { start: 'trigger', media: { base: 'extra.mp4' } }),
      button('play'),
      button('stop'),
    ],
    [video('aside', { start: 'trigger', media: { base: 'extra.mp4' } })],
  );
  const slide = result.slides[0];
  if (!slide) throw new Error('no slide');
  slide.durationMs = 10_000;
  result.assets = [file('talk.mp4', 4000), file('talk-ar.mp4', 6000), file('extra.mp4', 2000)];
  const click = (objectId: string) => ({
    type: 'click' as const,
    target: { kind: 'object' as const, objectId },
  });
  slide.base.triggers = [
    {
      id: 't1',
      enabled: true,
      event: click('play'),
      conditions: [],
      actions: [{ type: 'playMedia', objectId: 'extra' }],
    },
    {
      id: 't2',
      enabled: true,
      event: click('stop'),
      conditions: [],
      actions: [{ type: 'stopMedia', objectId: 'extra' }],
    },
  ];
  change(result);
  return result;
}

function mount(language: 'en' | 'ar' = 'en', change?: (course: Course) => void) {
  vi.useFakeTimers();
  const root = document.createElement('div');
  document.body.append(root);
  const player = new Player(root, course(change), { language, assetUrl: (key) => `media/${key}` });
  players.push(player);
  const element = (id: string) =>
    root.querySelector<HTMLVideoElement>(`video[data-object-id="${id}"]`) as HTMLVideoElement;
  const click = (id: string) =>
    root.querySelector<HTMLElement>(`[data-object-id="${id}"]`)?.click();
  /** The video reaching `seconds`, as a playing one reports it. */
  const reach = (id: string, seconds: number) => {
    element(id).currentTime = seconds;
    element(id).dispatchEvent(new Event('timeupdate'));
  };
  const captions = () => root.querySelector<HTMLElement>('.haoua-captions')?.textContent;
  return { root, player, element, click, reach, captions };
}

describe('a video on the slide', () => {
  it('is the browser’s video without its controls, named by its alt text, with its poster', () => {
    const { element } = mount();
    const talk = element('talk');
    expect(talk.getAttribute('src')).toBe('media/talk.mp4');
    expect(talk.getAttribute('poster')).toBe('media/talk.png');
    expect(talk.hasAttribute('controls')).toBe(false);
    expect(talk.getAttribute('aria-label')).toBe('A colleague explains phishing');
    expect(talk.style.objectFit).toBe('contain');
  });

  it('plays the language’s own version', () => {
    const { element } = mount('ar');
    expect(element('talk').getAttribute('src')).toBe('media/talk-ar.mp4');
    expect(element('talk').getAttribute('aria-label')).toBe('زميل يشرح التصيّد');
  });
});

describe('a video that plays with the timeline', () => {
  it('starts at its place on the timeline, at the learner’s volume', () => {
    const { player, element } = mount();
    player.setVolume(0.4);
    vi.advanceTimersByTime(999);
    expect(element('talk').paused).toBe(true);
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(false);
    expect(element('talk').volume).toBe(0.4);
    // The one waiting for a trigger doesn't.
    expect(element('extra').paused).toBe(true);
  });

  it('follows the seekbar: part-way in, or on its last frame once it is over', () => {
    const { player, element } = mount('en', (built) => {
      built.settings.player.seekbar = 'free';
    });
    vi.advanceTimersByTime(1);
    player.seek(3000);
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(false);
    expect(element('talk').currentTime).toBe(2);
    player.seek(8000);
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(true);
    expect(element('talk').currentTime).toBe(4);
    // Back before it starts: it waits again, then plays from its start.
    player.seek(500);
    vi.advanceTimersByTime(499);
    expect(element('talk').paused).toBe(true);
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(false);
    expect(element('talk').currentTime).toBe(0);
  });

  it('stops with the learner’s pause and carries on from the same moment', () => {
    const { player, element } = mount();
    vi.advanceTimersByTime(2500);
    // Its own clock runs a moment behind the timeline's, as a real video's does while it loads.
    element('talk').currentTime = 1.38;
    player.pause();
    expect(element('talk').paused).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(element('talk').paused).toBe(true);
    player.play();
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(false);
    // From its own frame: it isn't moved to the timeline's 1.5 s, which would make it jump.
    expect(element('talk').currentTime).toBe(1.38);
  });

  it('shows the frame the seekbar is moved to while paused, and plays on from it', () => {
    const { player, element } = mount('en', (built) => {
      built.settings.player.seekbar = 'free';
    });
    vi.advanceTimersByTime(1500);
    player.pause();
    player.seek(3000);
    expect(element('talk').paused).toBe(true);
    expect(element('talk').currentTime).toBe(2);
    player.play();
    vi.advanceTimersByTime(1);
    expect(element('talk').paused).toBe(false);
    expect(element('talk').currentTime).toBe(2);
  });

  it('keeps its moment through a language switch, in the other language’s file', () => {
    const { player, element } = mount();
    vi.advanceTimersByTime(3000);
    player.setLanguage('ar');
    vi.advanceTimersByTime(1);
    expect(element('talk').getAttribute('src')).toBe('media/talk-ar.mp4');
    expect(element('talk').paused).toBe(false);
    expect(element('talk').currentTime).toBe(2);
  });
});

describe('captions', () => {
  it('follow the video, in the caption strip, in the learner’s language', () => {
    const { root, player, reach, captions } = mount();
    expect(player.hasCaptions).toBe(true);
    root.querySelector<HTMLButtonElement>('.haoua-cc')?.click();
    vi.advanceTimersByTime(1000);
    reach('talk', 0.2);
    expect(captions()).toBe('Phishing emails pretend');
    reach('talk', 1.6);
    expect(captions()).toBe('to be someone you trust.');
    reach('talk', 3.5);
    expect(captions()).toBe('');
    player.setLanguage('ar');
    vi.advanceTimersByTime(1);
    reach('talk', 1);
    expect(captions()).toBe('رسائل التصيّد');
  });
});

describe('play media and stop media', () => {
  it('play a video from its start, and stop it back at its start', () => {
    const { element, click } = mount();
    vi.advanceTimersByTime(1);
    click('play');
    expect(element('extra').paused).toBe(false);
    element('extra').currentTime = 1.2;
    click('stop');
    expect(element('extra').paused).toBe(true);
    expect(element('extra').currentTime).toBe(0);
  });

  it('a video a trigger started stops with the learner’s pause and carries on with Play', () => {
    const { player, element, click } = mount();
    vi.advanceTimersByTime(1);
    click('play');
    element('extra').currentTime = 0.8;
    player.pause();
    expect(element('extra').paused).toBe(true);
    player.play();
    expect(element('extra').paused).toBe(false);
    expect(element('extra').currentTime).toBe(0.8);
  });

  it('asked to play while paused, ends the pause', () => {
    const { player, element, click } = mount();
    vi.advanceTimersByTime(1);
    player.pause();
    click('play');
    expect(player.paused).toBe(false);
    expect(element('extra').paused).toBe(false);
  });
});

describe('when a video finishes', () => {
  it('runs its triggers, such as going to the next slide; stopping it doesn’t', () => {
    const { player, element, click } = mount('en', (built) => {
      built.slides[0]?.base.triggers.push({
        id: 't3',
        enabled: true,
        event: { type: 'mediaEnd', objectId: 'extra' },
        conditions: [],
        actions: [{ type: 'jumpToSlide', target: { kind: 'next' } }],
      });
    });
    vi.advanceTimersByTime(1);
    click('play');
    click('stop');
    element('extra').dispatchEvent(new Event('pause'));
    expect(player.currentSlideIndex).toBe(0);
    // Another video ending is not this one.
    element('talk').dispatchEvent(new Event('ended'));
    expect(player.currentSlideIndex).toBe(0);
    click('play');
    element('extra').dispatchEvent(new Event('ended'));
    expect(player.currentSlideIndex).toBe(1);
  });
});

describe('a browser that blocks sound', () => {
  const activation = (active: boolean | undefined) =>
    Object.defineProperty(navigator, 'userActivation', {
      configurable: true,
      value: active === undefined ? undefined : { hasBeenActive: active },
    });

  it('keeps a video with sound behind the Start overlay, and plays it from the start after', () => {
    activation(false);
    try {
      const { root, player, element } = mount();
      expect(player.waitingToStart).toBe(true);
      expect(player.canPause).toBe(false);
      vi.advanceTimersByTime(5000);
      expect(element('talk').paused).toBe(true);
      activation(true);
      root.querySelector<HTMLButtonElement>('.haoua-start-button')?.click();
      expect(player.waitingToStart).toBe(false);
      vi.advanceTimersByTime(1000);
      expect(element('talk').paused).toBe(false);
    } finally {
      activation(undefined);
    }
  });

  it('doesn’t hold up a slide whose video is silent', () => {
    activation(false);
    try {
      const { player } = mount('en', (built) => {
        for (const object of built.slides[0]?.base.objects ?? []) {
          if (object.type === 'video') object.muted = true;
        }
      });
      expect(player.waitingToStart).toBe(false);
    } finally {
      activation(undefined);
    }
  });
});

describe('sound', () => {
  it('lowers the music while a video with sound plays, and not for a silent one', () => {
    class Music extends EventTarget {
      static made: Music[] = [];
      dataset: Record<string, string> = {};
      volume = 1;
      loop = false;
      preload = '';
      paused = true;
      constructor(readonly src: string) {
        super();
        Music.made.push(this);
      }
      play() {
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    }
    vi.stubGlobal('Audio', Music);
    try {
      const { player, element } = mount('en', (built) => {
        built.settings.music = { asset: 'music.mp3', volume: 0.5, duck: true };
        const silent = built.slides[0]?.base.objects[1];
        if (silent?.type === 'video') silent.muted = true;
      });
      const music = Music.made[0];
      vi.advanceTimersByTime(1);
      player.setVolume(1);
      expect(music?.volume).toBe(0.5);
      element('extra').dispatchEvent(new Event('playing'));
      expect(music?.volume).toBe(0.5);
      element('talk').dispatchEvent(new Event('playing'));
      expect(music?.volume).toBeLessThan(0.5);
      element('talk').dispatchEvent(new Event('pause'));
      expect(music?.volume).toBe(0.5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
