import { type Course, type Language, languageTag } from '@haoua/course-format';
import { MockAdapter, type MockCall } from '@haoua/lms';
import { Player } from './player';
import { authoredSlideId } from './runtime/draw';

/**
 * Preview mode (ADR 0010). The editor shows its preview in a frame that loads this bundle
 * from an origin of its own, fully sandboxed. The two talk only by message.
 */

/** What the editor sends once the frame has loaded: the course as it is now, and where to start. */
export interface PreviewStart {
  type: 'start';
  course: Course;
  /**
   * Starting language, English, Arabic or an added language's id (ADR 0053); null lets the
   * player choose, as a returning learner gets theirs back.
   */
  language: string | null;
  /** Starting slide; null for the first. */
  slideId: string | null;
  /**
   * Picture files by asset key, for pages that can't load them from their own address (the
   * editor's in-memory platform). Pictures missing here load from `assets/<key>`.
   */
  assets: Record<string, Blob>;
  /** Resume data from the run before, to play as a returning learner. */
  resume: string | null;
}

/** What the frame tells the editor. */
export type PreviewMessage =
  /** An LMS call, with the resume data and problems after it. */
  | { type: 'call'; call: MockCall; resume: string | null; errors: string[] }
  /** The slide on screen, after every change of slide or language. */
  | { type: 'slide'; slideId: string; language: Language; languageId: string }
  /** The course asked to open a link; the preview doesn't follow it. */
  | { type: 'openUrl'; url: string }
  /** Keys the preview handles itself: F5 restarts, Escape closes. */
  | { type: 'key'; key: 'restart' | 'restartFromStart' | 'close' };

/**
 * Resume data longer than this doesn't fit SCORM 1.2, the stricter of the standards Haoua
 * publishes, so the preview warns past it.
 */
export const PREVIEW_RESUME_LIMIT = 4096;

/**
 * Waits for the course from the parent window, then plays it once with a mock LMS, reporting
 * every call, the slide shown and any link back to the parent. The page's own origin is
 * opaque, so replies go to the origin the course came from. Returns a function that stops
 * listening (tests).
 */
export function previewLaunch(root: HTMLElement): () => void {
  let parentOrigin: string | null = null;
  const post = (message: PreviewMessage) => {
    if (parentOrigin) window.parent.postMessage(message, parentOrigin);
  };

  const onMessage = (event: MessageEvent<PreviewStart>) => {
    if (event.source !== window.parent || parentOrigin || event.data?.type !== 'start') return;
    parentOrigin = event.origin === 'null' ? '*' : event.origin;
    play(root, event.data, post);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'F5') {
      // A browser would reload the page, and the editor around it.
      event.preventDefault();
      post({ type: 'key', key: event.shiftKey ? 'restart' : 'restartFromStart' });
    } else if (event.key === 'Escape' && !event.defaultPrevented) {
      // Escape closes the player's own menu or question first.
      if (!document.querySelector('dialog[open]')) post({ type: 'key', key: 'close' });
    }
  };

  window.addEventListener('message', onMessage);
  window.addEventListener('keydown', onKey);
  return () => {
    window.removeEventListener('message', onMessage);
    window.removeEventListener('keydown', onKey);
  };
}

function play(
  root: HTMLElement,
  message: PreviewStart,
  post: (message: PreviewMessage) => void,
): Player {
  const { course } = message;
  const urls = new Map(
    Object.entries(message.assets ?? {}).map(([key, file]) => [key, URL.createObjectURL(file)]),
  );
  const lms: MockAdapter = new MockAdapter(
    { resume: message.resume, limit: PREVIEW_RESUME_LIMIT },
    (call) => post({ type: 'call', call, resume: lms.resume, errors: [...lms.errors] }),
  );
  const player = new Player(root, course, {
    ...(message.language ? { language: message.language } : {}),
    ...(message.slideId ? { slideId: message.slideId } : {}),
    assetUrl: (key) => urls.get(key) ?? `assets/${key}`,
    openUrl: (url) => post({ type: 'openUrl', url }),
    lms,
  });
  let shown = '';
  const sync = () => {
    const language = player.currentLanguage;
    const languageId = player.currentLanguageId;
    // Keep <html lang dir> in step, as a published package does: an added language's own.
    document.documentElement.lang = languageTag(player.course, language);
    document.documentElement.dir = player.course.settings.textDirection[language];
    // Phase 5: the slide as played (draws made), named by the slide the author made.
    const played = player.course.slides[player.currentSlideIndex];
    const slideId = played ? authoredSlideId(player.snapshot.quiz.draws, played.id) : null;
    if (slideId && `${slideId}/${languageId}` !== shown) {
      shown = `${slideId}/${languageId}`;
      post({ type: 'slide', slideId, language, languageId });
    }
  };
  sync();
  player.subscribe(sync);
  return player;
}
