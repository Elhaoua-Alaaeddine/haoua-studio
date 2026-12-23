import { type Course, LANGUAGES, type Language, languageTag } from '@haoua/course-format';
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
import { LAUNCH_MESSAGES as MESSAGES } from './messages';
import { Player, type PlayerOptions } from './player';
import { previewLaunch } from './preview';
import { canPlay } from './version';

export type LaunchStandard = 'scorm2004' | 'scorm12' | 'cmi5' | 'none';

/**
 * Plays the package's course.json in `root`, reporting to the LMS standard it was published for.
 * `labels`: the languages of the package's labels, which its messages are shown in (ADR 0058).
 */
export async function launch(
  root: HTMLElement,
  standard: LaunchStandard,
  labels: readonly Language[] = LANGUAGES,
): Promise<Player | null> {
  let course: Course;
  try {
    const response = await fetch('course.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`course.json: HTTP ${response.status}`);
    course = (await response.json()) as Course;
  } catch {
    showMessage(root, MESSAGES.unavailable, labels);
    return null;
  }
  if (!canPlay(course.formatVersion)) {
    showMessage(root, MESSAGES.tooNew, labels);
    return null;
  }
  // Dialects (ADR 0053): statements name a dialect's language by its own tag, such as ar-AE.
  if (course.tracking && course.settings.languageTags) {
    course.tracking = { ...course.tracking, languageTags: course.settings.languageTags };
  }
  let lms: LmsAdapter | undefined;
  const options: PlayerOptions = {};
  if (standard === 'cmi5') {
    const session = await startCmi5(window.location.search);
    if (session === 'sessionUsed' || session === 'unavailable' || session === 'notCmi5') {
      showMessage(
        root,
        session === 'sessionUsed' ? MESSAGES.sessionUsed : MESSAGES.unavailable,
        labels,
      );
      return null;
    }
    const tracking = course.tracking ?? {
      courseIri: session.params.activityId,
      level: 'standard',
      cmi5: { moveOn: 'CompletedAndPassed', masteryScore: null, launchMethod: 'AnyWindow' },
      ...(course.settings.languageTags ? { languageTags: course.settings.languageTags } : {}),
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
    // Dialects (ADR 0053): a dialect's own tag, such as ar-AE.
    document.documentElement.lang = languageTag(course, language);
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

/**
 * The learner's language isn't known yet, so the message comes in each language of the package's
 * labels: English and Arabic, or only the one an English-only copy uses (ADR 0058). In the
 * system's fonts, since the course may not have been read.
 */
function showMessage(
  root: HTMLElement,
  message: { en: string; ar: string },
  labels: readonly Language[],
): void {
  const box = document.createElement('div');
  box.className = 'haoua-message';
  box.setAttribute('role', 'alert');
  for (const language of LANGUAGES.filter((each) => labels.includes(each))) {
    const paragraph = document.createElement('p');
    paragraph.lang = language;
    paragraph.dir = language === 'ar' ? 'rtl' : 'ltr';
    paragraph.textContent = message[language];
    box.append(paragraph);
  }
  root.replaceChildren(box);
}

/** The languages `data-labels` names (ADR 0058); without it, English and Arabic. */
export function labelsOf(attribute: string | undefined): Language[] {
  const named = LANGUAGES.filter((language) => attribute?.split(/\s+/).includes(language));
  return named.length ? named : [...LANGUAGES];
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
    else void launch(root, value, labelsOf(script?.dataset.labels));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
