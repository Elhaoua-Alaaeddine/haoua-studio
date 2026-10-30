import {
  BUILT_IN_VARIABLES,
  type ClickTarget,
  type Course,
  type CourseObject,
  LANGUAGES,
  type Language,
  tintHex,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import { type LmsAdapter, matchLanguage } from '@haoua/lms';
import { Chrome } from './chrome/chrome';
import { label } from './chrome/labels';
import { entranceOf, exitOf, type PoseContext, playAnimation } from './render/animation';
import { fitStage } from './render/fit';
import { clearMotion, playMotion } from './render/motion';
import type { RenderContext } from './render/objects';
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
import { hostPageLanguage } from './runtime/host-language';
import {
  clickableObjects,
  dispatch,
  type Effect,
  handlesPlayerButton,
  jump,
  type PlayerEvent,
} from './runtime/interpreter';
import { LmsBridge } from './runtime/lms-bridge';
import { orderChoices, select } from './runtime/quiz';
import { initialState, type PlayerState, variableValue } from './runtime/state';

export interface PlayerOptions {
  /** Starting language. Defaults to the LMS learner preference, then the course default. */
  language?: Language;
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
  /** Random numbers in [0, 1) for shuffled choices. Defaults to Math.random; tests fix it. */
  random?: () => number;
}

export type PlayerListener = (state: PlayerState) => void;
type PlayerButton = Extract<ClickTarget, { kind: 'player' }>['button'];

const BUILT_IN_TYPES: Record<string, VariableType> = {
  [BUILT_IN_VARIABLES.language]: 'text',
  [BUILT_IN_VARIABLES.score]: 'number',
  [BUILT_IN_VARIABLES.progress]: 'number',
};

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
  private readonly listeners = new Set<PlayerListener>();
  private readonly chrome: Chrome | undefined;
  private readonly lms: LmsBridge | undefined;
  private readonly viewport: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly onResize = () => this.fit();

  constructor(
    readonly root: HTMLElement,
    readonly course: Course,
    private readonly options: PlayerOptions = {},
  ) {
    this.lms = options.lms ? new LmsBridge(course, options.lms) : undefined;
    const launch = this.lms?.start();
    // A returning learner is asked, and continues, in the language they last used. Otherwise:
    // the LMS's learner preference, then the hosting page's language, then the course default.
    const language =
      options.language ??
      launch?.saved?.language ??
      launch?.language ??
      matchLanguage(hostPageLanguage(window), LANGUAGES) ??
      undefined;
    this.state = this.withOrder(
      initialState(course, {
        ...(language ? { language } : {}),
        ...(options.slideId ? { slideId: options.slideId } : {}),
      }),
    );

    root.classList.add('haoua-player');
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
    this.stage.addEventListener('click', this.onStageClick);
    this.stage.addEventListener('keydown', this.onStageKey);
    root.addEventListener('keydown', this.onFeedbackTab);
    this.viewport.append(this.stage);
    root.replaceChildren(this.viewport);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.viewport);
    }
    window.addEventListener('resize', this.onResize);
    this.render();
    if (options.chrome ?? true) this.chrome = new Chrome(this, root);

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
    const result = dispatch(this.course, this.state, event);
    this.update(result.state);
    for (const effect of result.effects) this.apply(effect);
  }

  /** A player button (Next, Previous, Submit) was pressed. */
  press(button: PlayerButton): void {
    if (!this.canPress(button)) return;
    if (button === 'previous' && !handlesPlayerButton(this.course, this.state, 'previous')) {
      // Previous goes back by default, as in Storyline.
      this.goTo(jump(this.course, this.state, { kind: 'previous' }));
      return;
    }
    this.dispatch({ type: 'click', target: { kind: 'player', button } });
  }

  /** True when the slide offers this button at all (Submit shows only on question slides). */
  hasButton(button: PlayerButton): boolean {
    return button === 'previous' || handlesPlayerButton(this.course, this.state, button);
  }

  canPress(button: PlayerButton): boolean {
    if (button === 'previous') {
      return this.state.slideIndex > 0 || handlesPlayerButton(this.course, this.state, 'previous');
    }
    if (!handlesPlayerButton(this.course, this.state, button)) return false;
    const slide = this.course.slides[this.state.slideIndex];
    if (button === 'submit' && slide?.question) {
      // Submit needs an answer, once.
      return !!this.state.quiz.selected[slide.id] && !this.state.quiz.answers[slide.id];
    }
    return true;
  }

  goToSlide(index: number): void {
    const slide = this.course.slides[index];
    if (slide) this.goTo(jump(this.course, this.state, { kind: 'slide', slideId: slide.id }));
  }

  setLanguage(language: Language): void {
    this.update({ ...this.state, language });
  }

  /** The learner picked an answer on the current question slide. */
  selectChoice(choiceId: string): void {
    const slide = this.course.slides[this.state.slideIndex];
    if (slide?.question)
      this.update({ ...this.state, quiz: select(this.state.quiz, slide.id, choiceId) });
  }

  /** Sets a variable, or the built-in score for previews and tests. */
  setVariable(id: string, value: VariableValue): void {
    if (id === BUILT_IN_VARIABLES.score && typeof value === 'number') {
      this.update({ ...this.state, quiz: { ...this.state.quiz, score: value } });
    } else if (id in this.state.variables) {
      this.update({ ...this.state, variables: { ...this.state.variables, [id]: value } });
    }
  }

  destroy(): void {
    this.lms?.terminate();
    this.chrome?.destroy();
    this.root.removeEventListener('keydown', this.onFeedbackTab);
    this.stopTimelines();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.listeners.clear();
    this.root.replaceChildren();
    this.root.classList.remove('haoua-player');
    this.root.style.removeProperty('--haoua-accent');
    this.root.style.removeProperty('--haoua-accent-soft');
  }

  // Internals ---------------------------------------------------------------------------------

  /** Starts playing, from saved state when resuming. */
  private begin(saved: PlayerState | null): void {
    this.started = true;
    if (saved) this.update(saved);
    this.scheduleTimeline();
    this.dispatch({ type: 'slideStart' });
    // Save once at the start too, so the LMS has a bookmark before the first change.
    this.lms?.save(this.state, this.state);
  }

  private goTo(next: PlayerState): void {
    if (next.slideIndex === this.state.slideIndex) return;
    this.update(next);
    this.dispatch({ type: 'slideStart' });
  }

  /** The current question's choices get their order before the slide is drawn. */
  private withOrder(state: PlayerState): PlayerState {
    const slide = this.course.slides[state.slideIndex];
    const quiz = orderChoices(state.quiz, slide, this.options.random ?? Math.random);
    return quiz === state.quiz ? state : { ...state, quiz };
  }

  private update(proposed: PlayerState): void {
    const previous = this.state;
    const next = this.withOrder(proposed);
    if (next === previous) return;
    this.state = next;
    if (next.slideIndex !== previous.slideIndex || next.language !== previous.language) {
      this.render();
    } else {
      // A layer shown starts its own timeline; a layer hidden stops it.
      for (const id of next.visibleLayers) {
        if (!previous.visibleLayers.includes(id)) this.startTimeline(id);
      }
      for (const id of previous.visibleLayers) {
        if (!next.visibleLayers.includes(id)) this.stopTimeline(id);
      }
      this.syncVisibility();
      if (next.variables !== previous.variables || next.quiz.score !== previous.quiz.score) {
        this.refreshVariables();
      }
    }
    if (this.started) this.lms?.save(next, previous);
    for (const listener of this.listeners) listener(next);
  }

  private apply(effect: Effect): void {
    if (effect.type === 'openUrl') {
      const open = this.options.openUrl ?? ((url) => window.open(url, '_blank', 'noopener'));
      open(effect.url);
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
      textDirection: settings.textDirection[this.state.language],
      font: settings.fonts[this.state.language],
      assetUrl: (key) => this.assetUrl(key),
      clickable: slide ? clickableObjects(slide) : new Set(),
      variable: (id) => this.variable(id),
      ...(slide?.question
        ? {
            choices: {
              question: slide.question,
              selectedId: this.state.quiz.selected[slide.id] ?? null,
              ...(this.state.quiz.order[slide.id]
                ? { order: this.state.quiz.order[slide.id] }
                : {}),
              locked: !!this.state.quiz.answers[slide.id],
              select: (choiceId: string) => this.selectChoice(choiceId),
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

  private render(): void {
    this.root.lang = this.state.language;
    this.root.dir = this.course.settings.textDirection[this.state.language];
    const slide = this.course.slides[this.state.slideIndex];
    this.view = slide ? renderSlide(slide, this.context()) : undefined;
    this.stage.replaceChildren(...(this.view ? [this.view.element] : []));
    this.moving.clear();
    this.syncVisibility();
    this.fit();
    this.scheduleTimeline();
  }

  /**
   * The slide's timeline, and each shown layer's, from the start: objects come and go at
   * their times with their animations, cue points and the end reach the triggers (stage L,
   * ADR 0018). A new slide or language starts them again.
   */
  private scheduleTimeline(): void {
    this.stopTimelines();
    const slide = this.course.slides[this.state.slideIndex];
    if (!this.started || !slide) return;
    this.startTimeline(slide.base.id);
    for (const id of this.state.visibleLayers) this.startTimeline(id);
    this.syncVisibility();
  }

  private stopTimelines(): void {
    for (const id of [...this.timelines.keys()]) this.stopTimeline(id);
    this.onTimeline.clear();
  }

  private stopTimeline(layerId: string): void {
    for (const timer of this.timelines.get(layerId) ?? []) clearTimeout(timer);
    this.timelines.delete(layerId);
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

  private startTimeline(layerId: string): void {
    const slide = this.course.slides[this.state.slideIndex];
    const layer = slide && [slide.base, ...slide.layers].find((l) => l.id === layerId);
    if (!slide || !layer || !this.started) return;
    this.stopTimeline(layerId);
    const visit = this.state.slideIndex;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const at = (ms: number, run: () => void) =>
      timers.push(
        setTimeout(() => {
          if (this.state.slideIndex === visit) run();
        }, ms),
      );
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
      if (startMs <= 0) {
        this.onTimeline.add(object.id);
        timers.push(setTimeout(enter, 0));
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
    for (const cue of layer.cuePoints ?? []) {
      at(cue.atMs, () => this.dispatch({ type: 'cuePoint', layerId, cuePointId: cue.id }));
    }
    const duration = layer === slide.base ? slide.durationMs : (layer.durationMs ?? 5000);
    at(duration, () => this.dispatch({ type: 'timelineEnd', layerId }));
    this.timelines.set(layerId, timers);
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
      }
    }
    syncChoices(
      this.view,
      this.state.quiz.selected[slide.id] ?? null,
      !!this.state.quiz.answers[slide.id],
    );
    const feedback = setModalLayer(this.view, this.feedbackLayerId());
    // Focus moves into the layer, unless the learner is on the language switch, which redraws
    // the layer in the other language and keeps focus where the learner left it.
    const onSwitch =
      !!this.chrome?.languageSwitch && document.activeElement === this.chrome.languageSwitch;
    if (feedback && this.started && !onSwitch) focusInside(feedback);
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
    const fit = fitStage({ width, height }, this.course.settings.stage);
    this.stage.style.transform = `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})`;
  }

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
