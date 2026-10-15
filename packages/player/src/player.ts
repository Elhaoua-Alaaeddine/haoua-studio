import {
  BUILT_IN_VARIABLES,
  type Course,
  type Language,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import { fitStage } from './render/fit';
import type { RenderContext } from './render/objects';
import { updateVariables } from './render/rich-text';
import { renderSlide, type SlideView } from './render/slide';

export interface PlayerOptions {
  /** Starting language. Defaults to the course's default language. */
  language?: Language;
  /** Starting slide, for previewing from any slide. Defaults to the first. */
  slideId?: string;
  /** URL of an asset file from its key. Defaults to `assets/<key>` next to the page. */
  assetUrl?: (key: string) => string;
}

const BUILT_IN_TYPES: Record<string, VariableType> = {
  [BUILT_IN_VARIABLES.language]: 'text',
  [BUILT_IN_VARIABLES.score]: 'number',
  [BUILT_IN_VARIABLES.progress]: 'number',
};

/** Plays a course.json inside `root`, using DOM and CSS only. */
export class Player {
  private language: Language;
  private slideIndex: number;
  private view: SlideView | undefined;
  private readonly viewport: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly variables = new Map<string, VariableValue>();
  private readonly resizeObserver: ResizeObserver | undefined;
  private readonly onResize = () => this.fit();

  constructor(
    readonly root: HTMLElement,
    readonly course: Course,
    private readonly options: PlayerOptions = {},
  ) {
    this.language = options.language ?? course.settings.defaultLanguage;
    const start = course.slides.findIndex((slide) => slide.id === options.slideId);
    this.slideIndex = Math.max(0, start);
    for (const variable of course.variables) this.variables.set(variable.id, variable.defaultValue);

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
    this.viewport.append(this.stage);
    root.replaceChildren(this.viewport);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.viewport);
    }
    window.addEventListener('resize', this.onResize);
    this.render();
  }

  get currentLanguage(): Language {
    return this.language;
  }

  get currentSlideIndex(): number {
    return this.slideIndex;
  }

  goToSlide(index: number): void {
    if (index < 0 || index >= this.course.slides.length || index === this.slideIndex) return;
    this.slideIndex = index;
    this.render();
  }

  setLanguage(language: Language): void {
    if (language === this.language) return;
    this.language = language;
    this.render();
  }

  /** Sets a variable, including the built-in score, and refreshes text that shows it. */
  setVariable(id: string, value: VariableValue): void {
    if (id === BUILT_IN_VARIABLES.language) return;
    this.variables.set(id, value);
    if (this.view) updateVariables(this.view.element, this.context());
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.root.replaceChildren();
    this.root.classList.remove('haoua-player');
  }

  private context(): RenderContext {
    const { settings } = this.course;
    return {
      language: this.language,
      numerals: settings.numerals,
      textDirection: settings.textDirection[this.language],
      font: settings.fonts[this.language],
      assetUrl: this.options.assetUrl ?? ((key) => `assets/${key}`),
      variable: (id) => this.variable(id),
    };
  }

  private variable(id: string): { type: VariableType; value: VariableValue } | undefined {
    const builtIn = BUILT_IN_TYPES[id];
    if (builtIn) {
      const value =
        id === BUILT_IN_VARIABLES.language ? this.language : (this.variables.get(id) ?? 0);
      return { type: builtIn, value };
    }
    const declared = this.course.variables.find((variable) => variable.id === id);
    const value = this.variables.get(id);
    return declared && value !== undefined ? { type: declared.type, value } : undefined;
  }

  private render(): void {
    this.root.lang = this.language;
    this.root.dir = this.course.settings.textDirection[this.language];
    const slide = this.course.slides[this.slideIndex];
    this.view = slide ? renderSlide(slide, this.context()) : undefined;
    this.stage.replaceChildren(...(this.view ? [this.view.element] : []));
    this.fit();
  }

  private fit(): void {
    const { width, height } = this.viewport.getBoundingClientRect();
    const fit = fitStage({ width, height }, this.course.settings.stage);
    this.stage.style.transform = `translate(${fit.x}px, ${fit.y}px) scale(${fit.scale})`;
  }
}
