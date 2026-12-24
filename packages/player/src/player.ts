import {
  type AudioClip,
  BUILT_IN_VARIABLES,
  type ClickTarget,
  type Course,
  type CourseObject,
  LANGUAGES,
  type Language,
  labelLanguage,
  labelLanguages,
  languageButtonFonts,
  languageLines,
  languageTag,
  languageView,
  type PlayerLabel,
  resolveSlideTiming,
  type Slide,
  segmentAt,
  segmentStartMs,
  textFonts,
  tintHex,
  type VariableType,
  type VariableValue,
  type VideoObject,
  videoDurationMs,
} from '@haoua/course-format';
import type { LmsAdapter, TrackingSink } from '@haoua/lms';
import { Chrome } from './chrome/chrome';
import { icon } from './chrome/icons';
import { chromeNumber, label } from './chrome/labels';
import { entranceOf, exitOf, type PoseContext, playAnimation } from './render/animation';
import { playEmphasis } from './render/emphasis';
import { fitStage } from './render/fit';
import { customFontRules, fontFileRules } from './render/font-files';
import { syncKind } from './render/kinds';
import { clearMotion, playMotion } from './render/motion';
import type { RenderContext } from './render/objects';
import { setFont } from './render/objects';
import { watchPanelEnd } from './render/panels';
import { type Offset, pathOffset } from './render/paths';
import { updateVariables } from './render/rich-text';
import {
  controls,
  cycleFocus,
  focusInside,
  renderSlide,
  type SlideView,
  setLayerVisible,
  setModalLayer,
  setObjectVisible,
  syncChoices,
} from './render/slide';
import { applyLook, currentLook, type PassingState, watchPointer } from './render/states';
import {
  canAskForMoreTime,
  clockRunning,
  countTime,
  extendClock,
  limitMs,
  MORE_TIME_NOTICE_MS,
  startClocks,
  timeLeftMs,
  timeUp,
} from './runtime/clock';
import { makeDraws, playedCourse, startingSlide } from './runtime/draw';
import { hostPageLanguage } from './runtime/host-language';
import {
  clickableObjects,
  dispatch,
  type Effect,
  handlesPlayerButton,
  jump,
  type PlayerEvent,
  playerButtonReady,
} from './runtime/interpreter';
import {
  forCourseLanguages,
  inLanguage,
  languageIdOf,
  matchOffered,
  offeredLanguages,
} from './runtime/languages';
import {
  answerReady,
  arrange,
  canRetry,
  orderChoices,
  place,
  resultFor,
  select,
  typeAnswer,
} from './runtime/quiz';
import { inReview, reviewStep } from './runtime/review';
import { scenarioOptions } from './runtime/scenario';
import { initialState, type PlayerState, variableValue } from './runtime/state';
import { Tracker } from './runtime/tracker';

export interface PlayerOptions {
  /**
   * Starting language: English, Arabic or an added language's id. Defaults to the LMS learner
   * preference, then the course default.
   */
  language?: string;
  /** Starting slide, for previewing from any slide. Defaults to the first. */
  slideId?: string;
  /** URL of an asset file from its key. Defaults to `assets/<key>` next to the page. */
  assetUrl?: (key: string) => string;
  /** Opens a link from an "open URL" action. Defaults to a new browser tab. */
  openUrl?: (url: string) => void;
  /** Show the bar and menu. Defaults to true; the editor's stage turns it off. */
  chrome?: boolean;
  /** Where progress, score and interactions are reported. None: the course just plays. */
  lms?: LmsAdapter;
  /**
   * Other places that take what the course reports (stage 4A): an LRS next to SCORM (stage
   * 4E). They only get events while there is an LMS session.
   */
  sinks?: readonly TrackingSink[];
  /** Random numbers in [0, 1) for shuffled choices. Defaults to Math.random; tests fix it. */
  random?: () => number;
  /** The learner's clock, for the expiry date (stage U). Defaults to the device's; tests fix it. */
  now?: () => Date;
  /**
   * cmi5 with a return address (ADR 0039, decision 27's one exception): the menu offers "Exit
   * course", which ends the session and then calls this to go back to the LMS.
   */
  exit?: () => void;
  /** Start with the sound off: cmi5's learner preference "audioPreference": "off". */
  muted?: boolean;
}

export type PlayerListener = (state: PlayerState) => void;
type PlayerButton = Extract<ClickTarget, { kind: 'player' }>['button'];

const BUILT_IN_TYPES: Record<string, VariableType> = {
  [BUILT_IN_VARIABLES.language]: 'text',
  [BUILT_IN_VARIABLES.score]: 'number',
  [BUILT_IN_VARIABLES.progress]: 'number',
};

/**
 * Whether the browser would refuse to play sound now: Firefox says so outright; Chromium and
 * Safari play it only once the learner has clicked or pressed a key on the page. Null when
 * the browser can't tell, so the first refused clip tells instead.
 */
function soundBlocked(): boolean | null {
  const browser = navigator as Navigator & {
    getAutoplayPolicy?: (type: 'mediaelement') => string;
    userActivation?: { hasBeenActive: boolean };
  };
  if (typeof browser.getAutoplayPolicy === 'function') {
    try {
      return browser.getAutoplayPolicy('mediaelement') !== 'allowed';
    } catch {
      // Fall back to what the learner has done.
    }
  }
  return browser.userActivation ? !browser.userActivation.hasBeenActive : null;
}
/**
 * True once the course is past its last day (stage U), on the learner's device clock, as
 * Storyline does: the day it expires on can still be taken, in the learner's own time zone.
 */
export function courseExpired(course: Course, now: Date): boolean {
  const last = course.settings.expiresOn;
  if (!last || !/^\d{4}-\d{2}-\d{2}$/.test(last)) return false;
  const two = (n: number) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return today > last;
}

/** How far the music goes down while a voiceover plays. */
const DUCKED = 0.3;

/** Plays a course.json inside `root`, using DOM and CSS only. */
export class Player {
  private state: PlayerState;
  private view: SlideView | undefined;
  /** False until the learner has answered the resume prompt; timelines wait for it. */
  private started = false;
  /** Each running timeline's timers, by layer: the base layer's and every shown layer's. */
  private readonly timelines = new Map<string, Array<ReturnType<typeof setTimeout>>>();
  /** Objects inside their time on a running timeline. */
  private readonly onTimeline = new Set<string>();
  /** Icons and illustrations whose motion is running: they show, on a shown layer. */
  private readonly moving = new Set<string>();
  /** Objects moved along a motion path (stage R), and the path each rests at the end of. */
  private readonly moved = new Map<string, string>();
  private readonly pathAnimations = new Map<string, Animation>();
  /** Stops watching the current slide's scrolling panels (stage S). */
  private unwatchPanels: Array<() => void> = [];
  /** Panels whose end was seen before the slide's timeline started: told once it has. */
  private pendingPanelEnds: string[] = [];
  /** When each running timeline started, by `Date.now()`. */
  private readonly startedAt = new Map<string, number>();
  /** Each running timeline's voiceovers. */
  private readonly sounds = new Map<string, HTMLAudioElement[]>();
  /** The browser has let this page play sound. */
  private soundAllowed = false;
  private overlay: HTMLElement | null = null;
  private captionLines: string[] | null = null;
  private captionLayer: string | null = null;
  private readonly captionBox = document.createElement('div');
  /** Says the slide's number and title when the slide changes (stage X): a polite live region. */
  private readonly announcer = document.createElement('div');
  /** What had focus when each layer was shown: focus goes back there when it closes (stage X). */
  private readonly openers = new Map<string, HTMLElement>();
  /** Hover and pressed, by object, from the learner's pointer and keys (stage Q). */
  private readonly passing = new Map<string, PassingState>();
  private unwatch: Array<() => void> = [];
  /** Where the slide's timeline stopped while a layer that pauses it shows (stage Q). */
  private pausedAt: number | null = null;
  /** The learner paused the course, with the bar's button or Space (stage X, ADR 0029). */
  private userPaused = false;
  /** Where each timeline stood when the learner paused, by layer: it carries on from there. */
  private readonly held = new Map<string, number>();
  /** Animations the pause stopped mid-flight, to carry on with. */
  private frozen: Animation[] = [];
  /** Videos a trigger started that the pause stopped, to carry on with (stage Y). */
  private heldVideos: string[] = [];
  /**
   * Videos on a timeline that the learner's pause stopped: on Play each carries on from its own
   * frame. Moving it to the timeline's clock, a moment ahead, would make it jump.
   */
  private readonly inPlace = new Set<string>();
  /** Videos with sound that are playing: the music goes down under them, as under voiceovers. */
  private readonly soundingVideos = new Set<string>();
  /** Browser zoom since the course opened (stage X): the slide grows by it, and scrolls. */
  private zoom = 1;
  private zoomSinceOpened = 1;
  /** The stage's scale last time the slide fitted its window. */
  private scaleAtFit: number | undefined;
  private lastPixelRatio = pixelRatio();
  private lastWidth = window.innerWidth;
  /** Stage W: where each resuming slide's timelines were when the learner left it, by layer. */
  private readonly timelineMemory = new Map<string, Map<string, number>>();
  private readonly listeners = new Set<PlayerListener>();
  /**
   * The course's music (stage U): one track for the whole course, looping across slides, which
   * starts with the learner's first click or key, or the Start overlay.
   */
  private readonly music: HTMLAudioElement | undefined;
  private musicPlaying = false;
  /** Voiceovers playing now; the music goes down while there are any. */
  private readonly narrating = new Set<HTMLAudioElement>();
  /** The learner's volume, 0 to 1, for voiceovers and music alike. */
  private volumeLevel: number;
  /** Past its expiry date (stage U): the course says so, and does nothing else. */
  readonly expired: boolean;
  private readonly chrome: Chrome | undefined;
  private readonly lms: Tracker | undefined;
  private readonly viewport: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly onResize = () => {
    this.trackZoom();
    this.fit();
  };

  /** The course as published, but for a one-language course's other language (decision 59). */
  private readonly authored: Course;
  /** Phase 5: counts timed quizzes' time, once a second while the course plays. */
  private clockTimer: ReturnType<typeof setInterval> | undefined;
  private lastTick = Date.now();
  /** When the clocks were last saved for resume. */
  private clockSavedAt = 0;
  /** Timed quizzes already offered more time this try, and the time left at the last tick. */
  private readonly offered = new Set<string>();
  private readonly lastLeft = new Map<string, number>();

  /**
   * The course as it plays: a one-language course without its other language (decision 59),
   * with no bank slides, and its draw slides replaced by what this attempt drew (Phase 5).
   */
  get course(): Course {
    return playedCourse(this.viewed(), this.state.quiz.draws);
  }

  /** The course in the learner's language: an added one in its layout's place (ADR 0053). */
  private viewed(): Course {
    const id = languageIdOf(this.state);
    if (this.view_?.id !== id) this.view_ = { id, course: languageView(this.authored, id) };
    return this.view_.course;
  }
  private view_: { id: string; course: Course } | undefined;

  /**
   * The font files the author chose for languages (ADR 0053) and the custom fonts the package
   * carries (ADR 0060), each loaded under its family name from the package's assets, before
   * anything is drawn in it.
   */
  private loadFontFiles(course: Course): void {
    const files = Object.values(course.settings.fontFiles ?? {});
    const custom = course.settings.customFonts ?? [];
    if (!files.length && !custom.length) return;
    const style = document.createElement('style');
    style.dataset.haouaFonts = '';
    const url = (key: string) => this.assetUrl(key);
    style.textContent = [fontFileRules(files, url), customFontRules(custom, url)]
      .filter(Boolean)
      .join('\n');
    document.head.append(style);
    this.fontStyle = style;
  }
  private fontStyle: HTMLStyleElement | undefined;

  /** The course as published, for reporting: every language's words (ADR 0053). */
  private get reported(): Course {
    return playedCourse(this.authored, this.state.quiz.draws);
  }

  private reportedObject(objectId: string): CourseObject | undefined {
    const slide = this.reported.slides[this.state.slideIndex];
    for (const layer of slide ? [slide.base, ...slide.layers] : []) {
      const found = layer.objects.find((object) => object.id === objectId);
      if (found) return found;
    }
    return undefined;
  }

  constructor(
    readonly root: HTMLElement,
    source: Course,
    private readonly options: PlayerOptions = {},
  ) {
    const course = forCourseLanguages(source);
    this.authored = course;
    // cmi5's audioPreference "off" starts the course without sound; the learner can turn it up.
    this.volumeLevel = options.muted ? 0 : 1;
    // An expired course never talks to the LMS, so it changes nothing the LMS holds.
    this.expired = courseExpired(course, (options.now ?? (() => new Date()))());
    this.lms =
      options.lms && !this.expired ? new Tracker(course, options.lms, options.sinks) : undefined;
    const launch = this.lms?.start();
    // A returning learner is asked, and continues, in the language they last used. Otherwise:
    // the LMS's learner preference, then the hosting page's language, then the course default.
    // A package with one language always plays in it (decision 59, ADR 0053).
    const offered = offeredLanguages(course);
    const language =
      (offered.length === 1 ? offered[0]?.id : undefined) ??
      options.language ??
      (launch?.saved ? languageIdOf(launch.saved) : undefined) ??
      launch?.language ??
      matchOffered(course, hostPageLanguage(window)) ??
      undefined;
    // Phase 5: draws are made first, since the slides played depend on them.
    const draws = makeDraws(course, {}, options.random ?? Math.random);
    const first = initialState(playedCourse(course, draws), {
      ...(options.slideId ? { slideId: startingSlide(course, draws, options.slideId) } : {}),
    });
    const started = language ? inLanguage(course, first, language) : first;
    this.state = this.withOrder({ ...started, quiz: { ...started.quiz, draws } });

    root.classList.add('haoua-player');
    this.loadFontFiles(course);
    // The course's accent (a client's brand colour, stage J2); the stylesheet's otherwise.
    const accent = course.settings.player.accent;
    if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
      root.style.setProperty('--haoua-accent', accent);
      root.style.setProperty('--haoua-accent-soft', tintHex(accent, 92));
    }
    this.viewport = document.createElement('div');
    this.viewport.className = 'haoua-viewport';
    this.stage = document.createElement('div');
    this.stage.className = 'haoua-stage';
    // Stage coordinates are physical: anchor at the top left in both languages.
    this.stage.style.left = '0';
    this.stage.style.top = '0';
    this.stage.style.width = `${course.settings.stage.width}px`;
    this.stage.style.height = `${course.settings.stage.height}px`;
    // A strip of its own between the slide and the bar (user, 2 Nov): captions never cover
    // the slide or its buttons. It shows only while captions are on.
    this.captionBox.className = 'haoua-captions';
    this.captionBox.setAttribute('aria-hidden', 'true');
    this.captionBox.hidden = !this.state.captions;
    this.announcer.className = 'haoua-visually-hidden haoua-announcer';
    this.announcer.setAttribute('role', 'status');
    this.stage.addEventListener('click', this.onStageClick);
    this.stage.addEventListener('keydown', this.onStageKey);
    root.addEventListener('keydown', this.onFeedbackTab);
    document.addEventListener('keydown', this.onPauseKey);
    this.viewport.append(this.stage);
    root.replaceChildren(this.viewport, this.captionBox);
    this.music = this.expired ? undefined : this.createMusic();
    if (this.expired) {
      this.showExpired();
      return;
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.viewport);
    }
    window.addEventListener('resize', this.onResize);
    this.render();
    if (options.chrome ?? true) this.chrome = new Chrome(this, root);
    // Last, after the bar: it is heard, never seen.
    root.append(this.announcer);

    const saved = launch?.saved;
    if (saved && this.chrome && course.settings.player.resumePrompt) {
      void this.chrome.askResume().then((resume) => this.begin(resume ? saved : null));
    } else {
      this.begin(saved ?? null);
    }
  }

  /** URL of an asset file from its key. */
  assetUrl(key: string): string {
    return this.options.assetUrl ? this.options.assetUrl(key) : `assets/${key}`;
  }

  get currentLanguage(): Language {
    return this.state.language;
  }

  get currentSlideIndex(): number {
    return this.state.slideIndex;
  }

  get snapshot(): PlayerState {
    return this.state;
  }

  /**
   * True while a question's feedback layer is open (decision 29): the rest of the slide and
   * the bar wait until the learner leaves it, usually with Continue.
   */
  get feedbackOpen(): boolean {
    return this.feedbackLayerId() !== null;
  }

  /** Called after every change, for the chrome. */
  subscribe(listener: PlayerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Feeds an event to the trigger interpreter and shows the result. */
  dispatch(event: PlayerEvent): void {
    // A scenario's option chosen (ADR 0039): reported before the click opens its layer.
    if (event.type === 'click' && event.target.kind === 'object' && this.lms) {
      // Named in every language the package has, an added one's included (ADR 0053).
      const slide = this.reported.slides[this.state.slideIndex];
      const options = scenarioOptions(slide);
      const objectId = event.target.objectId;
      const choice = options.find((option) => option.id === objectId);
      if (slide && choice) this.lms.scenarioChoice(slide, choice, options, this.currentLanguageId);
    }
    const result = dispatch(this.course, this.state, event);
    this.update(result.state);
    for (const effect of result.effects) this.apply(effect);
  }

  /** A player button (Next, Previous, Submit) was pressed. */
  press(button: PlayerButton): void {
    if (!this.canPress(button)) return;
    if (inReview(this.course, this.state)) {
      // Review (stage V): Next and Previous go through the questions, back to the results.
      const to = reviewStep(this.course, this.state, button === 'previous' ? -1 : 1);
      if (to) this.goTo(jump(this.course, this.state, { kind: 'slide', slideId: to }));
      return;
    }
    if (button === 'previous' && !handlesPlayerButton(this.course, this.state, 'previous')) {
      // Previous goes back by default, as in Storyline.
      this.goTo(jump(this.course, this.state, { kind: 'previous' }));
      return;
    }
    this.dispatch({ type: 'click', target: { kind: 'player', button } });
  }

  /** True when the slide offers this button at all (Submit shows only on question slides). */
  hasButton(button: PlayerButton): boolean {
    if (this.buttonHidden(button)) return false;
    if (inReview(this.course, this.state)) return button !== 'submit';
    return button === 'previous' || handlesPlayerButton(this.course, this.state, button);
  }

  /** Stage W: the slide hides this button of the bar. */
  buttonHidden(button: PlayerButton): boolean {
    return !!this.course.slides[this.state.slideIndex]?.hideButtons?.includes(button);
  }

  canPress(button: PlayerButton): boolean {
    if (this.buttonHidden(button)) return false;
    if (inReview(this.course, this.state)) {
      if (button === 'submit') return false;
      return reviewStep(this.course, this.state, button === 'previous' ? -1 : 1) !== null;
    }
    if (button === 'previous') {
      return this.state.slideIndex > 0 || handlesPlayerButton(this.course, this.state, 'previous');
    }
    if (!handlesPlayerButton(this.course, this.state, button)) return false;
    // A button none of whose triggers can run yet, such as Next waiting for a policy to be
    // read (stage S), shows as disabled rather than doing nothing.
    if (!playerButtonReady(this.course, this.state, button)) return false;
    const slide = this.course.slides[this.state.slideIndex];
    if (button === 'submit' && slide?.question) {
      // Submit needs an answer, once.
      // A graded slide (stage V) is answered by what is on it: Submit works at once.
      // Phase 5: an item placed, words or a number typed, or a sequence's order.
      return answerReady(this.state.quiz, slide);
    }
    return true;
  }

  goToSlide(index: number): void {
    const slide = this.course.slides[index];
    if (slide) this.goTo(jump(this.course, this.state, { kind: 'slide', slideId: slide.id }));
  }

  /** The language the learner is in: an added language's id, or English or Arabic. */
  get currentLanguageId(): string {
    return languageIdOf(this.state);
  }

  /**
   * Switches to one of the package's languages; a package with one language stays in it
   * (decision 59, ADR 0053).
   */
  setLanguage(language: string): void {
    this.update(inLanguage(this.authored, this.state, language));
  }

  /**
   * Phase 5: the learner placed, moved or typed on the current question. The widget has drawn
   * it already, so only the bar (Submit) needs to know.
   */
  private answerWith(
    change: (quiz: PlayerState['quiz'], slide: Slide) => PlayerState['quiz'],
  ): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (!slide?.question) return;
    const quiz = change(this.state.quiz, slide);
    if (quiz === this.state.quiz) return;
    const previous = this.state;
    this.state = { ...this.state, quiz };
    if (this.started) this.lms?.save(this.state, previous);
    for (const listener of this.listeners) listener(this.state);
  }

  /** The learner picked an answer on the current question slide. */
  selectChoice(choiceId: string): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (slide?.question)
      this.update({ ...this.state, quiz: select(this.state.quiz, slide, choiceId) });
  }

  /** Sets a variable, or the built-in score for previews and tests. */
  setVariable(id: string, value: VariableValue): void {
    if (id === BUILT_IN_VARIABLES.score && typeof value === 'number') {
      // On a result slide its own score, elsewhere the reported one's (stage V).
      const resultId = resultFor(this.course, this.course.slides[this.state.slideIndex]) ?? '';
      const passed = value >= this.course.settings.quiz.passMarkPercent;
      const results = { ...this.state.quiz.results, [resultId]: { score: value, passed } };
      this.update({ ...this.state, quiz: { ...this.state.quiz, results } });
    } else if (id in this.state.variables) {
      this.update({ ...this.state, variables: { ...this.state.variables, [id]: value } });
    }
  }

  /** Whether the menu offers "Exit course" (a cmi5 launch with a return address). */
  get canExit(): boolean {
    return !!this.options.exit;
  }

  /** Ends the session, waits for what is left to be sent, then goes back to the LMS. */
  async exitCourse(): Promise<void> {
    if (!this.options.exit) return;
    await this.lms?.terminate();
    this.options.exit();
  }

  destroy(): void {
    clearInterval(this.clockTimer);
    document.removeEventListener('visibilitychange', this.onHidden);
    void this.lms?.terminate();
    this.chrome?.destroy();
    this.root.removeEventListener('keydown', this.onFeedbackTab);
    document.removeEventListener('keydown', this.onPauseKey);
    this.stopTimelines();
    this.music?.pause();
    this.root.removeEventListener('pointerdown', this.onFirstGesture, true);
    this.root.removeEventListener('keydown', this.onFirstGesture, true);
    for (const stop of this.unwatchPanels) stop();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.listeners.clear();
    this.root.replaceChildren();
    this.fontStyle?.remove();
    this.root.classList.remove('haoua-player');
    this.root.style.removeProperty('--haoua-accent');
    this.root.style.removeProperty('--haoua-accent-soft');
  }

  // Internals ---------------------------------------------------------------------------------

  /** Starts playing, from saved state when resuming. */
  private begin(saved: PlayerState | null): void {
    this.started = true;
    if (saved) this.update(saved);
    // Phase 5: timed quizzes count from now; the time the course was closed doesn't count.
    this.lastTick = Date.now();
    this.clockTimer = setInterval(() => this.tick(), 1000);
    document.addEventListener('visibilitychange', this.onHidden);
    // Music the browser lets play at once starts now; otherwise with the first click or key.
    if (soundBlocked() === false) this.startMusic();
    this.scheduleTimeline();
    this.dispatch({ type: 'slideStart' });
    // The tracking layer starts timing the first slide (stage 4A).
    this.lms?.begin(this.state);
    // Save once at the start too, so the LMS has a bookmark before the first change.
    this.lms?.save(this.state, this.state);
    // The bar's play/pause button works from now on.
    for (const listener of this.listeners) listener(this.state);
  }

  private goTo(next: PlayerState): void {
    if (next.slideIndex === this.state.slideIndex) return;
    // A slide that resumes as it was left (stage W) doesn't start again: no timeline-start
    // triggers.
    const slide = this.course.slides[next.slideIndex];
    const resumed = !!slide && this.timelineMemory.has(slide.id) && slide.revisit === 'resume';
    this.update(next);
    if (!resumed) this.dispatch({ type: 'slideStart' });
  }

  /** The current question's choices get their order before the slide is drawn. */
  private withOrder(state: PlayerState): PlayerState {
    const random = this.options.random ?? Math.random;
    // Phase 5: a draw "Try again" cleared draws again before anything shows.
    const draws = makeDraws(this.authored, state.quiz.draws, random);
    const drawn = draws === state.quiz.draws ? state.quiz : { ...state.quiz, draws };
    const played = playedCourse(this.authored, draws);
    const slide = played.slides[state.slideIndex];
    // Phase 5: a timed quiz's clock starts at the first of its questions.
    const quiz = startClocks(played, orderChoices(drawn, slide, random), slide?.id);
    return quiz === state.quiz ? state : { ...state, quiz };
  }

  private update(proposed: PlayerState): void {
    const previous = this.state;
    const before = this.course;
    const next = this.withOrder(proposed);
    if (next === previous) return;
    // A clock that started again (Try again) can offer more time again (Phase 5).
    for (const resultId of this.offered) {
      if (!next.quiz.clocks[resultId]) {
        this.offered.delete(resultId);
        this.lastLeft.delete(resultId);
      }
    }
    if (next.slideIndex !== previous.slideIndex) {
      this.rememberTimelines();
      // A pause is for the slide it was pressed on: the next slide plays.
      if (this.userPaused) {
        this.userPaused = false;
        this.frozen = [];
        this.startMusic();
      }
    }
    this.state = next;
    const closed: string[] = [];
    if (next.slideIndex !== previous.slideIndex) {
      this.openers.clear();
      // A slide that resumes (stage W) carries on where its timelines were.
      const slide = this.course.slides[next.slideIndex];
      const from = slide?.revisit === 'resume' ? this.timelineMemory.get(slide.id) : undefined;
      this.render(from ?? new Map(), true);
    } else if (next.language !== previous.language || next.languageId !== previous.languageId) {
      // The same slide in the other language carries on from the segment being heard.
      const from = this.positionsInFor(previous, next.language, before);
      const playing = this.triggeredVideosPlaying();
      this.render(from);
      for (const [objectId, atMs] of playing) this.playVideo(objectId, atMs);
    } else {
      // A layer shown starts its own timeline; a layer hidden stops it.
      const active = focusedElement();
      for (const id of next.visibleLayers) {
        if (previous.visibleLayers.includes(id)) continue;
        this.startTimeline(id);
        if (active) this.openers.set(id, active);
      }
      for (const id of previous.visibleLayers) {
        if (next.visibleLayers.includes(id)) continue;
        this.stopTimeline(id);
        closed.push(id);
      }
      this.syncPause();
      this.syncVisibility();
      if (next.variables !== previous.variables || next.quiz.results !== previous.quiz.results) {
        this.refreshVariables();
      }
    }
    if (this.started) this.lms?.save(next, previous);
    for (const listener of this.listeners) listener(next);
    // Focus last, once the bar has caught up: a button it hid or disabled has lost focus.
    if (!this.started) return;
    if (next.slideIndex !== previous.slideIndex) {
      this.announceSlide();
      if (focusLost()) this.focusSlide();
    }
    for (const id of closed) this.returnFocus(id);
  }

  /** "Slide 3 of 5: Title", in the learner's language, for screen readers (stage X). */
  private announceSlide(): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (!slide) return;
    const { language } = this.state;
    const number = (value: number) => chromeNumber(this.course, language, value);
    const position = label(this.course, language, 'slideOf', {
      current: number(this.state.slideIndex + 1),
      total: number(this.course.slides.length),
    });
    const title = (slide.title[language] || slide.title.en).trim();
    this.announcer.textContent = title ? `${position}: ${title}` : position;
  }

  /**
   * Focus goes to the slide itself when the control that had it is gone, so the next Tab starts
   * at the slide's first control rather than at the top of the page (stage X).
   */
  private focusSlide(): void {
    const slide = this.view?.element;
    if (!slide || !document.hasFocus()) return;
    slide.tabIndex = -1;
    slide.focus({ preventScroll: true });
  }

  /**
   * A layer that closed with focus inside it hands focus back to the control that opened it,
   * or to the slide when that control is gone, hidden or disabled (stage X).
   */
  private returnFocus(layerId: string): void {
    const opener = this.openers.get(layerId);
    this.openers.delete(layerId);
    const layer = this.view?.layers.get(layerId);
    const active = document.activeElement;
    const inside = !!layer && !!active && layer.contains(active);
    if (!inside && !focusLost()) return;
    if (opener && usable(opener) && document.hasFocus()) opener.focus({ preventScroll: true });
    else this.focusSlide();
  }

  private apply(effect: Effect): void {
    if (effect.type === 'openUrl') {
      const open = this.options.openUrl ?? ((url) => window.open(url, '_blank', 'noopener'));
      open(effect.url);
    } else if (effect.type === 'movePath') {
      this.movePath(effect.objectId, effect.pathId);
    } else if (effect.type === 'playMedia') {
      // Asked to play: the learner's pause, if any, is over.
      this.play();
      this.playVideo(effect.objectId, 0);
    } else if (effect.type === 'stopMedia') {
      this.stopVideo(effect.objectId);
    } else if (effect.type === 'emphasise') {
      this.emphasise(effect.objectId);
    } else {
      this.lms?.report(effect, this.state);
    }
  }

  private context(): RenderContext {
    const { settings } = this.course;
    const slide = this.course.slides[this.state.slideIndex];
    return {
      language: this.state.language,
      numerals: settings.numerals,
      ...(settings.digits?.[this.state.language]
        ? { digits: settings.digits[this.state.language] }
        : {}),
      ...(settings.labelLanguage?.[this.state.language]
        ? { labelLanguage: settings.labelLanguage[this.state.language] }
        : {}),
      textDirection: settings.textDirection[this.state.language],
      // The language's fonts, then the package's other languages' (ADR 0056).
      font: textFonts(this.course, settings.fonts[this.state.language]),
      assetUrl: (key) => this.assetUrl(key),
      clickable: slide ? clickableObjects(slide) : new Set(),
      ...(slide
        ? {
            languageButtons: languageButtonFonts(this.course, slide),
            languageLines: languageLines(this.course, slide),
          }
        : {}),
      variable: (id) => this.variable(id),
      newWindowLabel: label(this.course, this.state.language, 'opensInNewWindow'),
      ...(slide?.question
        ? {
            choices: {
              question: slide.question,
              selectedIds: this.state.quiz.selected[slide.id] ?? [],
              ...(this.state.quiz.order[slide.id]
                ? { order: this.state.quiz.order[slide.id] }
                : {}),
              locked: !!this.state.quiz.answers[slide.id],
              select: (choiceId: string) => this.selectChoice(choiceId),
              // Phase 5, the new kinds.
              placed: this.state.quiz.placed[slide.id] ?? {},
              typed: this.state.quiz.typed[slide.id] ?? '',
              place: (itemId: string, targetId: string | null) =>
                this.answerWith((quiz, at) => place(quiz, at, itemId, targetId)),
              arrange: (order: string[]) => this.answerWith((quiz, at) => arrange(quiz, at, order)),
              type: (text: string) => this.answerWith((quiz, at) => typeAnswer(quiz, at, text)),
              announce: (text: string) => {
                this.announcer.textContent = text;
              },
              label: (key: PlayerLabel, values?: Record<string, string>) =>
                label(this.course, this.state.language, key, values),
              resultLabels: {
                correct: label(this.course, this.state.language, 'answerCorrect'),
                incorrect: label(this.course, this.state.language, 'answerIncorrect'),
              },
            },
          }
        : {}),
    };
  }

  private variable(id: string): { type: VariableType; value: VariableValue } | undefined {
    const type =
      BUILT_IN_TYPES[id] ?? this.course.variables.find((variable) => variable.id === id)?.type;
    const value = variableValue(this.course, this.state, id);
    return type && value !== undefined ? { type, value } : undefined;
  }

  /**
   * Draws the current slide. `entering` is a move to another slide: its transition plays over
   * the slide before, and the objects moved on that slide are back in their places. Otherwise
   * (a language switch) moved objects stay at the ends of their paths.
   */
  /**
   * In review (stage V): the slide can't be used, and a line over it says how the learner did,
   * in their language and announced to screen readers.
   */
  private syncReview(reviewing: boolean): void {
    if (!this.view) return;
    const slide = this.course.slides[this.state.slideIndex];
    this.view.element.classList.toggle('haoua-reviewing', reviewing);
    let banner = this.view.element.querySelector<HTMLElement>('.haoua-review');
    if (!reviewing || !slide) {
      banner?.remove();
      return;
    }
    const answer = this.state.quiz.answers[slide.id];
    const result = !answer ? 'unanswered' : answer.correct ? 'correct' : 'incorrect';
    if (!banner) {
      banner = document.createElement('p');
      banner.className = 'haoua-review';
      banner.setAttribute('role', 'status');
      this.view.element.prepend(banner);
    }
    banner.dataset.result = result;
    const key =
      result === 'correct'
        ? 'reviewCorrect'
        : result === 'incorrect'
          ? 'reviewIncorrect'
          : 'reviewUnanswered';
    const words = label(this.course, this.state.language, key);
    if (banner.textContent !== words) {
      banner.replaceChildren(
        ...(result === 'unanswered' ? [] : [icon(result === 'correct' ? 'check' : 'cross')]),
        document.createTextNode(words),
      );
    }
  }

  /**
   * Phase 5: the time left on the running timed quiz, for the bar; null when none runs.
   */
  get clock(): { resultId: string; leftMs: number } | null {
    for (const resultId of Object.keys(this.state.quiz.clocks)) {
      const leftMs = timeLeftMs(this.course, this.state.quiz, resultId);
      if (leftMs !== null) return { resultId, leftMs };
    }
    return null;
  }

  /** Before the page is hidden or closed, the clocks are saved, to the second (Phase 5). */
  private readonly onHidden = () => {
    if (document.visibilityState === 'hidden') this.tick(true);
  };

  /**
   * Phase 5: counts the time since the last tick on the running clocks, says the time left at 5
   * and at 1 minute, offers more time 20 seconds before the end, and ends the quiz at 0. A gap
   * of more than 90 seconds (a computer asleep with the course open) isn't counted: browsers
   * tick hidden pages at least once a minute.
   */
  private tick(save = false): void {
    const now = Date.now();
    const elapsed = now - this.lastTick;
    this.lastTick = now;
    if (!this.started || this.expired) return;
    const quiz = countTime(this.state.quiz, elapsed > 90_000 ? 0 : elapsed);
    if (quiz === this.state.quiz) return;
    const previous = this.state;
    this.state = { ...this.state, quiz };
    if (save || now - this.clockSavedAt >= 5000) {
      this.clockSavedAt = now;
      this.lms?.save(this.state, previous);
    }
    for (const resultId of Object.keys(quiz.clocks)) {
      const left = timeLeftMs(this.course, quiz, resultId);
      if (left === null) continue;
      const before = this.lastLeft.get(resultId) ?? Number.POSITIVE_INFINITY;
      this.lastLeft.set(resultId, left);
      const language = this.state.language;
      // Screen readers hear the time left at 5 minutes and at 1, never every second.
      if (before > 300_000 && left <= 300_000 && left > 60_000) {
        this.announcer.textContent = label(this.course, language, 'fiveMinutesLeft');
      } else if (before > 60_000 && left <= 60_000 && left > 0) {
        this.announcer.textContent = label(this.course, language, 'oneMinuteLeft');
      }
      if (left <= 0) {
        this.chrome?.closeMoreTime();
        this.offered.delete(resultId);
        this.lastLeft.delete(resultId);
        this.goTo(timeUp(this.course, this.state, resultId));
        this.lms?.save(this.state, this.state);
        return;
      }
      if (
        left <= MORE_TIME_NOTICE_MS &&
        !this.offered.has(resultId) &&
        canAskForMoreTime(this.course, quiz, resultId)
      ) {
        this.offered.add(resultId);
        const extended = limitMs(this.course, resultId, { usedMs: 0, extended: true }) ?? 0;
        void this.chrome?.askMoreTime(Math.round(extended / 60_000)).then((more) => {
          if (!more || !clockRunning(this.state.quiz, resultId)) return;
          const before = this.state;
          this.state = { ...this.state, quiz: extendClock(this.state.quiz, resultId) };
          this.lms?.save(this.state, before);
        });
      }
    }
  }

  /** On a result slide whose quiz ran out of time, a line over it says so (Phase 5). */
  private syncTimeUp(slide: Slide): void {
    const view = this.view;
    if (!view) return;
    let banner = view.element.querySelector<HTMLElement>('.haoua-time-up');
    if (!slide.result || !this.state.quiz.clocks[slide.id]?.timedOut) {
      banner?.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement('p');
      banner.className = 'haoua-time-up';
      banner.setAttribute('role', 'status');
      view.element.prepend(banner);
    }
    banner.textContent = label(this.course, this.state.language, 'timeUp');
  }

  /**
   * Phase 5: on a result slide whose last try failed, Try again is hidden and a line in its
   * place says no attempts are left, in the learner's language, announced to screen readers.
   */
  private syncTriesLeft(slide: Slide): void {
    const view = this.view;
    if (!view || !slide.result) return;
    const result = this.state.quiz.results[slide.id];
    const over =
      slide.result.attempts !== undefined &&
      !!result &&
      !result.passed &&
      !canRetry(this.course, this.state.quiz, slide.id);
    const retries = [slide.base, ...slide.layers].flatMap((layer) =>
      layer.triggers.flatMap((trigger) =>
        trigger.event.type === 'click' &&
        trigger.event.target.kind === 'object' &&
        trigger.actions.some((action) => action.type === 'retryQuiz')
          ? [trigger.event.target.objectId]
          : [],
      ),
    );
    for (const objectId of retries) {
      const button = view.objects.get(objectId);
      if (!button) continue;
      let line = button.nextElementSibling as HTMLElement | null;
      if (!line?.classList.contains('haoua-no-attempts')) line = null;
      if (!over) {
        line?.remove();
        continue;
      }
      button.hidden = true;
      if (!line) {
        line = document.createElement('p');
        line.className = 'haoua-no-attempts';
        line.setAttribute('role', 'status');
        for (const property of ['left', 'top', 'width', 'height', 'transform'] as const) {
          line.style[property] = button.style[property];
        }
        button.after(line);
      }
      // In the course's font, at the button's text size and in the slide text's colour.
      const object = [slide.base, ...slide.layers]
        .flatMap((layer) => layer.objects)
        .find((candidate) => candidate.id === objectId);
      const text = object && 'style' in object ? object.style.text : undefined;
      setFont(line, textFonts(this.course, this.course.settings.fonts[this.state.language]));
      line.style.fontSize = `${text?.size ?? 24}px`;
      line.dir = this.course.settings.textDirection[this.state.language];
      line.textContent = label(this.course, this.state.language, 'noAttemptsLeft');
    }
  }

  /**
   * Before leaving a slide that resumes (stage W): where its timelines are. One played to its
   * end comes back past it, so its end triggers don't run again.
   */
  private rememberTimelines(): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (slide?.revisit !== 'resume' || !this.started) return;
    const positions = new Map<string, number>();
    for (const layer of [slide.base, ...slide.layers]) {
      const started = this.startedAt.get(layer.id);
      const heldAt = this.held.get(layer.id);
      if (started === undefined && heldAt === undefined) continue;
      const base = layer === slide.base;
      const at =
        base && this.pausedAt !== null
          ? this.pausedAt
          : (heldAt ?? Date.now() - (started ?? Date.now()));
      const duration = base ? slide.durationMs : (layer.durationMs ?? 5000);
      positions.set(layer.id, at >= duration ? duration + 1 : Math.max(0, at));
    }
    this.timelineMemory.set(slide.id, positions);
  }

  private render(from: ReadonlyMap<string, number> = new Map(), entering = false): void {
    this.root.lang = languageTag(this.course, this.state.language);
    this.root.dir = this.course.settings.textDirection[this.state.language];
    // The viewport scrolls left to right in both languages (zoom, stage X); the slide doesn't.
    this.stage.dir = this.root.dir;
    const slide = this.course.slides[this.state.slideIndex];
    const before = entering ? this.view?.element : undefined;
    this.view = slide ? renderSlide(slide, this.context(), this.course.background) : undefined;
    this.watchStates(slide);
    this.watchPanels();
    this.soundingVideos.clear();
    this.inPlace.clear();
    this.watchVideos();
    this.pausedAt = null;
    for (const animation of this.pathAnimations.values()) animation.cancel();
    this.pathAnimations.clear();
    if (entering) this.moved.clear();
    else this.restoreMoves();
    this.stage.replaceChildren(...(this.view ? [this.view.element] : []));
    if (before && slide?.transition && this.view)
      this.fadeIn(this.view.element, before, slide.transition.durationMs);
    this.moving.clear();
    this.syncVisibility();
    this.fit();
    this.scheduleTimeline(from);
  }

  /**
   * The slide's timeline, and each shown layer's, from the start, or from `from` (by layer)
   * after a language switch: objects come and go at their times with their animations, cue
   * points and the end reach the triggers (stage L, ADR 0018), and voiceovers play with their
   * captions (stage N). When the browser won't play sound yet, the Start overlay waits for the
   * learner first.
   */
  private scheduleTimeline(from: ReadonlyMap<string, number> = new Map()): void {
    this.stopTimelines();
    const slide = this.course.slides[this.state.slideIndex];
    if (!this.started || !slide) return;
    if (this.needsStart()) {
      this.showStart();
      return;
    }
    this.startTimeline(slide.base.id, from.get(slide.base.id) ?? 0);
    for (const id of this.state.visibleLayers) this.startTimeline(id, from.get(id) ?? 0);
    this.syncVisibility();
    queueMicrotask(() => this.tellPendingPanelEnds());
  }

  private stopTimelines(): void {
    for (const id of [...this.timelines.keys()]) this.stopTimeline(id);
    this.onTimeline.clear();
    this.held.clear();
  }

  private stopTimeline(layerId: string): void {
    for (const timer of this.timelines.get(layerId) ?? []) clearTimeout(timer);
    this.timelines.delete(layerId);
    this.startedAt.delete(layerId);
    this.held.delete(layerId);
    for (const sound of this.sounds.get(layerId) ?? []) sound.pause();
    this.sounds.delete(layerId);
    for (const { object } of this.videosOn(layerId)) {
      if (object.start === 'timeline') this.videoElement(object.id)?.pause();
    }
    if (this.captionLayer === layerId) this.showCaption(null, null);
  }

  private poseContext(): PoseContext {
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      stage: this.course.settings.stage,
      language: this.state.language,
      rtl: this.course.settings.textDirection[this.state.language] === 'rtl',
      reducedMotion: reduced,
    };
  }

  /** The slide as it plays in the current language: its timings follow that language's audio. */
  private timedSlide(): Slide | undefined {
    const slide = this.course.slides[this.state.slideIndex];
    return slide && resolveSlideTiming(slide, this.state.language);
  }

  private startTimeline(layerId: string, fromMs = 0): void {
    const slide = this.timedSlide();
    const layer = slide && [slide.base, ...slide.layers].find((l) => l.id === layerId);
    if (!slide || !layer || !this.started || this.overlay) return;
    this.stopTimeline(layerId);
    if (this.userPaused) {
      // Paused by the learner: the timeline waits at `fromMs`, showing what is there then,
      // and plays from it when the learner presses Play.
      this.held.set(layerId, fromMs);
      for (const object of layer.objects) {
        const { startMs, endMs } = object.timeline;
        if (startMs <= fromMs && (endMs === null || endMs > fromMs)) {
          this.onTimeline.add(object.id);
        } else this.onTimeline.delete(object.id);
        if (object.type === 'video' && object.start === 'timeline') {
          this.showVideoAt(object.id, Math.max(0, fromMs - startMs));
        }
      }
      return;
    }
    this.startedAt.set(layerId, Date.now() - fromMs);
    const visit = this.state.slideIndex;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    /** Runs at `ms` on the timeline; never for a moment already past. */
    const at = (ms: number, run: () => void) => {
      if (ms < fromMs) return;
      timers.push(
        setTimeout(() => {
          if (this.state.slideIndex === visit) run();
        }, ms - fromMs),
      );
    };
    const context = this.poseContext();
    for (const object of layer.objects) {
      const { startMs, endMs } = object.timeline;
      const enter = () => {
        this.onTimeline.add(object.id);
        this.syncVisibility();
        const entrance = entranceOf(object);
        const element = this.view?.objects.get(object.id);
        if (entrance && element && !element.hidden)
          playAnimation(element, object, entrance, context);
      };
      const gone = endMs !== null && endMs <= fromMs;
      if (startMs <= fromMs && !gone) {
        this.onTimeline.add(object.id);
        // From the start it enters as usual; after a language switch it is simply there.
        if (fromMs === 0) timers.push(setTimeout(enter, 0));
      } else {
        this.onTimeline.delete(object.id);
        at(startMs, enter);
      }
      if (endMs !== null) {
        const exit = exitOf(object);
        if (exit) {
          at(Math.max(startMs, endMs - exit.durationMs), () => {
            const element = this.view?.objects.get(object.id);
            if (element && !element.hidden) playAnimation(element, object, exit, context);
          });
        }
        at(endMs, () => {
          this.onTimeline.delete(object.id);
          this.syncVisibility();
        });
      }
    }
    for (const clip of layer.audio ?? []) {
      if (clip.language !== this.state.language) continue;
      const clipEnd = clip.startMs + clip.durationMs;
      if (clipEnd <= fromMs) continue;
      const play = () => this.playClip(layerId, clip, Math.max(0, fromMs - clip.startMs));
      if (clip.startMs <= fromMs) timers.push(setTimeout(play, 0));
      else at(clip.startMs, play);
      // A part of a cut recording (Session 3 on 0.8.6) stops where its part of the file ends.
      if (clip.fromMs !== undefined) at(clipEnd, () => this.stopClip(layerId, clip.id));
      for (const caption of clip.captions) {
        const shownAt = clip.startMs + caption.atMs;
        const hiddenAt = clip.startMs + caption.endMs;
        if (hiddenAt <= fromMs) continue;
        const show = () => this.showCaption(layerId, caption.lines);
        if (shownAt <= fromMs) timers.push(setTimeout(show, 0));
        else at(shownAt, show);
        at(hiddenAt, () => {
          if (this.captionLines === caption.lines) this.showCaption(layerId, null);
        });
      }
    }
    // Emphasis (stage AA): this long after the object appears.
    for (const object of layer.objects) {
      const atMs = object.emphasis?.atMs;
      if (atMs !== null && atMs !== undefined) {
        at(object.timeline.startMs + atMs, () => this.emphasise(object.id));
      }
    }
    // Videos that play with the timeline (stage Y): from their start, or part-way in after a
    // seek, a pause or a language switch; one already over shows its last frame.
    for (const { object } of this.videosOn(layerId)) {
      if (object.start !== 'timeline') continue;
      const { startMs, endMs } = object.timeline;
      const length = videoDurationMs(this.course.assets, object, this.state.language);
      if (startMs >= fromMs) at(startMs, () => this.playVideo(object.id, 0));
      else if (length === 0 || fromMs < startMs + length) {
        timers.push(setTimeout(() => this.playVideo(object.id, fromMs - startMs), 0));
      } else this.showVideoAt(object.id, length);
      if (endMs !== null) at(endMs, () => this.videoElement(object.id)?.pause());
    }
    for (const cue of layer.cuePoints ?? []) {
      at(cue.atMs, () => this.dispatch({ type: 'cuePoint', layerId, cuePointId: cue.id }));
    }
    const duration = layer === slide.base ? slide.durationMs : (layer.durationMs ?? 5000);
    at(duration, () => {
      // Played through once: the seekbar is free on it from now on (stage U).
      if (layer === slide.base && !this.state.played.includes(slide.id)) {
        this.update({ ...this.state, played: [...this.state.played, slide.id] });
      }
      this.dispatch({ type: 'timelineEnd', layerId });
    });
    this.timelines.set(layerId, timers);
  }

  // Music, volume, seeking and expiry (stage U, ADR 0025) ---------------------------------

  private createMusic(): HTMLAudioElement | undefined {
    const music = this.course.settings.music;
    if (!music || typeof Audio === 'undefined') return undefined;
    const audio = new Audio(this.assetUrl(music.asset));
    audio.loop = true;
    audio.preload = 'auto';
    audio.dataset.music = '';
    // Browsers play sound only after the learner has done something on the page.
    this.root.addEventListener('pointerdown', this.onFirstGesture, true);
    this.root.addEventListener('keydown', this.onFirstGesture, true);
    return audio;
  }

  private readonly onFirstGesture = () => this.startMusic();

  /** Starts the music if there is some, it isn't muted and the browser lets it play. */
  private startMusic(): void {
    if (!this.music || this.musicPlaying || this.state.musicMuted) return;
    this.applyVolumes();
    this.musicPlaying = true;
    const playing = this.music.play();
    void playing
      ?.then?.(() => {
        this.root.removeEventListener('pointerdown', this.onFirstGesture, true);
        this.root.removeEventListener('keydown', this.onFirstGesture, true);
      })
      .catch?.(() => {
        // Not yet: the next click or key tries again.
        this.musicPlaying = false;
      });
  }

  /** True when the course has music, for the bar's mute button. */
  get hasMusic(): boolean {
    return !!this.course.settings.music;
  }

  get musicMuted(): boolean {
    return this.state.musicMuted;
  }

  /** The mute button: the choice holds for the rest of the course and comes back on resume. */
  toggleMusic(): void {
    const muted = !this.state.musicMuted;
    this.update({ ...this.state, musicMuted: muted });
    if (muted) {
      this.music?.pause();
      this.musicPlaying = false;
    } else this.startMusic();
  }

  get volume(): number {
    return this.volumeLevel;
  }

  /** The learner's volume, 0 to 1, for voiceovers and music. */
  setVolume(level: number): void {
    this.volumeLevel = Math.min(1, Math.max(0, level));
    this.applyVolumes();
  }

  private applyVolumes(): void {
    for (const sounds of this.sounds.values()) {
      for (const sound of sounds) sound.volume = this.volumeLevel;
    }
    for (const element of this.stage.querySelectorAll('video')) element.volume = this.volumeLevel;
    const music = this.course.settings.music;
    if (this.music && music) {
      const sounding = this.narrating.size > 0 || this.soundingVideos.size > 0;
      const duck = music.duck && sounding ? DUCKED : 1;
      this.music.volume = Math.min(1, Math.max(0, music.volume * this.volumeLevel * duck));
    }
  }

  /**
   * Where the slide's own timeline is, how long it is, and whether the learner may move it: always
   * with a free seekbar; otherwise once the slide has played through (stage U).
   */
  get slidePosition(): { atMs: number; durationMs: number; canSeek: boolean } {
    const slide = this.timedSlide();
    if (!slide) return { atMs: 0, durationMs: 0, canSeek: false };
    const started = this.startedAt.get(slide.base.id);
    const running =
      this.held.get(slide.base.id) ?? (started === undefined ? 0 : Date.now() - started);
    const atMs = Math.min(slide.durationMs, Math.max(0, this.pausedAt ?? running));
    const free = (this.course.settings.player.seekbar ?? 'afterPlayed') === 'free';
    return {
      atMs,
      durationMs: slide.durationMs,
      canSeek: this.started && (free || this.state.played.includes(slide.id)),
    };
  }

  /** The seekbar: the slide's timeline carries on from `ms`, voiceovers and all. */
  seek(ms: number): void {
    const slide = this.timedSlide();
    if (!slide || !this.slidePosition.canSeek || this.overlay) return;
    const at = Math.min(slide.durationMs, Math.max(0, Math.round(ms)));
    if (this.pausedAt !== null) this.pausedAt = at;
    else this.startTimeline(slide.base.id, at);
    this.syncVisibility();
    for (const listener of this.listeners) listener(this.state);
  }

  /**
   * An expired course (stage U): the message in each language of the package's labels, the
   * learner's first, and nothing else (ADR 0058): only English in an English-only copy. The
   * learner's line in their language's fonts, as the bar draws its labels; another in its own
   * course font, which the package carries for its labels. Never a silent close, and no call to
   * the LMS.
   */
  private showExpired(): void {
    const box = document.createElement('div');
    box.className = 'haoua-expired';
    box.setAttribute('role', 'alert');
    const { settings } = this.course;
    const own = labelLanguage(this.course, this.state.language);
    const layouts = settings.layoutFonts ?? settings.fonts;
    for (const words of [own, ...labelLanguages(this.course).filter((each) => each !== own)]) {
      const line = document.createElement('p');
      line.lang = words;
      line.dir = words === 'ar' ? 'rtl' : 'ltr';
      const font = words === own ? settings.fonts[this.state.language] : layouts[words];
      setFont(line, textFonts(this.course, font));
      line.textContent = label(this.authored, words, 'expired');
      box.append(line);
    }
    this.root.replaceChildren(box);
  }

  // Scrolling panels (stage S, ADR 0023) ---------------------------------------------------

  /**
   * Tells the triggers when the learner has seen the end of each scrolling panel on the
   * slide, once a visit. A panel whose content fits is seen in full as soon as it shows.
   */
  private watchPanels(): void {
    for (const stop of this.unwatchPanels) stop();
    this.unwatchPanels = [];
    this.pendingPanelEnds = [];
    for (const [panelId, end] of this.view?.panelEnds ?? []) {
      const panel = this.view?.objects.get(panelId);
      if (!panel) continue;
      const visit = this.state.slideIndex;
      this.unwatchPanels.push(
        watchPanelEnd(panel, end, () => {
          if (this.state.slideIndex !== visit) return;
          if (this.started && !this.overlay) this.dispatch({ type: 'panelEnd', objectId: panelId });
          else this.pendingPanelEnds.push(panelId);
        }),
      );
    }
  }

  /** Panel ends seen while the slide waited to start (resume prompt, Start overlay). */
  private tellPendingPanelEnds(): void {
    const pending = this.pendingPanelEnds;
    this.pendingPanelEnds = [];
    for (const objectId of pending) this.dispatch({ type: 'panelEnd', objectId });
  }

  // Motion paths and transitions (stage R, ADR 0022) -----------------------------------------

  /**
   * Moves an object along one of its paths, from its own place to the path's end, where it
   * stays. With reduced motion it is at the end at once.
   */
  private movePath(objectId: string, pathId: string): void {
    const object = this.objectOnSlide(objectId);
    const path = object?.paths?.find((candidate) => candidate.id === pathId);
    const element = this.view?.objects.get(objectId);
    if (!object || !path || !element) return;
    this.moved.set(objectId, pathId);
    const { language } = this.state;
    const reduced = this.poseContext().reducedMotion;
    const css = (offset: Offset) => `${offset.dx}px ${offset.dy}px`;
    element.style.translate = css(pathOffset(object, path, path.durationMs, language, reduced));
    this.pathAnimations.get(objectId)?.cancel();
    this.pathAnimations.delete(objectId);
    if (reduced || typeof element.animate !== 'function') return;
    // Sampled, so an arc curves and the path's easing applies as on the editor's playhead.
    const steps = 24;
    const frames = Array.from({ length: steps + 1 }, (_, index) => ({
      translate: css(pathOffset(object, path, (path.durationMs * index) / steps, language, false)),
    }));
    const animation = element.animate(frames, { duration: path.durationMs, easing: 'linear' });
    // A move cut short by another, or by leaving the slide, is no failure.
    void animation.finished?.catch(() => undefined);
    this.pathAnimations.set(objectId, animation);
  }

  /** After a language switch, moved objects are at the ends of their paths in that language. */
  private restoreMoves(): void {
    for (const [objectId, pathId] of this.moved) {
      const object = this.objectOnSlide(objectId);
      const path = object?.paths?.find((candidate) => candidate.id === pathId);
      const element = this.view?.objects.get(objectId);
      if (!object || !path || !element) continue;
      const end = pathOffset(object, path, path.durationMs, this.state.language, true);
      element.style.translate = `${end.dx}px ${end.dy}px`;
    }
  }

  private objectOnSlide(objectId: string): CourseObject | undefined {
    const slide = this.course.slides[this.state.slideIndex];
    return slide
      ? [slide.base, ...slide.layers]
          .flatMap((layer) => layer.objects)
          .find((o) => o.id === objectId)
      : undefined;
  }

  /**
   * A fade transition: the new slide fades in over the one before, which can't be used
   * meanwhile and goes when the fade ends. It isn't movement, so reduced motion keeps it.
   */
  private fadeIn(slide: HTMLElement, before: HTMLElement, durationMs: number): void {
    if (typeof slide.animate !== 'function' || durationMs <= 0) return;
    before.inert = true;
    before.setAttribute('aria-hidden', 'true');
    this.stage.insertBefore(before, slide);
    const fade = slide.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: durationMs,
      easing: 'ease-out',
    });
    const done = () => before.remove();
    fade.addEventListener('finish', done);
    fade.addEventListener('cancel', done);
  }

  // Voiceovers and captions (stage N, ADR 0020) -----------------------------------------------

  /** True when the slide has sound in this language and the browser may not play it yet. */
  private needsStart(): boolean {
    if (this.soundAllowed) return false;
    const slide = this.course.slides[this.state.slideIndex];
    const layers = slide
      ? [slide.base, ...slide.layers.filter((l) => this.state.visibleLayers.includes(l.id))]
      : [];
    const hasSound = layers.some(
      (layer) =>
        (layer.audio ?? []).some((clip) => clip.language === this.state.language) ||
        layer.objects.some(
          (object) => object.type === 'video' && object.start === 'timeline' && !object.muted,
        ),
    );
    if (!hasSound) return false;
    const blocked = soundBlocked();
    if (blocked === false) this.soundAllowed = true;
    // Unknown: the slide plays, and a clip the browser refuses brings the overlay instead.
    return blocked === true;
  }

  private playClip(layerId: string, clip: AudioClip, offsetMs: number): void {
    const url = this.assetUrl(clip.asset);
    // A part of a cut recording plays its own stretch of the file (Session 3 on 0.8.6).
    const from = (clip.fromMs ?? 0) + offsetMs;
    const seconds = (ms: number) => (ms / 1000).toFixed(3);
    const sound = new Audio(
      clip.fromMs !== undefined
        ? `${url}#t=${seconds(from)},${seconds(clip.fromMs + clip.durationMs)}`
        : from > 0
          ? `${url}#t=${seconds(from)}`
          : url,
    );
    sound.dataset.clipId = clip.id;
    sound.volume = this.volumeLevel;
    // The music goes down while a voiceover plays, and back up after (stage U).
    sound.addEventListener('playing', () => {
      this.narrating.add(sound);
      this.applyVolumes();
    });
    for (const type of ['pause', 'ended']) {
      sound.addEventListener(type, () => {
        this.narrating.delete(sound);
        this.applyVolumes();
      });
    }
    this.sounds.set(layerId, [...(this.sounds.get(layerId) ?? []), sound]);
    const playing = sound.play();
    void playing?.catch?.((error: unknown) => {
      // The browser blocked sound after all: wait for the learner, then start the slide again.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError') {
        this.soundAllowed = false;
        this.stopTimelines();
        this.showStart();
      }
    });
  }

  /** Stops a clip's sound on a layer: a part of a cut recording, at the end of its part. */
  private stopClip(layerId: string, clipId: string): void {
    for (const sound of this.sounds.get(layerId) ?? []) {
      if (sound.dataset.clipId === clipId) sound.pause();
    }
  }

  /**
   * The Start overlay (user, 21 Oct): over the slide when the browser blocks sound, as when a
   * resumed course skips the language slide or the LMS opens the course without a click.
   * Starting, with a click, Space or Enter, plays the slide from its beginning with sound.
   */
  private showStart(): void {
    if (this.overlay) return;
    this.userPaused = false;
    this.frozen = [];
    const overlay = document.createElement('div');
    overlay.className = 'haoua-start';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'haoua-start-button';
    button.lang = languageTag(this.course, this.state.language);
    button.dir = this.course.settings.textDirection[this.state.language];
    button.textContent = label(this.course, this.state.language, 'start');
    button.addEventListener('click', () => {
      this.soundAllowed = true;
      this.startMusic();
      overlay.remove();
      this.overlay = null;
      this.scheduleTimeline();
      for (const listener of this.listeners) listener(this.state);
      this.stage.focus?.();
    });
    overlay.append(button);
    this.viewport.append(overlay);
    this.overlay = overlay;
    for (const listener of this.listeners) listener(this.state);
    button.focus();
  }

  /** True while the Start overlay waits for the learner. */
  get waitingToStart(): boolean {
    return this.overlay !== null;
  }

  /** True when some slide has captions, so the bar offers its CC button. */
  get hasCaptions(): boolean {
    return this.course.slides.some((slide) =>
      [slide.base, ...slide.layers].some(
        (layer) =>
          (layer.audio ?? []).some((clip) => clip.captions.length > 0) ||
          layer.objects.some(
            (object) =>
              object.type === 'video' &&
              LANGUAGES.some((language) => object.captions[language].length > 0),
          ),
      ),
    );
  }

  get captionsShown(): boolean {
    return this.state.captions;
  }

  /**
   * The CC button: shows or hides captions under the slide. The choice holds for the rest of
   * the course, and comes back when the learner resumes (user, 2 Nov).
   */
  toggleCaptions(): void {
    this.update({ ...this.state, captions: !this.state.captions });
    this.showCaption(this.captionLayer, this.captionLines);
    this.fit();
  }

  private showCaption(layerId: string | null, lines: string[] | null): void {
    this.captionLayer = lines ? layerId : null;
    this.captionLines = lines;
    const box = this.captionBox;
    box.lang = languageTag(this.course, this.state.language);
    box.dir = this.course.settings.textDirection[this.state.language];
    // Stage AP: a caption in Nastaliq needs its taller lines; any other caption keeps its own.
    box.style.lineHeight = '';
    setFont(box, textFonts(this.course, this.course.settings.fonts[this.state.language]));
    box.replaceChildren(
      ...(lines ?? []).map((line) => {
        const row = document.createElement('span');
        row.className = 'haoua-caption-line';
        row.textContent = line;
        return row;
      }),
    );
    box.hidden = !this.state.captions;
  }

  /**
   * Where each running timeline is in the language being left, as the time of the segment
   * being heard in `next`: a language switch carries on from the current segment.
   */
  private positionsInFor(
    previous: PlayerState,
    next: Language,
    before: Course,
  ): Map<string, number> {
    const positions = new Map<string, number>();
    const raw = this.course.slides[previous.slideIndex];
    const old = before.slides[previous.slideIndex];
    if (!raw || !old) return positions;
    const now = resolveSlideTiming(old, previous.language);
    const then = resolveSlideTiming(raw, next);
    const running = [...this.startedAt].map(([id, began]) => [id, Date.now() - began] as const);
    for (const [layerId, position] of [...running, ...this.held]) {
      const layer = [now.base, ...now.layers].find((l) => l.id === layerId);
      const target = [then.base, ...then.layers].find((l) => l.id === layerId);
      if (!layer || !target) continue;
      const code = segmentAt(layer, position, previous.language);
      // No narration to follow, but a video on the timeline: the same moment of it.
      const timedVideo = layer.objects.some(
        (object) => object.type === 'video' && object.start === 'timeline',
      );
      const at = code ? segmentStartMs(target, code, next) : timedVideo ? position : null;
      if (at !== null) positions.set(layerId, at);
    }
    return positions;
  }

  private syncVisibility(): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (!slide || !this.view) return;
    for (const layer of slide.layers) {
      setLayerVisible(this.view, layer.id, this.state.visibleLayers.includes(layer.id));
    }
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        const override = this.state.objectVisibility[object.id];
        // Shown by a trigger or hidden by one; otherwise when its time on the timeline comes.
        const timed = !this.started || this.onTimeline.has(object.id);
        const visible = override ?? (!object.hiddenAtStart && timed);
        setObjectVisible(this.view, object.id, visible);
        const layerShown = layer === slide.base || this.state.visibleLayers.includes(layer.id);
        this.syncMotion(object, this.started && visible && layerShown);
        if (object.type === 'video' && !(visible && layerShown)) {
          this.videoElement(object.id)?.pause();
        }
      }
    }
    const reviewing = inReview(this.course, this.state);
    const answered = !!this.state.quiz.answers[slide.id];
    syncChoices(this.view, this.state.quiz.selected[slide.id] ?? [], answered || reviewing, {
      chosen: reviewing || (answered && slide.question?.showResultOnChoices !== false),
      right: reviewing && this.course.settings.quiz.reviewShowsAnswers !== false,
    });
    // Phase 5: the new kinds lock, with one mark for the whole answer.
    const kind = this.view.element.querySelector<HTMLElement>('.haoua-kind');
    if (kind) {
      syncKind(
        kind,
        answered || reviewing,
        reviewing || (answered && slide.question?.showResultOnChoices !== false),
        this.state.quiz.answers[slide.id]?.correct ?? (reviewing ? false : null),
        {
          correct: label(this.course, this.state.language, 'answerCorrect'),
          incorrect: label(this.course, this.state.language, 'answerIncorrect'),
        },
        (correct) => icon(correct ? 'check' : 'cross') as unknown as SVGElement,
      );
    }
    this.syncReview(reviewing);
    this.syncTriesLeft(slide);
    this.syncTimeUp(slide);
    this.syncStates();
    const feedback = setModalLayer(this.view, this.modalLayerId());
    // Focus moves into the layer, unless the learner is on the language switch, which redraws
    // the layer in the other language and keeps focus where the learner left it.
    const onSwitch =
      !!this.chrome?.languageSwitch && document.activeElement === this.chrome.languageSwitch;
    if (feedback && this.started && !onSwitch) focusInside(feedback);
    if (this.userPaused) this.freeze();
  }

  /**
   * An icon's or illustration's motion (stage M) starts each time it appears, by its time on
   * the timeline or by a trigger, and stops when it goes.
   */
  private syncMotion(object: CourseObject, shown: boolean): void {
    const element = this.view?.objects.get(object.id);
    if (!element || (object.type !== 'icon' && object.type !== 'illustration')) return;
    if (shown && !this.moving.has(object.id)) {
      this.moving.add(object.id);
      playMotion(element, object, this.poseContext().reducedMotion);
    } else if (!shown && this.moving.delete(object.id)) {
      clearMotion(element);
    }
  }

  /** Hover and pressed for the slide's objects that have them (stage Q). */
  private watchStates(slide: Slide | undefined): void {
    for (const stop of this.unwatch) stop();
    this.unwatch = [];
    this.passing.clear();
    if (!slide || !this.view) return;
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        const element = this.view.objects.get(object.id);
        if (!element || !(object.states?.hover || object.states?.pressed)) continue;
        this.unwatch.push(
          watchPointer(element, (passing) => {
            this.passing.set(object.id, passing);
            this.syncStates();
          }),
        );
      }
    }
  }

  /** Every object in the look its state gives it. */
  private syncStates(): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (!slide || !this.view) return;
    const visitedLabel = label(this.course, this.state.language, 'visited');
    for (const layer of [slide.base, ...slide.layers]) {
      for (const object of layer.objects) {
        const element = this.view.objects.get(object.id);
        const lasting = this.state.objectStates[object.id] ?? 'normal';
        if (!element || (!object.states && lasting === 'normal')) continue;
        const look = currentLook(object, lasting, this.passing.get(object.id) ?? null);
        applyLook(element, object, look, { lasting, visitedLabel });
      }
    }
  }

  /** The slide's timeline waits while a layer that pauses it shows (stage Q). */
  private syncPause(): void {
    const slide = this.timedSlide();
    if (!slide) return;
    const pausing = slide.layers.some(
      (layer) => layer.pauseSlide && this.state.visibleLayers.includes(layer.id),
    );
    const base = slide.base.id;
    if (pausing && this.pausedAt === null && (this.startedAt.has(base) || this.held.has(base))) {
      this.pausedAt = this.held.get(base) ?? Date.now() - (this.startedAt.get(base) ?? Date.now());
      this.stopTimeline(base);
    } else if (!pausing && this.pausedAt !== null) {
      const from = this.pausedAt;
      this.pausedAt = null;
      this.startTimeline(base, from);
      this.syncVisibility();
    }
  }

  /** The layer the learner is kept inside: the question's feedback, or a modal layer (stage Q). */
  private modalLayerId(): string | null {
    const feedback = this.feedbackLayerId();
    if (feedback) return feedback;
    const slide = this.course.slides[this.state.slideIndex];
    const open = [...this.state.visibleLayers].reverse();
    return open.find((id) => slide?.layers.find((layer) => layer.id === id)?.modal) ?? null;
  }

  /** The open feedback layer of the slide's question; the last one shown if both are. */
  private feedbackLayerId(): string | null {
    const feedback = this.course.slides[this.state.slideIndex]?.question?.feedback;
    if (!feedback) return null;
    const open = this.state.visibleLayers.filter(
      (id) => id === feedback.correctLayerId || id === feedback.incorrectLayerId,
    );
    return open.at(-1) ?? null;
  }

  private refreshVariables(): void {
    if (this.view) updateVariables(this.view.element, this.context());
  }

  private fit(): void {
    const { width, height } = this.viewport.getBoundingClientRect();
    const zoomed = this.zoom > 1;
    // Zoomed in, the slide keeps the scale it had when it last fitted. A CSS pixel is now the
    // zoom times larger, so on screen the slide is exactly the zoom times larger, whatever
    // the LMS's page around it does.
    const keep = zoomed ? this.scaleAtFit : undefined;
    const fit = fitStage({ width, height }, this.course.settings.stage, keep);
    if (!zoomed) this.scaleAtFit = fit.scale;
    this.stage.style.transform = `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})`;
    // Larger than its window, it scrolls, by keyboard too.
    this.viewport.classList.toggle('haoua-zoomed', zoomed);
    if (zoomed) this.viewport.tabIndex = 0;
    else this.viewport.removeAttribute('tabindex');
  }

  /**
   * Browser zoom (stage X, WCAG 1.4.4). The slide fits its window, so zooming in used to leave
   * it the same size on screen: the window got smaller in CSS pixels and the slide shrank to
   * fit. Zoom changes the pixel ratio and, with it, the width in CSS pixels of the window or of
   * the LMS's frame the course is in; then the slide grows by the change in the ratio. When
   * the ratio changes and that width stays (the window moved to another screen, or the frame
   * has a fixed size, which the browser magnifies by itself), nothing is added. Zooming out
   * below where the course opened fits the window, as before.
   */
  private trackZoom(): void {
    const ratio = pixelRatio();
    const width = window.innerWidth;
    if (ratio !== this.lastPixelRatio && this.lastWidth > 0 && width > 0) {
      // A zoom step is 10% or more; a width within 3% is the same width.
      const sameWidth = Math.abs(width - this.lastWidth) <= Math.max(2, this.lastWidth * 0.03);
      if (!sameWidth) this.zoomSinceOpened *= ratio / this.lastPixelRatio;
      this.zoom = this.zoomSinceOpened > 1.04 ? this.zoomSinceOpened : 1;
    }
    this.lastPixelRatio = ratio;
    this.lastWidth = width;
  }

  /** Plays an object's emphasis (stage AA), if it has one and shows. */
  private emphasise(objectId: string): void {
    const object = this.objectOnSlide(objectId);
    const element = this.view?.objects.get(objectId);
    if (!object?.emphasis || !element) return;
    playEmphasis(element, object.emphasis, this.poseContext().reducedMotion);
  }

  // Video (stage Y, ADR 0030) ----------------------------------------------------------------

  /** The videos on a layer of the current slide, as it plays in the current language. */
  private videosOn(layerId: string): Array<{ object: VideoObject; layerId: string }> {
    const slide = this.timedSlide();
    const layer = slide && [slide.base, ...slide.layers].find((l) => l.id === layerId);
    return (layer?.objects ?? []).flatMap((object) =>
      object.type === 'video' ? [{ object, layerId }] : [],
    );
  }

  private videoElement(objectId: string): HTMLVideoElement | null {
    const element = this.view?.objects.get(objectId);
    return element instanceof HTMLVideoElement ? element : null;
  }

  /** Each video tells the player when it sounds, for the music, and where it is, for captions. */
  private watchVideos(): void {
    const slide = this.course.slides[this.state.slideIndex];
    for (const layer of slide ? [slide.base, ...slide.layers] : []) {
      for (const object of layer.objects) {
        const element = object.type === 'video' ? this.videoElement(object.id) : null;
        if (!element || object.type !== 'video') continue;
        element.volume = this.volumeLevel;
        const sounding = (on: boolean) => {
          if (on && !object.muted) this.soundingVideos.add(object.id);
          else this.soundingVideos.delete(object.id);
          this.applyVolumes();
        };
        element.addEventListener('playing', () => sounding(true));
        // Video progress for Detailed reporting (ADR 0039).
        // Named in every language the package has, an added one's included (ADR 0053).
        const altText = this.reportedObject(object.id)?.altText ?? object.altText;
        const name = altText.en || altText.ar ? altText : { en: object.name, ar: object.name };
        const report = (action: 'played' | 'paused' | 'seeked' | 'completed' | 'time') => {
          if (!this.started) return;
          const length = Number.isFinite(element.duration) ? element.duration * 1000 : 0;
          this.lms?.video(
            { id: object.id, name },
            action,
            element.currentTime * 1000,
            length,
            this.currentLanguageId,
          );
        };
        element.addEventListener('playing', () => report('played'));
        element.addEventListener('pause', () => {
          if (!element.ended) report('paused');
        });
        element.addEventListener('seeked', () => report('seeked'));
        element.addEventListener('timeupdate', () => {
          if (!element.seeking) report('time');
        });
        element.addEventListener('ended', () => report('completed'));
        const captions = object.captions[this.state.language];
        const caption = () => {
          const at = element.currentTime * 1000;
          const now = captions.find((cue) => at >= cue.atMs && at < cue.endMs);
          if (now) {
            if (this.captionLines !== now.lines) this.showCaption(layer.id, now.lines);
          } else if (captions.some((cue) => cue.lines === this.captionLines)) {
            this.showCaption(layer.id, null);
          }
        };
        element.addEventListener('timeupdate', caption);
        element.addEventListener('seeked', caption);
        element.addEventListener('pause', () => sounding(false));
        element.addEventListener('ended', () => {
          sounding(false);
          if (captions.some((cue) => cue.lines === this.captionLines)) {
            this.showCaption(layer.id, null);
          }
          // "When the video finishes" (stage Y): often "go to the next slide".
          if (this.started && !this.overlay) {
            this.dispatch({ type: 'mediaEnd', objectId: object.id });
          }
        });
      }
    }
  }

  /** Plays a video from `offsetMs`, with the learner's volume. */
  private playVideo(objectId: string, offsetMs: number): void {
    const element = this.videoElement(objectId);
    if (!element || !this.started || this.overlay) return;
    // After the learner's pause it carries on from its own frame.
    if (!this.inPlace.delete(objectId)) setVideoTime(element, offsetMs);
    this.resumeVideo(objectId);
  }

  private resumeVideo(objectId: string): void {
    const element = this.videoElement(objectId);
    if (!element || typeof element.play !== 'function') return;
    element.volume = this.volumeLevel;
    const playing = element.play();
    void playing?.catch?.((error: unknown) => {
      // The browser blocked its sound: wait for the learner, as for a voiceover.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError' && !element.muted) {
        this.soundAllowed = false;
        this.stopTimelines();
        this.showStart();
      }
    });
  }

  /** Stops a video and goes back to its start, where its poster or first frame shows. */
  private stopVideo(objectId: string): void {
    const element = this.videoElement(objectId);
    if (!element) return;
    element.pause();
    setVideoTime(element, 0);
    this.heldVideos = this.heldVideos.filter((id) => id !== objectId);
  }

  /** Shows the frame at `atMs` without playing: where a paused or finished video stands. */
  private showVideoAt(objectId: string, atMs: number): void {
    const element = this.videoElement(objectId);
    if (!element) return;
    this.inPlace.delete(objectId);
    element.pause();
    setVideoTime(element, atMs);
  }

  /** Videos a trigger started that are playing now, with where they are. */
  private triggeredVideosPlaying(): Array<[string, number]> {
    const slide = this.course.slides[this.state.slideIndex];
    return (slide ? [slide.base, ...slide.layers] : []).flatMap((layer) =>
      layer.objects.flatMap((object): Array<[string, number]> => {
        const element = object.type === 'video' ? this.videoElement(object.id) : null;
        if (!element || object.type !== 'video' || object.start !== 'trigger') return [];
        return element.paused || element.ended ? [] : [[object.id, element.currentTime * 1000]];
      }),
    );
  }

  /** True while the learner has paused the course. */
  get paused(): boolean {
    return this.userPaused;
  }

  /** There is something to pause: the course has started and isn't waiting on its Start overlay. */
  get canPause(): boolean {
    return this.started && !this.overlay && !this.expired;
  }

  /** The bar's play/pause button, and Space when focus isn't on a control (stage X). */
  togglePause(): void {
    if (this.userPaused) this.play();
    else this.pause();
  }

  /**
   * Pauses everything that runs by itself (WCAG 2.2.1 and 2.2.2): the slide's and its layers'
   * timelines, so nothing appears, no trigger fires and the slide doesn't move on; voiceovers
   * and their captions; the music; and animations and looping motion, mid-flight. The learner
   * can still click, answer and move between slides; a new slide plays.
   */
  pause(): void {
    if (this.userPaused || !this.canPause) return;
    this.userPaused = true;
    const caption = { layerId: this.captionLayer, lines: this.captionLines };
    const playing = [...this.stage.querySelectorAll('video')].flatMap((element) => {
      const id = element.closest<HTMLElement>('[data-object-id]')?.dataset.objectId;
      return id && !element.paused && !element.ended ? [{ id, element }] : [];
    });
    for (const [layerId, began] of [...this.startedAt]) {
      const at = Date.now() - began;
      this.stopTimeline(layerId);
      this.held.set(layerId, at);
    }
    // The caption being read stays up.
    if (caption.lines) this.showCaption(caption.layerId, caption.lines);
    this.music?.pause();
    this.musicPlaying = false;
    // Videos stop where they are: the timelines' own stopped above, and carry on in place;
    // those a trigger started stop here.
    this.heldVideos = [];
    for (const { id, element } of playing) {
      if (element.paused) this.inPlace.add(id);
      else {
        element.pause();
        this.heldVideos.push(id);
      }
    }
    this.freeze();
    for (const listener of this.listeners) listener(this.state);
  }

  /** Carries on exactly where the pause left everything. */
  play(): void {
    if (!this.userPaused) return;
    this.userPaused = false;
    const held = [...this.held];
    this.held.clear();
    for (const [layerId, at] of held) this.startTimeline(layerId, at);
    for (const id of this.heldVideos) this.resumeVideo(id);
    this.heldVideos = [];
    for (const animation of this.frozen) {
      if (animation.playState === 'paused') animation.play();
    }
    this.frozen = [];
    this.startMusic();
    this.syncVisibility();
    for (const listener of this.listeners) listener(this.state);
  }

  /** Stops the stage's running animations where they are, until Play. */
  private freeze(): void {
    if (typeof this.stage.getAnimations !== 'function') return;
    for (const animation of this.stage.getAnimations({ subtree: true })) {
      if (animation.playState !== 'running') continue;
      animation.pause();
      this.frozen.push(animation);
    }
  }

  /**
   * Space pauses and plays, but only when it means nothing else: with focus on a button, a
   * choice, a field, a slider, a scrolling panel or anything else that uses Space, the key is
   * theirs.
   */
  private readonly onPauseKey = (event: KeyboardEvent) => {
    if (event.key !== ' ' || event.defaultPrevented || event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !this.canPause) return;
    const ours = target === document.body || this.root.contains(target);
    if (!ours || target.closest(USES_SPACE)) return;
    // Not the page's own Space, which scrolls.
    event.preventDefault();
    this.togglePause();
  };

  private readonly onStageClick = (event: MouseEvent) => {
    const target = (event.target as Element | null)?.closest<HTMLElement>('.haoua-clickable');
    // Inert layers get no clicks in browsers; this also covers any that would not honour it.
    if (target?.closest('[inert]')) return;
    const objectId = target?.dataset.objectId;
    if (objectId) this.dispatch({ type: 'click', target: { kind: 'object', objectId } });
  };

  /**
   * While feedback is open, Tab goes round the layer's controls and the language switch only.
   * Inside an LMS frame, it would otherwise leave for the LMS page's own controls.
   */
  private readonly onFeedbackTab = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || !this.feedbackOpen) return;
    const layer = this.view?.layers.get(this.feedbackLayerId() ?? '');
    if (!layer) return;
    const languageSwitch = this.chrome?.languageSwitch;
    const cycle = [...controls(layer), ...(languageSwitch ? [languageSwitch] : [])];
    if (cycleFocus(cycle, event.shiftKey)) event.preventDefault();
  };

  private readonly onStageKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    // Real buttons already turn Enter and Space into clicks.
    if (target.tagName === 'BUTTON' || !target.classList.contains('haoua-clickable')) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      target.click();
    }
  };
}

/** The element with focus, when it is an element of the page rather than the page itself. */
function focusedElement(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

/** A control focus can go to: still on the page, shown, enabled and not inert. */
function usable(element: HTMLElement): boolean {
  return (
    element.isConnected &&
    !element.closest('[hidden], [inert]') &&
    !(element as HTMLButtonElement).disabled
  );
}

/** Focus is on nothing useful: the page itself, or a control that went away or was disabled. */
function focusLost(): boolean {
  const active = focusedElement();
  return !active || !usable(active);
}

/** What Space already means something to: the pause key leaves these alone. */
const USES_SPACE = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  'audio',
  'video',
  'dialog',
  '[contenteditable]',
  '[tabindex="0"]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="slider"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '.haoua-clickable',
].join(', ');

function pixelRatio(): number {
  return window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
}

/** Moves a video to `ms`; before its file's details have loaded, the browser keeps the request. */
function setVideoTime(element: HTMLVideoElement, ms: number): void {
  const seconds = Math.max(0, ms) / 1000;
  if (Math.abs(element.currentTime - seconds) > 0.05) element.currentTime = seconds;
}
