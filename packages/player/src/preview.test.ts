import { afterEach, describe, expect, it, vi } from 'vitest';
import { type PreviewMessage, type PreviewStart, previewLaunch } from './preview';
import { testCourse } from './test-course';

// happy-dom runs the test as a top-level page, so window.parent is the window itself: what
// the frame posts to its parent lands in the postMessage spy.

const EDITOR = 'http://tauri.localhost';

function start(overrides: Partial<PreviewStart> = {}): PreviewStart {
  return {
    type: 'start',
    course: testCourse(),
    language: 'ar',
    slideId: null,
    assets: {},
    resume: null,
    ...overrides,
  };
}

/** Stops each launch's listeners after its test. */
const stops: Array<() => void> = [];

function launch() {
  const root = document.createElement('div');
  document.body.append(root);
  const sent: Array<{ message: PreviewMessage; origin: string }> = [];
  vi.spyOn(window, 'postMessage').mockImplementation((message: unknown, origin: unknown) => {
    sent.push({ message: message as PreviewMessage, origin: String(origin) });
  });
  stops.push(previewLaunch(root));
  const send = (data: PreviewStart, source: Window | null = window, origin = EDITOR) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
  return { root, sent, send };
}

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('preview mode', () => {
  it('waits for the course from the parent window and ignores anyone else', () => {
    const { root, sent, send } = launch();
    send(start(), null);
    expect(root.querySelector('.haoua-stage')).toBeNull();
    expect(sent).toEqual([]);
  });

  it('plays the course it is sent and reports back to the origin it came from', () => {
    const { root, sent, send } = launch();
    send(start());
    expect(root.querySelector('.haoua-stage')).not.toBeNull();
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(sent.every(({ origin }) => origin === EDITOR)).toBe(true);
    const methods = sent.flatMap(({ message }) =>
      message.type === 'call' ? [message.call.method] : [],
    );
    expect(methods).toContain('initialize');
    expect(methods).toContain('setResume');
    const slide = sent.find(({ message }) => message.type === 'slide')?.message;
    expect(slide).toMatchObject({ type: 'slide', language: 'ar' });

    // One run per page: a second course is ignored.
    const before = root.innerHTML;
    send(start({ language: 'en' }));
    expect(root.innerHTML).toBe(before);
  });

  it('asks the editor to restart on F5 and to close on Escape', () => {
    const { sent, send } = launch();
    send(start());
    sent.length = 0;
    const f5 = new KeyboardEvent('keydown', { key: 'F5', cancelable: true });
    window.dispatchEvent(f5);
    expect(f5.defaultPrevented).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F5', shiftKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(sent.map(({ message }) => message)).toEqual([
      { type: 'key', key: 'restartFromStart' },
      { type: 'key', key: 'restart' },
      { type: 'key', key: 'close' },
    ]);
  });
});
