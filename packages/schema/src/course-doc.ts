import {
  type Action,
  type Asset,
  type BoxStyle,
  type Condition,
  type CourseSettings,
  type CropRect,
  type DirectionOverride,
  LANGUAGES,
  type LocalizedText,
  type MediaRef,
  type Rect,
  type ResultSettings,
  type ShapeKind,
  type SlideKind,
  type TextStyle,
  type TimelineRange,
  type TriggerEvent,
  type VariableType,
  type VariableValue,
} from '@haoua/course-format';
import * as Y from 'yjs';
import {
  DEFAULT_PUBLISH,
  DEFAULT_SETTINGS,
  DEFAULT_SLIDE_DURATION_MS,
  DEFAULT_STYLES,
  DEFAULT_TRIGGERS,
  TRUE_FALSE_CHOICES,
} from './defaults';
import { type IdGenerator, newId } from './ids';
import { localizedMap } from './localized';
import { moveId, orderedIds, removeId } from './order';
import { LOCAL_ORIGIN } from './origins';
import {
  type CourseRoots,
  getEntity,
  getRoots,
  getString,
  requireArray,
  requireEntity,
  type YEntity,
} from './roots';
import { SCHEMA_VERSION } from './version';

export interface CourseInit {
  title: Partial<LocalizedText>;
  courseId?: string;
  /** ISO 8601. Defaults to now. */
  createdAt?: string;
  settings?: Partial<Omit<CourseSettings, 'labels'>>;
}

export type QuestionType = 'multipleChoice' | 'trueFalse';

export interface SlideInit {
  kind?: SlideKind;
  title?: Partial<LocalizedText>;
  /** Position in the slide list. Appended when omitted. */
  index?: number;
  durationMs?: number;
  /** Question slides only. */
  questionType?: QuestionType;
  /** Start with the kind's default trigger, as Storyline does. Defaults to true. */
  defaultTrigger?: boolean;
}

export type RectInit = Pick<Rect, 'x' | 'y' | 'width' | 'height'> & { rotation?: number };
export type StyleInit = Partial<Omit<BoxStyle, 'text'>> & { text?: Partial<TextStyle> };

interface ObjectInitBase {
  name: string;
  rect: RectInit;
  altText?: Partial<LocalizedText>;
  decorative?: boolean;
  tabOrder?: number | null;
  timeline?: TimelineRange;
  hiddenAtStart?: boolean;
}

export type ObjectInit = ObjectInitBase &
  (
    | { type: 'text' | 'button' | 'choiceList'; style?: StyleInit }
    | { type: 'shape'; shape?: ShapeKind; style?: StyleInit }
    | { type: 'image'; media: MediaRef; fit?: 'contain' | 'cover' | 'fill'; crop?: CropRect | null }
    | { type: 'hotspot'; shape?: ShapeKind }
  );

export interface TriggerInit {
  event: TriggerEvent;
  actions: Action[];
  conditions?: Condition[];
  enabled?: boolean;
}

export interface VariableInit {
  name: string;
  type: VariableType;
  defaultValue?: VariableValue;
}

export interface QuestionPatch {
  promptObjectId?: string | null;
  correctChoiceId?: string | null;
  shuffle?: boolean;
  points?: number;
  feedback?: { correctLayerId: string | null; incorrectLayerId: string | null };
}

export interface CourseDocOptions {
  /** ID source; tests pass sequentialIds() for predictable output. */
  newId?: IdGenerator;
  /** Transaction origin; LOCAL_ORIGIN (tracked by undo) unless stated. */
  origin?: unknown;
}

const VARIABLE_DEFAULTS: Record<VariableType, VariableValue> = {
  boolean: false,
  number: 0,
  text: '',
};

/** JSON values are stored by reference in Yjs; copy them so later mutation can't leak in. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Writes to a course document. Every method runs in one transaction; wrap several calls in
 * `transact` to make them one undo step.
 */
export class CourseDoc {
  readonly roots: CourseRoots;
  private readonly createId: IdGenerator;
  private readonly origin: unknown;

  constructor(
    readonly doc: Y.Doc,
    options: CourseDocOptions = {},
  ) {
    this.roots = getRoots(doc);
    this.createId = options.newId ?? newId;
    this.origin = options.origin ?? LOCAL_ORIGIN;
  }

  transact<T>(fn: () => T): T {
    let result: { value: T } | undefined;
    this.doc.transact(() => {
      result = { value: fn() };
    }, this.origin);
    if (!result) throw new Error('The edit did not run.');
    return result.value;
  }

  // Course ------------------------------------------------------------------------------------

  initialize(init: CourseInit): void {
    this.transact(() => {
      const { meta, settings } = this.roots;
      if (meta.has('schemaVersion')) throw new Error('This course has already been set up.');
      meta.set('schemaVersion', SCHEMA_VERSION);
      meta.set('courseId', init.courseId ?? this.createId());
      meta.set('createdAt', init.createdAt ?? new Date().toISOString());
      settings.set('title', localizedMap(init.title));
      for (const [key, value] of Object.entries({ ...DEFAULT_SETTINGS, ...init.settings })) {
        settings.set(key, plain(value));
      }
      settings.set('labels', new Y.Map(LANGUAGES.map((language) => [language, new Y.Map()])));
      settings.set('publish', { ...DEFAULT_PUBLISH });
    });
  }

  registerAsset(asset: Asset): void {
    this.transact(() => this.roots.assets.set(asset.key, plain(asset)));
  }

  // Variables ---------------------------------------------------------------------------------

  variableIds(): string[] {
    return orderedIds(this.roots.variableOrder, this.roots.variables);
  }

  addVariable(init: VariableInit): string {
    const name = init.name.trim();
    if (name === '') throw new Error('Give the variable a name.');
    const taken = [...this.roots.variables.values()].some(
      (variable) => getString(variable, 'name').toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new Error(`A variable named "${name}" already exists. Choose another name.`);
    const defaultValue = init.defaultValue ?? VARIABLE_DEFAULTS[init.type];
    if (typeof defaultValue !== typeof VARIABLE_DEFAULTS[init.type]) {
      throw new Error(`The starting value of "${name}" must be a ${init.type}.`);
    }
    return this.transact(() => {
      const id = this.createId();
      this.roots.variables.set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['name', name],
          ['type', init.type],
          ['defaultValue', defaultValue],
        ]),
      );
      this.roots.variableOrder.push([id]);
      return id;
    });
  }

  // Slides ------------------------------------------------------------------------------------

  slideIds(): string[] {
    return orderedIds(this.roots.slideOrder, this.roots.slides);
  }

  slide(slideId: string): YEntity {
    const slide = this.roots.slides.get(slideId);
    if (!slide) throw new Error('That slide no longer exists. It may have been deleted.');
    return slide;
  }

  addSlide(init: SlideInit = {}): string {
    return this.transact(() => {
      const id = this.createId();
      const kind = init.kind ?? 'content';
      const slide = new Y.Map<unknown>();
      this.roots.slides.set(id, slide);
      slide.set('id', id);
      slide.set('kind', kind);
      slide.set('title', localizedMap(init.title));
      slide.set('durationMs', init.durationMs ?? DEFAULT_SLIDE_DURATION_MS);
      slide.set('base', this.newLayer(this.createId(), ''));
      slide.set('layers', new Y.Map());
      slide.set('layerOrder', new Y.Array());
      if (kind === 'question')
        this.attachQuestion(slide, id, init.questionType ?? 'multipleChoice');
      if (kind === 'result') slide.set('result', { passedLayerId: null, failedLayerId: null });
      if (init.index === undefined) this.roots.slideOrder.push([id]);
      else moveId(this.roots.slideOrder, this.roots.slides, id, init.index);
      if (init.defaultTrigger ?? true) {
        this.addTrigger(id, this.baseLayerId(id), plain(DEFAULT_TRIGGERS[kind]));
      }
      return id;
    });
  }

  moveSlide(slideId: string, toIndex: number): void {
    this.transact(() => moveId(this.roots.slideOrder, this.roots.slides, slideId, toIndex));
  }

  removeSlide(slideId: string): void {
    this.transact(() => {
      this.roots.slides.delete(slideId);
      removeId(this.roots.slideOrder, slideId);
    });
  }

  // Layers ------------------------------------------------------------------------------------

  baseLayerId(slideId: string): string {
    return getString(requireEntity(this.slide(slideId), 'base', 'base layer'), 'id');
  }

  /** Named layers, in order. The base layer is not included. */
  layerIds(slideId: string): string[] {
    const slide = this.slide(slideId);
    return orderedIds(
      requireArray(slide, 'layerOrder', 'layer order'),
      requireEntity(slide, 'layers', 'layers'),
    );
  }

  layer(slideId: string, layerId: string): YEntity {
    const slide = this.slide(slideId);
    const base = requireEntity(slide, 'base', 'base layer');
    if (getString(base, 'id') === layerId) return base;
    const layer = getEntity(requireEntity(slide, 'layers', 'layers'), layerId);
    if (!layer) throw new Error('That layer no longer exists. It may have been deleted.');
    return layer;
  }

  addLayer(slideId: string, name: string): string {
    return this.transact(() => {
      const slide = this.slide(slideId);
      const id = this.createId();
      requireEntity(slide, 'layers', 'layers').set(id, this.newLayer(id, name));
      requireArray<string>(slide, 'layerOrder', 'layer order').push([id]);
      return id;
    });
  }

  private newLayer(id: string, name: string): YEntity {
    return new Y.Map<unknown>([
      ['id', id],
      ['name', name],
      ['objects', new Y.Map()],
      ['objectOrder', new Y.Array()],
      ['triggers', new Y.Map()],
      ['triggerOrder', new Y.Array()],
    ]);
  }

  // Objects -----------------------------------------------------------------------------------

  /** Back to front. */
  objectIds(slideId: string, layerId: string): string[] {
    const layer = this.layer(slideId, layerId);
    return orderedIds(
      requireArray(layer, 'objectOrder', 'object order'),
      requireEntity(layer, 'objects', 'objects'),
    );
  }

  object(slideId: string, layerId: string, objectId: string): YEntity {
    const object = getEntity(
      requireEntity(this.layer(slideId, layerId), 'objects', 'objects'),
      objectId,
    );
    if (!object) throw new Error('That object no longer exists. It may have been deleted.');
    return object;
  }

  addObject(slideId: string, layerId: string, init: ObjectInit): string {
    return this.transact(() => {
      const layer = this.layer(slideId, layerId);
      const id = this.createId();
      const object = new Y.Map<unknown>();
      requireEntity(layer, 'objects', 'objects').set(id, object);
      requireArray<string>(layer, 'objectOrder', 'object order').push([id]);

      object.set('id', id);
      object.set('type', init.type);
      object.set('name', init.name);
      object.set('geometry', new Y.Map<unknown>([['base', { rotation: 0, ...init.rect }]]));
      object.set('altText', localizedMap(init.altText));
      object.set('decorative', init.decorative ?? false);
      object.set('tabOrder', init.tabOrder ?? null);
      object.set('timeline', plain(init.timeline ?? { startMs: 0, endMs: null }));
      object.set('animations', new Y.Array());
      object.set('hiddenAtStart', init.hiddenAtStart ?? false);

      switch (init.type) {
        case 'text':
        case 'button':
        case 'shape':
          object.set('style', mergeStyle(DEFAULT_STYLES[init.type], init.style));
          object.set(
            'content',
            new Y.Map(LANGUAGES.map((language) => [language, new Y.XmlFragment()])),
          );
          object.set('textDirection', new Y.Map<DirectionOverride>());
          if (init.type === 'shape') object.set('shape', init.shape ?? 'rectangle');
          break;
        case 'choiceList':
          object.set('style', mergeStyle(DEFAULT_STYLES.choiceList, init.style));
          break;
        case 'image':
          object.set('media', new Y.Map<unknown>(Object.entries(plain(init.media))));
          object.set('fit', init.fit ?? 'contain');
          object.set('crop', init.crop ? plain(init.crop) : null);
          break;
        case 'hotspot':
          object.set('shape', init.shape ?? 'rectangle');
          break;
      }
      return id;
    });
  }

  // Triggers ----------------------------------------------------------------------------------

  triggerIds(slideId: string, layerId: string): string[] {
    const layer = this.layer(slideId, layerId);
    return orderedIds(
      requireArray(layer, 'triggerOrder', 'trigger order'),
      requireEntity(layer, 'triggers', 'triggers'),
    );
  }

  addTrigger(slideId: string, layerId: string, init: TriggerInit): string {
    return this.transact(() => {
      const layer = this.layer(slideId, layerId);
      const id = this.createId();
      requireEntity(layer, 'triggers', 'triggers').set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['enabled', init.enabled ?? true],
          ['event', plain(init.event)],
          ['conditions', plain(init.conditions ?? [])],
          ['actions', plain(init.actions)],
        ]),
      );
      requireArray<string>(layer, 'triggerOrder', 'trigger order').push([id]);
      return id;
    });
  }

  // Quiz --------------------------------------------------------------------------------------

  question(slideId: string): YEntity {
    const question = getEntity(this.slide(slideId), 'question');
    if (!question) throw new Error('This slide is not a question slide.');
    return question;
  }

  choiceIds(slideId: string): string[] {
    const question = this.question(slideId);
    return orderedIds(
      requireArray(question, 'choiceOrder', 'choice order'),
      requireEntity(question, 'choices', 'choices'),
    );
  }

  /** Adds an answer choice. Its reporting ID (`Q01_A`, `Q01_B`, …) is assigned automatically. */
  addChoice(slideId: string, text: Partial<LocalizedText>, reportingId?: string): string {
    return this.transact(() => {
      const question = this.question(slideId);
      const id = this.createId();
      requireEntity(question, 'choices', 'choices').set(
        id,
        new Y.Map<unknown>([
          ['id', id],
          ['reportingId', reportingId ?? nextChoiceReportingId(question)],
          ['text', localizedMap(text)],
        ]),
      );
      requireArray<string>(question, 'choiceOrder', 'choice order').push([id]);
      return id;
    });
  }

  updateQuestion(slideId: string, patch: QuestionPatch): void {
    this.transact(() => {
      const question = this.question(slideId);
      for (const [key, value] of Object.entries(patch)) question.set(key, plain(value));
    });
  }

  setResultLayers(slideId: string, result: ResultSettings): void {
    this.transact(() => {
      const slide = this.slide(slideId);
      if (getString(slide, 'kind') !== 'result')
        throw new Error('This slide is not a result slide.');
      slide.set('result', plain(result));
    });
  }

  private attachQuestion(slide: YEntity, slideId: string, type: QuestionType): void {
    const question = new Y.Map<unknown>();
    slide.set('question', question);
    question.set('reportingId', this.nextQuestionReportingId());
    question.set('type', type);
    question.set('promptObjectId', null);
    question.set('choices', new Y.Map());
    question.set('choiceOrder', new Y.Array());
    question.set('correctChoiceId', null);
    question.set('shuffle', false);
    question.set('points', 1);
    question.set('feedback', { correctLayerId: null, incorrectLayerId: null });
    if (type === 'trueFalse') {
      for (const choice of TRUE_FALSE_CHOICES) {
        this.addChoice(slideId, choice.text, choice.reportingId);
      }
    }
  }

  /** `Q01`, `Q02`, …: one more than the highest number in use. */
  private nextQuestionReportingId(): string {
    let highest = 0;
    for (const slide of this.roots.slides.values()) {
      const question = getEntity(slide, 'question');
      const match = question ? /^Q(\d+)$/.exec(getString(question, 'reportingId')) : null;
      if (match?.[1]) highest = Math.max(highest, Number(match[1]));
    }
    return `Q${String(highest + 1).padStart(2, '0')}`;
  }
}

function mergeStyle(base: BoxStyle, init: StyleInit | undefined): BoxStyle {
  return plain({ ...base, ...init, text: { ...base.text, ...init?.text } });
}

/** A, B, …, Z, AA, AB, …: the first letter code not used by another choice of the question. */
function nextChoiceReportingId(question: YEntity): string {
  const prefix = getString(question, 'reportingId');
  const used = new Set(
    [...requireEntity(question, 'choices', 'choices').values()].map((choice) =>
      getString(choice as YEntity, 'reportingId'),
    ),
  );
  for (let index = 0; ; index++) {
    const candidate = `${prefix}_${letterCode(index)}`;
    if (!used.has(candidate)) return candidate;
  }
}

function letterCode(index: number): string {
  let code = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    code = String.fromCharCode(65 + ((n - 1) % 26)) + code;
  }
  return code;
}
