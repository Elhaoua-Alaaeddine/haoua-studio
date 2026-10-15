import {
  BUILT_IN_VARIABLES,
  type ClickTarget,
  type Course,
  type Language,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import { Chrome } from './chrome/chrome';
import { fitStage } from './render/fit';
import type { RenderContext } from './render/objects';
import { updateVariables } from './render/rich-text';
import { renderSlide, type SlideView, setLayerVisible, setObjectVisible } from './render/slide';
import {
  clickableObjects,
  dispatch,
  type Effect,
  handlesPlayerButton,
  jump,
  type PlayerEvent,
} from './runtime/interpreter';
import { initialState, type PlayerState, variableValue } from './runtime/state';

export interface PlayerOptions {
  /** Starting language. Defaults to the course's default language. */
  language?: Language;
  /** Starting slide, for previewing from any slide. Defaults to the first. */
  slideId?: string;
  /** URL of an asset file from its key. Defaults to `assets/<key>` next to the page. */
  assetUrl?: (key: string) => string;
  /** Opens a link from an "open URL" action. Defaults to a new browser tab. */
  openUrl?: (url: string) => void;
  /** Show the bar and menu. Defaults to true; the editor's stage turns it off. */
  chrome?: boolean;
}

export type PlayerListener = (state: PlayerState) => void;

const BUILT_IN_TYPES: Record<string, VariableType> = {
  [BUILT_IN_VARIABLES.language]: 'text',
  [BUILT_IN_VARIABLES.score]: 'number',
  [BUILT_IN_VARIABLES.progress]: 'number',
};

/** Plays a course.json inside `root`, using DOM and CSS only. */
export class Player {
  private state: PlayerState;
  private view: SlideView | undefined;
  private score = 0;
  private timelineTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<PlayerListener>();
  private readonly chrome: Chrome | undefined;
  private readonly viewport: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly onResize = () => this.fit();

  constructor(
    readonly root: HTMLElement,
    readonly course: Course,
    private readonly options: PlayerOptions = {},
  ) {
    this.state = initialState(course, options);
    root.classList.add('haoua-player');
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
    this.viewport.append(this.stage);
    root.replaceChildren(this.viewport);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.viewport);
    }
    window.addEventListener('resize', this.onResize);
    this.render();
    if (options.chrome ?? true) this.chrome = new Chrome(this, root);
    this.dispatch({ type: 'slideStart' });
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

  /** Called after every change, for chrome and the LMS layer. */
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
  press(button: Extract<ClickTarget, { kind: 'player' }>['button']): void {
    if (button === 'previous' && !handlesPlayerButton(this.course, this.state, 'previous')) {
      // Previous goes back by default, as in Storyline.
      this.goTo(jump(this.course, this.state, { kind: 'previous' }));
      return;
    }
    this.dispatch({ type: 'click', target: { kind: 'player', button } });
  }

  canPress(button: Extract<ClickTarget, { kind: 'player' }>['button']): boolean {
    if (button === 'previous') {
      return this.state.slideIndex > 0 || handlesPlayerButton(this.course, this.state, 'previous');
    }
    return handlesPlayerButton(this.course, this.state, button);
  }

  goToSlide(index: number): void {
    const slide = this.course.slides[index];
    if (slide) this.goTo(jump(this.course, this.state, { kind: 'slide', slideId: slide.id }));
  }

  setLanguage(language: Language): void {
    this.update({ ...this.state, language });
  }

  /** Sets a variable, including the built-in score, and refreshes text that shows it. */
  setVariable(id: string, value: VariableValue): void {
    if (id === BUILT_IN_VARIABLES.score && typeof value === 'number') {
      this.score = value;
      this.refreshVariables();
    } else if (id in this.state.variables) {
      this.update({ ...this.state, variables: { ...this.state.variables, [id]: value } });
    }
  }

  destroy(): void {
    this.chrome?.destroy();
    clearTimeout(this.timelineTimer);
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.listeners.clear();
    this.root.replaceChildren();
    this.root.classList.remove('haoua-player');
  }

  // Internals ---------------------------------------------------------------------------------

  private goTo(next: PlayerState): void {
    if (next.slideIndex === this.state.slideIndex) return;
    this.update(next);
    this.dispatch({ type: 'slideStart' });
  }

  private update(next: PlayerState): void {
    const previous = this.state;
    this.state = next;
    if (next.slideIndex !== previous.slideIndex || next.language !== previous.language) {
      this.render();
    } else {
      this.syncVisibility();
      if (next.variables !== previous.variables) this.refreshVariables();
    }
    for (const listener of this.listeners) listener(next);
  }

  private apply(effect: Effect): void {
    if (effect.type === 'openUrl') {
      const open = this.options.openUrl ?? ((url) => window.open(url, '_blank', 'noopener'));
      open(effect.url);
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
    };
  }

  private variable(id: string): { type: VariableType; value: VariableValue } | undefined {
    const type =
      BUILT_IN_TYPES[id] ?? this.course.variables.find((variable) => variable.id === id)?.type;
    const value = variableValue(this.course, this.state, id, this.score);
    return type && value !== undefined ? { type, value } : undefined;
  }

  private render(): void {
    clearTimeout(this.timelineTimer);
    this.root.lang = this.state.language;
    this.root.dir = this.course.settings.textDirection[this.state.language];
    const slide = this.course.slides[this.state.slideIndex];
    this.view = slide ? renderSlide(slide, this.context()) : undefined;
    this.stage.replaceChildren(...(this.view ? [this.view.element] : []));
    this.syncVisibility();
    this.fit();
    if (slide) {
      const visit = this.state;
      this.timelineTimer = setTimeout(() => {
        if (this.state.slideIndex === visit.slideIndex) this.dispatch({ type: 'timelineEnd' });
      }, slide.durationMs);
    }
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
        setObjectVisible(this.view, object.id, override ?? !object.hiddenAtStart);
      }
    }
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
    const objectId = target?.dataset.objectId;
    if (objectId) this.dispatch({ type: 'click', target: { kind: 'object', objectId } });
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
