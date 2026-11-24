import type { Course } from '@haoua/course-format';
import {
  Cmi5Adapter,
  findScorm12Api,
  findScorm2004Api,
  type LmsAdapter,
  LrsSink,
  Scorm12Adapter,
  Scorm2004Adapter,
  startCmi5,
} from '@haoua/lms';
import { Player, type PlayerOptions } from './player';
import { previewLaunch } from './preview';
import { canPlay } from './version';

export type LaunchStandard = 'scorm2004' | 'scorm12' | 'cmi5' | 'none';

const MESSAGES = {
  unavailable: {
    en: 'This course could not be loaded. Close it and open it again. If that does not help, contact your training team.',
    ar: 'تعذّر تحميل هذه الدورة. أغلقها ثم افتحها مرة أخرى. إذا استمرت المشكلة، تواصل مع فريق التدريب.',
  },
  tooNew: {
    en: 'This course needs a newer version of the player. Ask your training team to publish it again.',
    ar: 'تحتاج هذه الدورة إلى إصدار أحدث من المشغّل. اطلب من فريق التدريب نشرها مرة أخرى.',
  },
  /** cmi5's one-time token was used already: the page was reloaded (ADR 0039). */
  sessionUsed: {
    en: 'This course session has ended. Close it and open the course again from your LMS. You will continue where you left off.',
    ar: 'انتهت جلسة هذه الدورة. أغلقها ثم افتح الدورة مرة أخرى من نظام إدارة التعلّم. ستتابع من حيث توقفت.',
  },
} as const;

/** Plays the package's course.json in `root`, reporting to the LMS standard it was published for. */
export async function launch(root: HTMLElement, standard: LaunchStandard): Promise<Player | null> {
  let course: Course;
  try {
    const response = await fetch('course.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`course.json: HTTP ${response.status}`);
    course = (await response.json()) as Course;
  } catch {
    showMessage(root, MESSAGES.unavailable);
    return null;
  }
  if (!canPlay(course.formatVersion)) {
    showMessage(root, MESSAGES.tooNew);
    return null;
  }
  let lms: LmsAdapter | undefined;
  const options: PlayerOptions = {};
  if (standard === 'cmi5') {
    const session = await startCmi5(window.location.search);
    if (session === 'sessionUsed' || session === 'unavailable' || session === 'notCmi5') {
      showMessage(root, session === 'sessionUsed' ? MESSAGES.sessionUsed : MESSAGES.unavailable);
      return null;
    }
    const tracking = course.tracking ?? {
      courseIri: session.params.activityId,
      level: 'standard',
      cmi5: { moveOn: 'CompletedAndPassed', masteryScore: null, launchMethod: 'AnyWindow' },
    };
    usePassMark(course, session.launchData.masteryScore);
    const adapter = new Cmi5Adapter(session, tracking);
    lms = adapter;
    const returnUrl = adapter.returnUrl;
    if (returnUrl) options.exit = () => window.location.assign(returnUrl);
    if (session.audioPreference === 'off') options.muted = true;
  } else if (standard === 'scorm2004') {
    lms = new Scorm2004Adapter(findScorm2004Api(window));
  } else if (standard === 'scorm12') {
    lms = new Scorm12Adapter(findScorm12Api(window));
  }
  // Stage 4E: "Also send detailed tracking to an LRS", next to SCORM or cmi5.
  const lrs = course.tracking?.lrs;
  if (lrs && lms && course.tracking) {
    const adapter = lms;
    const cmi5Actor = adapter instanceof Cmi5Adapter ? adapter.actor : null;
    options.sinks = [
      new LrsSink(
        { ...course.tracking, lrs },
        {
          actor: () => {
            if (cmi5Actor) return cmi5Actor;
            const learner = adapter.learnerId?.();
            return learner
              ? { objectType: 'Agent', account: { homePage: lrs.homePage, name: learner } }
              : null;
          },
        },
      ),
    ];
  }
  const player = new Player(root, course, lms ? { ...options, lms } : options);
  // Keep <html lang dir> and the page title in step, for screen readers and form controls.
  const syncDocument = () => {
    const language = player.currentLanguage;
    document.documentElement.lang = language;
    document.documentElement.dir = course.settings.textDirection[language];
    const title = course.title[language]?.trim() || course.title.en.trim();
    if (title) document.title = title;
  };
  syncDocument();
  player.subscribe(syncDocument);
  return player;
}

/**
 * The LMS may set its own pass mark at launch (cmi5's masteryScore, spec 10.2.4): pass or fail
 * then follows it. 0.7 becomes 70, not 70.00000000000001.
 */
export function usePassMark(course: Course, masteryScore: number | null): void {
  if (masteryScore === null) return;
  course.settings.quiz.passMarkPercent = Math.round(masteryScore * 10000) / 100;
}

/** The learner's language isn't known yet, so the message comes in both. */
function showMessage(root: HTMLElement, message: { en: string; ar: string }): void {
  const box = document.createElement('div');
  box.className = 'haoua-message';
  box.setAttribute('role', 'alert');
  for (const language of ['en', 'ar'] as const) {
    const paragraph = document.createElement('p');
    paragraph.lang = language;
    paragraph.dir = language === 'ar' ? 'rtl' : 'ltr';
    paragraph.textContent = message[language];
    box.append(paragraph);
  }
  root.replaceChildren(box);
}

/**
 * Starts the course when the bundle is loaded by a package's index.html as
 * `<script src="haoua-player.js" data-lms="scorm2004">`. `data-lms="preview"` is the editor's
 * preview page (ADR 0010), which gets its course by message. Loaded any other way (tests), it
 * does nothing.
 */
export function autoLaunch(): void {
  const script = document.currentScript as HTMLScriptElement | null;
  const value = script?.dataset.lms;
  if (
    value !== 'scorm2004' &&
    value !== 'scorm12' &&
    value !== 'cmi5' &&
    value !== 'none' &&
    value !== 'preview'
  ) {
    return;
  }
  const start = () => {
    const root = document.getElementById('haoua-course');
    if (!root) return;
    if (value === 'preview') previewLaunch(root);
    else void launch(root, value);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
