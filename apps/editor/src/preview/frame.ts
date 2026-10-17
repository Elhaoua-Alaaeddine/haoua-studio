import { MockAdapter } from '@haoua/lms';
import { Player } from '@haoua/player';
import '@haoua/player/fonts.css';
import '@haoua/player/player.css';
import './frame.css';
import type { FrameMessage, StartMessage } from './protocol';
import { PREVIEW_RESUME_LIMIT } from './protocol';

/**
 * The preview page (preview.html) inside the editor's preview frame. It plays the course with
 * the published player and a mock LMS, and tells the editor every LMS call, the slide shown
 * and any link the course tries to open. One page plays once: the editor restarts with a new
 * frame, so every run starts as a fresh browser page would.
 */
const origin = window.location.origin;
const post = (message: FrameMessage) => window.parent.postMessage(message, origin);
let started = false;

window.addEventListener('message', (event: MessageEvent<StartMessage>) => {
  if (event.source !== window.parent || event.origin !== origin) return;
  const root = document.getElementById('haoua-course');
  if (event.data?.type !== 'start' || started || !root) return;
  started = true;
  start(root, event.data);
});

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'F5') {
    // A browser would reload the whole editor.
    event.preventDefault();
    post({ type: 'key', key: event.shiftKey ? 'restart' : 'restartFromStart' });
  } else if (event.key === 'Escape' && !event.defaultPrevented) {
    // Escape closes the player's own menu or question first.
    if (!document.querySelector('dialog[open]')) post({ type: 'key', key: 'close' });
  }
});

function start(root: HTMLElement, message: StartMessage): void {
  const { course, assets } = message;
  const lms: MockAdapter = new MockAdapter(
    { resume: message.resume, limit: PREVIEW_RESUME_LIMIT },
    (call) => post({ type: 'call', call, resume: lms.resume, errors: [...lms.errors] }),
  );
  const player = new Player(root, course, {
    ...(message.language ? { language: message.language } : {}),
    ...(message.slideId ? { slideId: message.slideId } : {}),
    assetUrl: (key) => assets[key] ?? '',
    openUrl: (url) => post({ type: 'openUrl', url }),
    lms,
  });
  let shown = '';
  const sync = () => {
    const language = player.currentLanguage;
    // Keep <html lang dir> in step, as a published package does.
    document.documentElement.lang = language;
    document.documentElement.dir = course.settings.textDirection[language];
    const slide = course.slides[player.currentSlideIndex];
    if (slide && `${slide.id}/${language}` !== shown) {
      shown = `${slide.id}/${language}`;
      post({ type: 'slide', slideId: slide.id, language });
    }
  };
  sync();
  player.subscribe(sync);
}
